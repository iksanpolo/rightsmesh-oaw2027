// A random marker carries no case details. Recheck on resume for suspended tabs.
export function watchSession(key, current, unlocked, closeSession) {
  const marker = key + ".lock";
  let initial, channel, closed = false;
  const lock = () => {
    if (closed) return;
    closed = true;
    channel?.close();
    closeSession();
  };
  try {
    channel = new BroadcastChannel(marker);
    channel.onmessage = lock;
  } catch { /* storage events still work */ }
  try { initial = localStorage.getItem(marker); } catch { /* session only */ }
  function check() {
    if (closed) return;
    try {
      if (initial !== undefined && initial !== localStorage.getItem(marker)) return lock();
      const latest = localStorage.getItem(key);
      if (latest !== current() && (unlocked() || latest === null)) lock();
    } catch { if (unlocked()) lock(); }
  }
  window.addEventListener("storage", event => {
    if (event.key === marker || event.key === null || (event.key === key && event.newValue === null)) lock();
    else if (event.key === key) check();
  });
  window.addEventListener("pageshow", check);
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
  return {
    closed: () => closed,
    // Capture the expected snapshot before queueing. No await between check and write.
    mutate(expected, commit, locks = navigator.locks) {
      return locks.request(key, () => {
        if (closed || initial === undefined || localStorage.getItem(marker) !== initial ||
            localStorage.getItem(key) !== expected) return false;
        commit();
        return true;
      });
    },
    lockAll() {
      try { localStorage.setItem(marker, crypto.randomUUID()); } catch { /* use channel */ }
      channel?.postMessage("lock");
      lock();
    }
  };
}

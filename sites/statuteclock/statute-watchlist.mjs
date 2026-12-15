import { calculateStatutoryDeadline } from "./statute-clock.mjs";

const STORAGE_KEY = "rightsmesh_statuteclock_watchlist_v1";
const MAX_ITEMS = 12;

let memoryItems = [];
const listeners = new Set();

function readStorage() {
  try {
    if (typeof globalThis.localStorage !== "undefined") {
      const raw = globalThis.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch {
    // Fall back to in-memory list when storage is unavailable.
  }
  return memoryItems;
}

function writeStorage(items) {
  memoryItems = items;
  try {
    if (typeof globalThis.localStorage !== "undefined") {
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // Keep in-memory copy when storage is blocked.
  }
  for (const fn of listeners) {
    try { fn(items); } catch { /* ignore listener errors */ }
  }
}

export function onWatchlistChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getDeadlineWatchlist() {
  const items = readStorage().map(item => ({ ...item }));
  return { ok: true, data: { count: items.length, items } };
}

export function saveDeadlineWatch(args = {}) {
  const calc = calculateStatutoryDeadline(args);
  if (!calc.ok) return { ok: false, reason: calc.reason };
  if (!calc.data || !calc.data.dueDate) {
    return { ok: false, reason: "no_verified_due_date_to_save" };
  }
  const entry = {
    id: `${calc.data.jurisdiction}:${calc.data.right}:${args.receivedAt}:${calc.data.dueDate}`,
    jurisdiction: calc.data.jurisdiction,
    right: calc.data.right,
    receivedAt: String(args.receivedAt),
    dueDate: calc.data.dueDate,
    dueAt: calc.data.dueAt ?? null,
    sourceId: calc.data.sourceId
  };
  const current = readStorage().filter(item => item.id !== entry.id);
  const next = [entry, ...current].slice(0, MAX_ITEMS);
  writeStorage(next);
  return { ok: true, data: { saved: entry, count: next.length, items: next.map(item => ({ ...item })) } };
}

export function clearDeadlineWatch(args = {}) {
  if (args && Object.keys(args).length > 0) {
    return { ok: false, reason: "unexpected_arguments" };
  }
  writeStorage([]);
  return { ok: true, data: { count: 0, items: [] } };
}

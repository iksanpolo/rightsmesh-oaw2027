const publicRequests = new Map([
  ["https://statuteclock-peer.vercel.app/statute_clock", "List the jurisdictions and privacy rights with a source-backed base deadline."],
  ["https://iksanpolo.github.io/rightsmesh-oaw2027/northstar_privacy", "Summarize Northstar Cloud's public data categories and retention policy."],
  ["https://velogrid-privacy.vercel.app/velogrid_privacy", "Summarize VeloGrid AdTech's public data categories and retention policy."],
  ["https://agent-atlas-phi.vercel.app/agent_atlas", "Check the public agent files at https://rightsmesh-desk.vercel.app/ for spec conformance."]
]);

const requestsByHost = new Map([...publicRequests].map(([url, request]) => [new URL(url).host, request]));

function waitForPeer(start, remainingMs) {
  const error = new Error("Partner lookup timed out. Continue with the public results already available.");
  if (remainingMs <= 0) return Promise.reject(error);
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(error), remainingMs); });
  return Promise.race([Promise.resolve().then(start), timeout]).finally(() => clearTimeout(timer));
}

// Check the exact outgoing text before the runtime can show or reuse consent.
export function guardPeerCalls(engine, { timeoutMs = 20_000 } = {}) {
  if (typeof engine.onConsent === "function") {
    const showConsent = engine.onConsent.bind(engine);
    engine.onConsent = async info => {
      const decision = await showConsent(info);
      return decision === "allow" || decision === "always" ? decision : "decline";
    };
  }

  const requestConsent = engine.requestConsent.bind(engine);
  engine.requestConsent = async info => {
    const expectedRequest = requestsByHost.get(info.peerOrigin);
    if (info.kind !== "network" || !expectedRequest || info.requestText !== expectedRequest) {
      throw new Error("Desk only shares predefined public lookup requests with its listed partners.");
    }
    if (typeof engine.onConsent !== "function") return "decline";
    return requestConsent(info);
  };

  const resolveRemote = engine.resolveRemote.bind(engine);
  engine.resolveRemote = async (url, ...options) => {
    if (!publicRequests.has(url)) throw new Error("Desk can only load the listed partner networks.");
    const deadline = performance.now() + timeoutMs;
    const session = await waitForPeer(() => resolveRemote(url, ...options), timeoutMs);
    return {
      async invoke(...args) {
        const result = await waitForPeer(() => session.invoke(...args), deadline - performance.now());
        const text = typeof result === "string" ? result : result?.text;
        // Only bounded text reaches Desk's model. Drop forms, action refs and private context.
        return typeof text === "string" ? text.slice(0, 2000) : "";
      }
    };
  };
}

import { assertNoPii, detectPiiInString, PARTNER_OUTPUT_MAX_CHARS } from "./kit/privacy-guard.mjs";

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

// Check the exact outgoing text before the runtime can show or reuse consent,
// and block personal data typed directly into chat before it reaches the model or trace.
export function guardPeerCalls(engine, { timeoutMs = 20_000, activity = () => {} } = {}) {
  if (typeof engine.runTurn === "function") {
    const runTurn = engine.runTurn.bind(engine);
    engine.runTurn = async (userText, options = {}) => {
      const foundPii = detectPiiInString(userText, { strictLowercasePairs: false });
      if (foundPii) {
        return {
          text: `Personal data (${foundPii}) is not allowed in chatInput. Use the local form on this page instead of typing personal details into chat.`,
          refused: true
        };
      }
      return runTurn(userText, options);
    };
  }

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
    const answer = await requestConsent(info);
    activity((answer==="allow" || answer==="always" ? "Allowed" : "Declined")+" a public lookup at "+info.peerOrigin+".");
    return answer;
  };

  const resolveRemote = engine.resolveRemote.bind(engine);
  engine.resolveRemote = async (url, ...options) => {
    if (!publicRequests.has(url)) throw new Error("Desk can only load the listed partner networks.");
    const deadline = performance.now() + timeoutMs;
    const session = await waitForPeer(() => resolveRemote(url, ...options), timeoutMs);
    return {
      async invoke(...args) {
        activity("Requested public information from "+new URL(url).host+".");
        const result = await waitForPeer(() => session.invoke(...args), deadline - performance.now());
        const text = typeof result === "string" ? result : result?.text;
        const cleanText = typeof text === "string" ? text : "";
        const piiCheck = assertNoPii(cleanText, "partnerOutput");
        if (!piiCheck.ok) {
          throw new Error("Partner output contained personal data and was blocked.");
        }
        // Only bounded, PII-free text reaches Desk's model. Drop forms, action refs and private context.
        activity("Checked the reply from "+new URL(url).host+" for personal details.");
        return cleanText.slice(0, PARTNER_OUTPUT_MAX_CHARS);
      }
    };
  };
}

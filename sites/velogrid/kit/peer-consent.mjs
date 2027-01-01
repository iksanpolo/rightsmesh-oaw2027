import { assertNoPii, detectPiiInString, PARTNER_OUTPUT_MAX_CHARS } from "./privacy-guard.mjs";

const routes = {
  clock: ["https://statuteclock-peer.vercel.app/statute_clock", "List the jurisdictions and privacy rights with a source-backed base deadline."],
  northstar: ["https://northstar-cloud-lake.vercel.app/northstar_privacy", "Summarize Northstar Cloud's public data categories and retention policy."],
  velogrid: ["https://velogrid-privacy.vercel.app/velogrid_privacy", "Summarize VeloGrid AdTech's public data categories and retention policy."],
  desk: ["https://rightsmesh-desk.vercel.app/rightsmesh_desk", "Summarize RightsMesh Desk's public zero-key workbench capabilities and supported jurisdictions."]
};

const partners = {
  desk: ["clock", "northstar", "velogrid"],
  company: ["clock", "desk"],
  starter: ["clock"],
  clock: ["desk", "northstar", "velogrid"]
};
function waitForPeer(start, remainingMs) {
  const error = new Error("Partner lookup timed out. Continue with the public results already available.");
  if (remainingMs <= 0) return Promise.reject(error);
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(error), remainingMs); });
  return Promise.race([Promise.resolve().then(start), timeout]).finally(() => clearTimeout(timer));
}

// Check the exact outgoing text before the runtime can show or reuse consent,
// and block personal data typed directly into chat before it reaches the model or trace.
export function guardPeerCalls(engine, { timeoutMs = 20_000, activity = () => {}, site = "desk" } = {}) {
  const publicRequests = new Map(partners[site].map(key => routes[key]));
  const requestsByHost = new Map([...publicRequests].map(([url, request]) => [new URL(url).host, request]));
  if (site === "clock") {
    for (const name of ["Northstar Cloud", "VeloGrid AdTech"]) {
      const url = routes[name.startsWith("Northstar") ? "northstar" : "velogrid"][0];
      const request = "Report " + name + "'s public service target for verified requests, if any.";
      publicRequests.set(url, request);
      requestsByHost.set(new URL(url).host, request);
    }
  }
  engine.chatInputRefusal = userText => {
    const foundPii = detectPiiInString(userText);
    return foundPii
      ? `Personal data (${foundPii}) is not allowed in chat. Use the local form instead.`
      : null;
  };
  if (typeof engine.runTurn === "function") {
    const runTurn = engine.runTurn.bind(engine);
    engine.runTurn = async (userText, options = {}) => {
      const refusal = engine.chatInputRefusal(userText);
      return refusal ? { text: refusal, refused: true } : runTurn(userText, options);
    };
  }

  if (typeof engine.onConsent === "function") {
    const showConsent = engine.onConsent.bind(engine);
    engine.onConsent = async info => {
      const decision = await showConsent(info);
      return decision === "allow" || decision === "always" ? decision : "decline";
    };
  }

  const approvals = new Map();
  const requestConsent = engine.requestConsent.bind(engine);
  engine.requestConsent = async info => {
    approvals.delete(info?.peerOrigin);
    const expectedRequest = requestsByHost.get(info.peerOrigin);
    if (info.kind !== "network" || !expectedRequest || info.requestText !== expectedRequest) {
      throw new Error("This site only shares predefined public lookup requests with its listed partners.");
    }
    if (typeof engine.onConsent !== "function") return "decline";
    const answer = await requestConsent(info);
    if (answer === "allow" || answer === "always") approvals.set(info.peerOrigin, performance.now() + timeoutMs);
    activity((answer==="allow" || answer==="always" ? "Allowed" : "Declined")+" a public lookup at "+info.peerOrigin+".");
    return answer === "allow" || answer === "always" ? "allow" : "decline";
  };

  const resolveRemote = engine.resolveRemote.bind(engine);
  engine.resolveRemote = async (url, ...options) => {
    const host = new URL(url).host;
    const expires = approvals.get(host);
    approvals.delete(host);
    if (!publicRequests.has(url)) throw new Error("This site can only load the listed partner networks.");
    if (!expires || expires <= performance.now()) throw new Error("Partner approval required.");
    const deadline = performance.now() + timeoutMs;
    const session = await waitForPeer(() => resolveRemote(url, ...options), timeoutMs);
    let used = false;
    return {
      async invoke(...args) {
        if (used) throw new Error("Partner approval already used.");
        used = true;
        activity("Requested public information from "+new URL(url).host+".");
        // Rebuild the outgoing message so no prior history or private fields travel.
        const message = args[0]?.user_message;
        if (message && message.text !== publicRequests.get(url)) throw new Error("Unlisted partner request.");
        args[0] = {
          user_message: { type: 2, text: publicRequests.get(url) },
          sly_data: {}, chat_filter: { chat_filter_type: "MINIMAL" }
        };
        const result = await waitForPeer(() => session.invoke(...args), deadline - performance.now());
        const text = typeof result === "string" ? result : result?.text;
        if (typeof text !== "string" || !text.trim()) throw new Error("Partner returned no readable text.");
        const cleanText = text;
        const piiCheck = assertNoPii(cleanText, "partnerOutput");
        if (!piiCheck.ok) {
          throw new Error("Partner output contained personal data and was blocked.");
        }
        // Return bounded text after checking for personal data. Drop forms, action refs and private context.
        activity("Checked the reply from "+new URL(url).host+" for personal details.");
        return cleanText.slice(0, PARTNER_OUTPUT_MAX_CHARS);
      }
    };
  };
}

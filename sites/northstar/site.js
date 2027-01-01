import { guardPeerCalls } from "./kit/peer-consent.mjs";
import { NORTHSTAR_TOOLS, northstarPeer } from "./northstar-peer.mjs";
import { detectPiiInString } from "./kit/privacy-guard.mjs";

export function guardChatInput(engine) {
  engine.chatInputRefusal = userText => {
    const foundPii = detectPiiInString(userText);
    return foundPii
      ? `Personal data (${foundPii}) is not allowed in chat. Use the local privacy form on this page instead.`
      : null;
  };
  if (typeof engine.runTurn === "function") {
    const runTurn = engine.runTurn.bind(engine);
    engine.runTurn = async (userText, options = {}) => {
      const refusal = engine.chatInputRefusal(userText);
      return refusal ? { text: refusal, refused: true } : runTurn(userText, options);
    };
  }
}

const loggedTools = new Set(["render_cruse", ...NORTHSTAR_TOOLS.map(tool => `website_${tool.name}`)]);

export function keepTraceMetadata(trace) {
  for (const method of ["start", "update", "end", "note"]) {
    const record = trace[method].bind(trace);
    trace[method] = (id, fields = {}) => {
      const { parent, status, streamToken, tool, toolKind, mock, verifiedReal, httpStatus } = fields;
      const metadata = {
        parent, status, streamToken, mock, verifiedReal, httpStatus,
        ...(fields.agent === "northstar_privacy_assistant" ? { agent: fields.agent } : {}),
        ...(loggedTools.has(tool) ? { tool, toolKind } : {})
      };
      return record(id, Object.fromEntries(Object.entries(metadata).filter(([, value]) => value !== undefined)));
    };
  }
}

export class AssistantMount {
  static GREETING = "I can answer questions about Northstar Cloud's public privacy profile, data categories, retention schedules, and 14-day company service promise. Do not share personal data in chat.";

  static DIALOGS = {
    submit_local_dsar: {
      title: "Confirm Northstar Cloud privacy request",
      confirmLabel: "Submit privacy request",
      cancelLabel: "Keep editing",
      reviewDetails(args) {
        const preflight = northstarPeer.preflightLocalDsar(args);
        if (!preflight.ok) return { refusal: preflight.reason };
        return {
          summary: `Submit ${preflight.data.right} request under ${preflight.data.jurisdiction} on Northstar Cloud.`,
          details: [
            ["Company", preflight.data.companyName],
            ["Jurisdiction", preflight.data.jurisdiction],
            ["Right", preflight.data.right],
            ["Company Target", `${preflight.data.claimedDueDate} (${preflight.data.claimedDueDateLabel})`],
            ["Privacy Guarantee", "Receipt only: ticket ID, company target date (14 calendar days, not a statutory deadline), and a verification code. No personal data is included in the receipt."]
          ]
        };
      }
    }
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { preparePageKeys, wirePageKeys } = await import("./page-keys.js");
      await preparePageKeys();
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href
      });
      wirePageKeys(AssistantMount, booted.engine);
      keepTraceMetadata(booted.trace);
      guardPeerCalls(booted.engine, { site: "company" });
      AssistantMount.engine = booted.engine;
      const needsKey = !booted.engine.mockLLM
        && (!booted.engine.byokKey || booted.engine.byokKey === "demo");
      if (status) {
        status.textContent = needsKey
          ? "Assistant needs your AI provider key. Add it in AI model settings below."
          : "AI settings applied for this page.";
      }
      if (!needsKey) {
        const first = document.querySelector("#ns-msgs .ns-msg.bot");
        if (first) first.textContent = AssistantMount.GREETING;
      }
      return booted.engine;
    } catch (error) {
      if (status) status.textContent = "The assistant could not load. You can still use the privacy form directly.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }
}

if (typeof document !== "undefined") {
  AssistantMount.start();
}

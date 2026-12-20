import {logEvent} from "./services.js";
import { DESK_TOOLS, deskInstance } from "./desk-core.mjs";
import { guardPeerCalls } from "./peer-consent.mjs";

const loggedTools = new Set(["render_cruse", ...DESK_TOOLS.map(tool => `website_${tool.name}`)]);

export function keepTraceMetadata(trace) {
  for (const method of ["start", "update", "end", "note"]) {
    const record = trace[method].bind(trace);
    trace[method] = (id, fields = {}) => {
      const { parent, status, streamToken, tool, toolKind, mock, verifiedReal, httpStatus } = fields;
      const metadata = {
        parent, status, streamToken, mock, verifiedReal, httpStatus,
        ...(fields.agent === "rightsmesh_desk_assistant" ? { agent: fields.agent } : {}),
        ...(loggedTools.has(tool) ? { tool, toolKind } : {})
      };
      return record(id, Object.fromEntries(Object.entries(metadata).filter(([, value]) => value !== undefined)));
    };
  }
}

export class AssistantMount {
  static GREETING = "I can help with local drafts and receipts or, with your approval, look up public rules and company policies. Keep personal details in the local form.";

  static DIALOGS = {
    lock_escalation_receipt: {
      title: "Lock this escalation receipt?",
      confirmLabel: "Lock Receipt",
      cancelLabel: "Keep Editing",
      reviewDetails(args) {
        const preflight = deskInstance.preflightLockEscalationReceipt(args);
        if (!preflight.ok) return { refusal: preflight.reason };
        return {
          summary: `Request: ${preflight.data.right} · Area: ${preflight.data.jurisdiction}. Locking saves this receipt in the vault. It cannot be undone, and it does not send a new request to the company. Check every detail before you continue.`,
          details: [
            ["Area", preflight.data.legalBasisLabel],
            ["Request", preflight.data.right],
            ["Company Target Date", "No company target date was given for this request."],
            ["Statutory Deadline", "Shown separately by StatuteClock."],
            ["Receipt privacy", "Receipts can include tickets, dates, verification codes, company details, region, request type and status notes. A ticket may identify you to the company. Keep these records private."]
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
      guardPeerCalls(booted.engine,{activity:logEvent});
      AssistantMount.engine = booted.engine;
      const needsKey = !booted.engine.mockLLM
        && (!booted.engine.byokKey || booted.engine.byokKey === "demo");
      if (status) {
        status.textContent = needsKey
          ? "Assistant is optional and needs your own AI provider key to chat. Every workbench tool on this page works without a key."
          : "AI settings applied for this page.";
      }
      if (!needsKey) {
        const first = document.querySelector("#ns-msgs .ns-msg.bot");
        if (first) first.textContent = AssistantMount.GREETING;
      }
      return booted.engine;
    } catch (error) {
      if (status) status.textContent = "The optional assistant could not load. You can still use every workbench tool directly.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }
}

if (typeof document !== "undefined") {
  AssistantMount.start();
}

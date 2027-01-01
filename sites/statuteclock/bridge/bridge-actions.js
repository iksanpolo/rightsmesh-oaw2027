import { reviewDeadline } from "./review.mjs";
import { VALID_JURISDICTIONS, VALID_RIGHTS } from "../privacy-guard.mjs";
import { callStatuteTool, STATUTE_TOOLS } from "../statute-tools.mjs";

// Public rule reads are open. Reviewed saves require a first-party window.
export const BRIDGE_CALLER_ORIGINS = Object.freeze([
  "https://rightsmesh-desk.vercel.app",
  "https://northstar-cloud-lake.vercel.app",
  "https://velogrid-privacy.vercel.app"
]);

export const PUBLIC_READ_CALLER_ORIGINS = Object.freeze(["*"]);

const TOOLS_BY_NAME = Object.fromEntries(STATUTE_TOOLS.map(tool => [tool.name, tool]));

export function registerActions(registry) {
  registry.register({
    name: "list_jurisdictions",
    description: TOOLS_BY_NAME.list_jurisdictions.description,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: TOOLS_BY_NAME.list_jurisdictions.inputSchema,
    execute: args => callStatuteTool("list_jurisdictions", args)
  });

  registry.register({
    name: "calculate_statutory_deadline",
    description: TOOLS_BY_NAME.calculate_statutory_deadline.description,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: TOOLS_BY_NAME.calculate_statutory_deadline.inputSchema,
    execute: args => callStatuteTool("calculate_statutory_deadline", args)
  });

  registry.register({
    name: "get_escalation_authority",
    description: TOOLS_BY_NAME.get_escalation_authority.description,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: TOOLS_BY_NAME.get_escalation_authority.inputSchema,
    execute: args => callStatuteTool("get_escalation_authority", args)
  });

  registry.register({
    name: "audit_statutory_extension",
    description: TOOLS_BY_NAME.audit_statutory_extension.description,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: TOOLS_BY_NAME.audit_statutory_extension.inputSchema,
    execute: args => callStatuteTool("audit_statutory_extension", args)
  });
  registry.register({
    name: "review_deadline_watch",
    description: "Review a date locally in StatuteClock and optionally save an anonymous comparison. Only status returns.",
    effect: "write",
    availability: "top-level",
    callerOrigins: ["https://rightsmesh-desk.vercel.app"],
    inputSchema: {
      type: "object", additionalProperties: false, required: ["jurisdiction", "right"],
      properties: {
        jurisdiction: { type: "string", enum: [...VALID_JURISDICTIONS] },
        right: { type: "string", enum: [...VALID_RIGHTS] }
      }
    },
    execute(args, context) {
      if (context?.callerOrigin !== "https://rightsmesh-desk.vercel.app" || typeof window === "undefined" ||
          window !== window.top || !window.opener) throw new Error("First-party review required");
      return reviewDeadline(args);
    }
  });
}

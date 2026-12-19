import { callStatuteTool, STATUTE_TOOLS } from "../statute-tools.mjs";

// Exact peer origins for /mcp CORS; the read-only bridge exposes only public statutory
// rules with zero user state or personal data, so any Open Agentic Web site may call it.
export const BRIDGE_CALLER_ORIGINS = Object.freeze([
  "https://rightsmesh-desk.vercel.app",
  "https://iksanpolo.github.io",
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
}

import { callStatuteTool, STATUTE_TOOLS } from "../statute-tools.mjs";

// The bridge runs inside StatuteClock; these are the three peer pages that may call it.
export const BRIDGE_CALLER_ORIGINS = Object.freeze([
  "https://rightsmesh-desk.vercel.app",
  "https://iksanpolo.github.io",
  "https://velogrid-privacy.vercel.app"
]);

export function registerActions(registry) {
  for (const tool of STATUTE_TOOLS) {
    registry.register({
      name: tool.name,
      description: tool.description,
      effect: "read",
      availability: "bridge",
      callerOrigins: BRIDGE_CALLER_ORIGINS,
      inputSchema: tool.inputSchema,
      execute: args => callStatuteTool(tool.name, args)
    });
  }
}

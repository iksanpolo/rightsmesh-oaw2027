import { callStatuteTool, STATUTE_TOOLS } from "../statute-tools.mjs";

// Exact peer origins for /mcp CORS; the read-only bridge exposes only public statutory
// rules with zero user state or personal data, so any Open Agentic Web site may call it.
export const BRIDGE_CALLER_ORIGINS = Object.freeze([
  "https://rightsmesh-desk.vercel.app",
  "https://iksanpolo.github.io",
  "https://velogrid-privacy.vercel.app"
]);

export const PUBLIC_READ_CALLER_ORIGINS = Object.freeze(["*"]);

export function registerActions(registry) {
  for (const tool of STATUTE_TOOLS) {
    registry.register({
      name: tool.name,
      description: tool.description,
      effect: "read",
      availability: "bridge",
      callerOrigins: PUBLIC_READ_CALLER_ORIGINS,
      inputSchema: tool.inputSchema,
      execute: args => callStatuteTool(tool.name, args)
    });
  }
}

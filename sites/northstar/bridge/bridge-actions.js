import { callNorthstarTool, NORTHSTAR_TOOLS } from "../northstar-peer.mjs";

export const BRIDGE_CALLER_ORIGINS = Object.freeze([
  "https://rightsmesh-desk.vercel.app",
  "https://statuteclock-peer.vercel.app",
  "https://velogrid-privacy.vercel.app"
]);

export function registerActions(registry) {
  for (const tool of NORTHSTAR_TOOLS.filter(item => item.bridge && item.effect === "read")) {
    registry.register({
      name: tool.name,
      description: tool.description,
      effect: "read",
      availability: "bridge",
      callerOrigins: BRIDGE_CALLER_ORIGINS,
      inputSchema: tool.inputSchema,
      execute: args => callNorthstarTool(tool.name, args)
    });
  }
}

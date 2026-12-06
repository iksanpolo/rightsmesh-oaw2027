import { callVelogridTool, VELOGRID_TOOLS } from "../velogrid-peer.mjs";

export const BRIDGE_CALLER_ORIGINS = Object.freeze([
  "https://rightsmesh-desk.vercel.app",
  "https://statuteclock-peer.vercel.app",
  "https://iksanpolo.github.io"
]);

export function registerActions(registry) {
  for (const tool of VELOGRID_TOOLS.filter(item => item.bridge && item.effect === "read")) {
    registry.register({
      name: tool.name,
      description: tool.description,
      effect: "read",
      availability: "bridge",
      callerOrigins: BRIDGE_CALLER_ORIGINS,
      inputSchema: tool.inputSchema,
      execute: args => callVelogridTool(tool.name, args)
    });
  }
}

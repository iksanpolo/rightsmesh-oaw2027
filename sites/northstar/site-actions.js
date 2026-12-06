import { callNorthstarTool, NORTHSTAR_TOOLS } from "./northstar-peer.mjs";

export function registerActions(registry) {
  for (const tool of NORTHSTAR_TOOLS) {
    registry.register({
      name: tool.name,
      description: tool.description,
      effect: tool.effect,
      inputSchema: tool.inputSchema,
      execute: args => callNorthstarTool(tool.name, args)
    });
  }
}

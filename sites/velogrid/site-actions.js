import { callVelogridTool, VELOGRID_TOOLS } from "./velogrid-peer.mjs";

export function registerActions(registry) {
  for (const tool of VELOGRID_TOOLS) {
    registry.register({
      name: tool.name,
      description: tool.description,
      effect: tool.effect,
      inputSchema: tool.inputSchema,
      execute: args => callVelogridTool(tool.name, args)
    });
  }
}

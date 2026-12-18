import { registerLab } from "./lab-core.mjs";
import { callNorthstarTool, NORTHSTAR_TOOLS } from "./northstar-peer.mjs";

export function registerActions(registry) {
  registerLab(registry);
  // get_dsar_status is a catalog read; local ticket updates are not agent tools.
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

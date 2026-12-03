import { callStatuteTool, STATUTE_TOOLS } from "./statute-tools.mjs";

export function registerActions(registry) {
  for (const tool of STATUTE_TOOLS) {
    registry.register({
      name: tool.name,
      description: tool.description,
      effect: "read",
      inputSchema: tool.inputSchema,
      execute: args => callStatuteTool(tool.name, args)
    });
  }
}

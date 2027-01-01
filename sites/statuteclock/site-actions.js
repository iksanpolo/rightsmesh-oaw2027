import { registerLab } from "./lab-core.mjs";
import { callStatuteTool, STATUTE_TOOLS } from "./statute-tools.mjs";
import { clearDeadlineWatch, saveDeadlineWatch } from "./statute-watchlist.mjs";

const calcSchema = STATUTE_TOOLS.find(tool => tool.name === "calculate_statutory_deadline").inputSchema;

export const STATUTE_LOCAL_WRITE_TOOLS = Object.freeze([
  {
    name: "save_deadline_watch",
    description: "Calculate a verified statutory base deadline and pin the anonymous comparison entry (jurisdiction, right, receipt timestamp, due date, source ID) to this browser's local comparison list. Stores no personal data.",
    effect: "write",
    inputSchema: calcSchema
  },
  {
    name: "clear_deadline_watch",
    description: "Clear all anonymous statutory deadline comparison entries saved in this browser's local comparison list.",
    effect: "irreversible",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  }
]);

export function registerActions(registry) {
  registerLab(registry);
  // Share the read-only catalog (including audit_statutory_extension) with MCP.
  for (const tool of STATUTE_TOOLS) {
    registry.register({
      name: tool.name,
      description: tool.description,
      effect: "read",
      inputSchema: tool.inputSchema,
      execute: args => callStatuteTool(tool.name, args)
    });
  }
  registry.register({
    ...STATUTE_LOCAL_WRITE_TOOLS[0],
    execute: args => {
      const result = saveDeadlineWatch(args);
      if (!result.ok) return result;
      return { ok: true, data: { saved: result.data.saved, sessionOnly: result.data.sessionOnly } };
    }
  });
  registry.register({
    ...STATUTE_LOCAL_WRITE_TOOLS[1],
    execute: args => clearDeadlineWatch(args)
  });
}

import { callNorthstarTool, NORTHSTAR_TOOLS } from "../northstar-peer.mjs";
import { WriteWindow } from "./write-window.js";

export const BRIDGE_CALLER_ORIGINS = Object.freeze([
  "https://rightsmesh-desk.vercel.app",
  "https://statuteclock-peer.vercel.app",
  "https://velogrid-privacy.vercel.app"
]);

const TOOLS_BY_NAME = Object.fromEntries(NORTHSTAR_TOOLS.map(tool => [tool.name, tool]));

export function registerActions(registry) {
  registry.register({
    name: "get_privacy_profile",
    description: TOOLS_BY_NAME.get_privacy_profile.description,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: TOOLS_BY_NAME.get_privacy_profile.inputSchema,
    execute: args => callNorthstarTool("get_privacy_profile", args)
  });

  registry.register({
    name: "get_data_categories",
    description: TOOLS_BY_NAME.get_data_categories.description,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: TOOLS_BY_NAME.get_data_categories.inputSchema,
    execute: args => callNorthstarTool("get_data_categories", args)
  });

  registry.register({
    name: "get_retention_policy",
    description: TOOLS_BY_NAME.get_retention_policy.description,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: TOOLS_BY_NAME.get_retention_policy.inputSchema,
    execute: args => callNorthstarTool("get_retention_policy", args)
  });

  registry.register({
    name: "get_dsar_status",
    description: TOOLS_BY_NAME.get_dsar_status.description,
    effect: "read",
    // Run the read in the company's own window to access its first-party ledger.
    availability: "top-level",
    callerOrigins: ["https://rightsmesh-desk.vercel.app"],
    inputSchema: TOOLS_BY_NAME.get_dsar_status.inputSchema,
    execute: args => callNorthstarTool("get_dsar_status", args)
  });

  registry.register(WriteWindow.definition());
}

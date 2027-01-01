import { reviewDraft } from "./review.mjs";
import { DESK_TOOLS } from "../desk-core.mjs";
import { VALID_JURISDICTIONS, VALID_RIGHTS } from "../kit/privacy-guard.mjs";

export const PUBLIC_READ_CALLER_ORIGINS = Object.freeze(["*"]);

import PUBLIC_RETENTION_COMPARISON from "./retention.mjs";

export function getPublicDeskOverview() {
  return {
    ok: true,
    data: {
      mode: "public-bridge-readonly",
      version: 1,
      vaultCount: 0,
      hasActiveDraft: false,
      supportedJurisdictions: [...VALID_JURISDICTIONS],
      supportedRights: [...VALID_RIGHTS],
      zeroKeyFeatures: [
        "Local DSAR letter drafting in the browser without an AI key, with 5 industry sector checklists (SaaS, AdTech, E-Commerce, Fintech, Healthcare)",
        "Six-row public retention comparison for Northstar Cloud and VeloGrid AdTech",
        "Local SHA-256 Evidence Vault storing three-field receipts (ticketId, dueDate, sha256Receipt)",
        "Independent SHA-256 receipt integrity verifier (zero-key, browser-local)"
      ],
      limitations: [
        "Does not provide legal advice or determine claim validity",
        "Does not submit privacy requests to real companies or contact regulators",
        "Does not accept or store personal data in chat",
        "Does not compute statutory legal deadlines directly (delegated to StatuteClock)"
      ],
      publicRetentionComparison: PUBLIC_RETENTION_COMPARISON.map(row => ({ ...row })),
      partnerSites: {
        statuteClock: "https://statuteclock-peer.vercel.app/",
        northstarCloud: "https://northstar-cloud-lake.vercel.app/",
        velogridAdTech: "https://velogrid-privacy.vercel.app/"
      }
    }
  };
}

export function registerActions(registry) {
  const stateTool = DESK_TOOLS.find(tool => tool.name === "get_desk_state");
  registry.register({
    name: "get_desk_state",
    description: "Read RightsMesh Desk's public workbench overview: supported privacy jurisdictions and rights, zero-key capabilities, limitations, partner links, and the six-row public retention comparison. Returns no visitor Vault or personal data.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: stateTool.inputSchema,
    execute: () => getPublicDeskOverview()
  });
  registry.register({
    name: "review_draft_template",
    description: "Create an isolated local template preview in Desk. Only review status returns.",
    effect: "write",
    availability: "top-level",
    callerOrigins: ["https://statuteclock-peer.vercel.app"],
    inputSchema: {
      type: "object", additionalProperties: false, required: ["jurisdiction", "right"],
      properties: {
        jurisdiction: { type: "string", enum: [...VALID_JURISDICTIONS] },
        right: { type: "string", enum: [...VALID_RIGHTS] }
      }
    },
    execute(args, context) {
      if (context?.callerOrigin !== "https://statuteclock-peer.vercel.app" || typeof window === "undefined" ||
          window !== window.top || !window.opener) throw new Error("First-party review required");
      return reviewDraft(args);
    }
  });
}

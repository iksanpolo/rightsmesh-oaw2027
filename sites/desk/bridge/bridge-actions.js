// Public read-only bridge action for RightsMesh Desk.
// Runs in a hidden frame on Desk's origin with no visitor session, no Vault receipts,
// and no personal data. All state-changing Desk actions stay local-only in site-actions.js.
import { DESK_TOOLS } from "../desk-core.mjs";
import { VALID_JURISDICTIONS, VALID_RIGHTS } from "../kit/privacy-guard.mjs";

export const PUBLIC_READ_CALLER_ORIGINS = Object.freeze(["*"]);

const PUBLIC_RETENTION_COMPARISON = Object.freeze([
  {
    company: "Northstar Cloud",
    sourceUrl: "https://iksanpolo.github.io/rightsmesh-oaw2027/",
    category: "Account & Workspace Profile",
    retentionPeriod: "Active subscription + 30 days after closure",
    startsWhen: "Account closure starts the 30-day period."
  },
  {
    company: "Northstar Cloud",
    sourceUrl: "https://iksanpolo.github.io/rightsmesh-oaw2027/",
    category: "Security & Audit Telemetry",
    retentionPeriod: "90 days rolling",
    startsWhen: "Rolling window. The policy gives no separate start event."
  },
  {
    company: "Northstar Cloud",
    sourceUrl: "https://iksanpolo.github.io/rightsmesh-oaw2027/",
    category: "Customer Support Records",
    retentionPeriod: "180 days after resolution",
    startsWhen: "Support case resolution."
  },
  {
    company: "VeloGrid AdTech",
    sourceUrl: "https://velogrid-privacy.vercel.app/",
    category: "Ad Impression & Click Telemetry",
    retentionPeriod: "30 days rolling",
    startsWhen: "Rolling window. The policy gives no separate start event."
  },
  {
    company: "VeloGrid AdTech",
    sourceUrl: "https://velogrid-privacy.vercel.app/",
    category: "Pseudonymous Audience Segments",
    retentionPeriod: "60 days inactive expiry",
    startsWhen: "Inactivity."
  },
  {
    company: "VeloGrid AdTech",
    sourceUrl: "https://velogrid-privacy.vercel.app/",
    category: "Opt-Out & Consent Preference Records",
    retentionPeriod: "365 days for compliance proof",
    startsWhen: "Unavailable"
  }
]);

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
        northstarCloud: "https://iksanpolo.github.io/rightsmesh-oaw2027/",
        velogridAdTech: "https://velogrid-privacy.vercel.app/",
        agentAtlas: "https://agent-atlas-phi.vercel.app/"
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
}

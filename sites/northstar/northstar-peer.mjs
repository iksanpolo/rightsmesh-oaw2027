import { COMPANY_TOOLS, createCompanyPrivacyPeer } from "./kit/company-core.mjs";

export const NORTHSTAR_CONFIG = Object.freeze({
  originId: "northstar",
  companyName: "Northstar Cloud",
  policyVersion: "northstar-privacy-2026.1",
  ticketPrefix: "NS-DSAR",
  servicePromiseDays: 14,
  servicePromiseNote: "Northstar Cloud targets a 14-day company service promise for verified requests. This company target is separate from statutory deadlines calculated by StatuteClock.",
  supportedJurisdictions: ["gdpr_eu", "ccpa_ca", "pdp_id", "uk_gdpr"],
  supportedRights: ["access", "correct", "delete", "portability", "withdraw_consent", "restrict_processing"],
  dataCategories: [
    {
      id: "account_identity",
      label: "Account & Workspace Profile",
      purpose: "Workspace authentication, billing contact, and role-based access control.",
      sharedWithThirdParties: false
    },
    {
      id: "workspace_audit_logs",
      label: "Security & Audit Telemetry",
      purpose: "Abuse prevention, login anomaly detection, and tenant security logs.",
      sharedWithThirdParties: false
    },
    {
      id: "support_tickets",
      label: "Customer Support Records",
      purpose: "Troubleshooting and incident resolution requested by workspace users.",
      sharedWithThirdParties: false
    }
  ],
  retentionSummary: "Northstar Cloud deletes workspace profile records within 30 days of account closure, rotates security audit logs after 90 days, and purges closed support records after 180 days.",
  retentionSchedules: [
    {
      categoryId: "account_identity",
      retentionPeriod: "Active subscription + 30 days after closure",
      startsWhen: "Account closure starts the 30-day period.",
      deletionMethod: "Cryptographic erasure of tenant encryption keys and primary record purge"
    },
    {
      categoryId: "workspace_audit_logs",
      retentionPeriod: "90 days rolling",
      startsWhen: "Rolling window. The policy gives no separate start event.",
      deletionMethod: "Automated TTL partition drop"
    },
    {
      categoryId: "support_tickets",
      retentionPeriod: "180 days after resolution",
      startsWhen: "Support case resolution.",
      deletionMethod: "Scheduled database hard-delete and attachment scrub"
    }
  ]
});

export const northstarPeer = createCompanyPrivacyPeer(NORTHSTAR_CONFIG);
export const NORTHSTAR_TOOLS = COMPANY_TOOLS;
export const callNorthstarTool = (name, args) => northstarPeer.callTool(name, args);

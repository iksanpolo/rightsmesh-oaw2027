import { COMPANY_TOOLS, createCompanyPrivacyPeer } from "./kit/company-core.mjs";

export const VELOGRID_CONFIG = Object.freeze({
  originId: "velogrid",
  companyName: "VeloGrid AdTech",
  policyVersion: "velogrid-privacy-2026.1",
  ticketPrefix: "VG-DSAR",
  servicePromiseDays: null,
  servicePromiseNote: "VeloGrid AdTech makes no separate faster company service promise. Statutory deadlines are determined by StatuteClock based on jurisdiction and right.",
  supportedJurisdictions: ["gdpr_eu", "ccpa_ca", "pdp_id", "uk_gdpr"],
  supportedRights: ["access", "correct", "delete", "portability", "withdraw_consent", "restrict_processing"],
  dataCategories: [
    {
      id: "ad_impression_events",
      label: "Ad Impression & Click Telemetry",
      purpose: "Campaign attribution, frequency capping, and click-fraud filtering.",
      sharedWithThirdParties: true
    },
    {
      id: "audience_segments",
      label: "Pseudonymous Audience Segments",
      purpose: "Contextual and behavioral ad delivery across publisher networks.",
      sharedWithThirdParties: true
    },
    {
      id: "consent_signals",
      label: "Opt-Out & Consent Preference Records",
      purpose: "Enforcing regional opt-out, consent withdrawal, and processing restriction flags.",
      sharedWithThirdParties: false
    }
  ],
  retentionSummary: "VeloGrid AdTech expires raw ad impression logs after 30 days, refreshes audience segment links after 60 days, and keeps consent/opt-out enforcement proofs for 365 days.",
  retentionSchedules: [
    {
      categoryId: "ad_impression_events",
      retentionPeriod: "30 days rolling",
      deletionMethod: "Automated streaming bucket expiration"
    },
    {
      categoryId: "audience_segments",
      retentionPeriod: "60 days inactive expiry",
      deletionMethod: "Immediate suppression key tombstone and segment unlink"
    },
    {
      categoryId: "consent_signals",
      retentionPeriod: "365 days for compliance proof",
      deletionMethod: "Scheduled expiry after legal retention window"
    }
  ]
});

export const velogridPeer = createCompanyPrivacyPeer(VELOGRID_CONFIG);
export const VELOGRID_TOOLS = COMPANY_TOOLS;
export const callVelogridTool = (name, args) => velogridPeer.callTool(name, args);

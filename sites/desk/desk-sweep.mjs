import { VALID_JURISDICTIONS, VALID_RIGHTS } from "./kit/privacy-guard.mjs";
import { getIndustryPreset } from "./kit/industry-presets.mjs";
import { assertZeroPii, fail, ticketToken } from "./desk-evidence.mjs";

export const SWEEP_COMPANIES = Object.freeze([
  Object.freeze({ companyId: "northstar", companyName: "Northstar Cloud", sector: "saas" }),
  Object.freeze({ companyId: "velogrid", companyName: "VeloGrid AdTech", sector: "adtech" })
]);
const SWEEP_STATES = ["pending", "drafted", "submitted", "locked"];
const RIGHTS_ALIASES = new Map([["deletion", "delete"], ["rectification", "correct"]]);
const REQUESTS = new Map([
  ["access", "Provide access to the personal data you hold about me, including relevant sources and recipients."],
  ["correct", "Correct inaccurate personal data and explain the secure process for providing corrections."],
  ["delete", "Delete personal data where required and explain any retention exceptions and expiry dates."],
  ["opt_out", "Allow me to opt out of the sale or sharing of my personal information and confirm the scope of the opt-out."],
  ["portability", "Provide the applicable personal data in a structured, commonly used, machine-readable format."],
  ["withdraw_consent", "Record my withdrawal of consent and confirm which processing based on consent will stop."],
  ["restrict_processing", "Restrict processing where applicable and confirm which data and processing are affected."]
]);

export function validateCustomSweepCompany(company) {
  if (!company || typeof company !== "object" || Object.keys(company).some(key => !["companyName", "sector"].includes(key))) return fail("Use a public company name and an industry sector only.");
  const { companyName, sector } = company;
  const pii = assertZeroPii([companyName, sector]);
  if (!pii.ok) return pii;
  if (typeof companyName !== "string" || !/^[\p{L}\p{N}][\p{L}\p{N} .&'’()\-]{1,79}$/u.test(companyName.trim()) ||
      !(sector === "general" || getIndustryPreset(sector))) return fail("Enter a public organization name and choose a supported sector. Do not include personal details.");
  return { ok: true, companyName: companyName.trim(), sector };
}

export function createSweepController({ nowIso, findReceipt, legalBasis }) {
  let active = null;
  let sweepCounter = 0;
  const getActiveSweep = () => active ? structuredClone(active) : null;

  function createCompanySweep({ jurisdiction, right, companies = SWEEP_COMPANIES.map(company => company.companyId) } = {}) {
    right = RIGHTS_ALIASES.get(right) ?? right;
    if (!VALID_JURISDICTIONS.includes(jurisdiction) || !(VALID_RIGHTS.includes(right) || (right === "opt_out" && jurisdiction === "ccpa_ca"))) {
      return fail("Choose a supported jurisdiction and request type (sale/sharing opt-out is available for California).");
    }
    if (!Array.isArray(companies) || companies.length < 1 || companies.length > 20) return fail("Select between 1 and 20 companies.");
    const queue = [];
    const names = new Set();
    for (const choice of companies) {
      let company = SWEEP_COMPANIES.find(item => item.companyId === choice);
      if (!company) {
        const custom = validateCustomSweepCompany(choice);
        if (!custom.ok) return custom;
        company = { companyId: `custom-${queue.length + 1}`, companyName: custom.companyName, sector: custom.sector };
      }
      const normalizedName = company.companyName.normalize("NFKC").toLowerCase();
      if (names.has(normalizedName) || (typeof choice === "object" && SWEEP_COMPANIES.some(item => item.companyName.toLowerCase() === normalizedName))) return fail("Select each company only once.");
      names.add(normalizedName);
      const preset = getIndustryPreset(company.sector);
      const basis = right === "opt_out" ? "California CCPA / CPRA (Cal. Civ. Code § 1798.120)" : legalBasis[jurisdiction].label;
      const draft = {
        subject: `Privacy request (${right.replaceAll("_", " ")}) — ${company.companyName}`,
        body: [
          `To the privacy team at ${company.companyName},`, "", `Under ${basis}, I request that you:`,
          REQUESTS.get(right), "Please confirm receipt and provide a secure channel for any required verification.",
          ...(preset ? [`Please address relevant categories: ${preset.dataCategories.map(item => item.label).join("; ")}.`] : []),
          ...(right === "delete" && preset?.legalRetentionException ? [preset.legalRetentionException] : [])
        ].join("\n")
      };
      queue.push({ ...company, status: "pending", ticketId: null, draft });
    }
    active = { ok: true, sweepId: `RM-SWEEP-${++sweepCounter}`, createdAt: nowIso(), jurisdiction, right, completedCount: 0, totalCount: queue.length, companies: queue };
    return getActiveSweep();
  }

  function updateSweepCompanyStatus({ sweepId, companyId, status, ticketId } = {}) {
    const pii = assertZeroPii([sweepId, companyId, status, ticketId]);
    if (!pii.ok) return pii;
    if (!active || sweepId !== active.sweepId) return fail("This sweep is no longer active.");
    const company = active.companies.find(item => item.companyId === companyId);
    const next = SWEEP_STATES.indexOf(status);
    if (!company || next < 0 || next < SWEEP_STATES.indexOf(company.status)) return fail("Invalid company or sweep status transition.");
    const linkedTicket = ticketId ?? company.ticketId;
    if (linkedTicket !== null) {
      if (next < 2 || !ticketToken(linkedTicket) || (company.ticketId && company.ticketId !== linkedTicket) ||
          active.companies.some(item => item !== company && item.ticketId === linkedTicket)) return fail("Invalid or already linked sweep ticket.");
      const entry = findReceipt(linkedTicket);
      if (!entry || (entry.companyId && entry.companyId !== companyId) ||
          ((entry.record?.jurisdiction ?? entry.jurisdiction) && (entry.record?.jurisdiction ?? entry.jurisdiction) !== active.jurisdiction) ||
          ((entry.record?.right ?? entry.right) && (entry.record?.right ?? entry.right) !== active.right)) return fail("Choose a matching ticket saved in the Evidence Vault.");
    } else if (status === "locked") return fail("Saved receipt evidence is required to lock a sweep item.");
    company.status = status;
    company.ticketId = linkedTicket;
    active.completedCount = active.companies.filter(item => item.status === "submitted" || item.status === "locked").length;
    return getActiveSweep();
  }

  return { createCompanySweep, updateSweepCompanyStatus, getActiveSweep };
}

// Categories and stated durations from Desk's generated public retention table.
// These are operational sensitivity flags, not classifications under privacy law.
const RETENTION = [
  { companyId: "northstar", category: "Account & Workspace Profile", days: 30, sensitive: true, reasons: { delete: "Expiry starts only after account closure.", correct: "Check account and workspace profile accuracy." } },
  { companyId: "northstar", category: "Security & Audit Telemetry", days: 90, sensitive: true, reasons: { access: "Ask what security telemetry can be linked to your workspace." } },
  { companyId: "northstar", category: "Customer Support Records", days: 180, sensitive: false, reasons: { delete: "Support records can outlast account closure; expiry starts at resolution.", correct: "Ask how inaccurate support records can be annotated." } },
  { companyId: "velogrid", category: "Ad Impression & Click Telemetry", days: 30, sensitive: false, reasons: { opt_out: "Confirm how the opt-out applies to ad telemetry and downstream sharing." } },
  { companyId: "velogrid", category: "Pseudonymous Audience Segments", days: 60, sensitive: true, reasons: { access: "Ask for profiles and inferences behind pseudonymous segments.", opt_out: "Pseudonymous segments can remain relevant to ad targeting.", correct: "Ask how inaccurate segment assignments can be challenged." } },
  { companyId: "velogrid", category: "Opt-Out & Consent Preference Records", days: 365, sensitive: true, reasons: { delete: "Ask which preference records remain as compliance proof and when they expire.", opt_out: "Preference records are retained as compliance proof, not necessarily for advertising." } }
];

export function highlightRetentionRisks({ right } = {}) {
  right = RIGHTS_ALIASES.get(right) ?? (right === "withdraw_consent" ? "opt_out" : right);
  const longest = RETENTION.reduce((a, b) => a.days >= b.days ? a : b);
  const details = ({ companyId, category, days, sensitive }) => ({ companyId, category, days, sensitive });
  return {
    longestRetention: details(longest),
    sensitiveCategories: RETENTION.filter(row => row.sensitive).map(details),
    highlighted: RETENTION.filter(row => Object.hasOwn(row.reasons, right)).map(row => ({ ...details(row), reason: row.reasons[right] }))
  };
}

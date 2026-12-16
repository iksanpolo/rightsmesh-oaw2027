import { assertNoPii, VALID_JURISDICTIONS, VALID_RIGHTS } from "./kit/privacy-guard.mjs";
import { isValidIsoDate, toAgentReceipt } from "./kit/receipt.mjs";

export const REGULATOR_AUTHORITIES = Object.freeze({
  gdpr_eu: Object.freeze({
    name: "Competent national Data Protection Authority (EU GDPR)",
    website: "https://www.edpb.europa.eu/about-edpb/our-members_en",
    legalBasis: "Regulation (EU) 2016/679, Articles 12(3) and 77",
    sourceUrl: "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng",
    baseDeadline: "Generally one calendar month; up to two further months under the conditions in Article 12(3).",
    filingNote: "Find the competent national authority in the EDPB directory; the EDPB is not the complaint recipient."
  }),
  uk_gdpr: Object.freeze({
    name: "Information Commissioner's Office (ICO)",
    website: "https://ico.org.uk/make-a-complaint/personal-information-complaint",
    legalBasis: "UK GDPR Article 12A; Data Protection Act 2018 section 165",
    sourceUrl: "https://www.legislation.gov.uk/ukpga/2025/18/part/5/chapter/1",
    baseDeadline: "Generally one calendar month from the applicable start date; exceptions and extensions may apply.",
    filingNote: "Use the ICO's official complaint form."
  }),
  ccpa_ca: Object.freeze({
    name: "California Privacy Protection Agency (CPPA)",
    website: "https://cppa.ca.gov/faq",
    legalBasis: "Cal. Civ. Code §§ 1798.120, 1798.130 and 1798.199.45; 11 CCR §§ 7021 and 7026",
    sourceUrl: "https://cppa.ca.gov/pdf/20260101_ccpa_statute.pdf",
    baseDeadline: "45 calendar days for know, delete or correct; sale/sharing opt-out as soon as feasible, no more than 15 business days.",
    filingNote: "Follow the official complaint link in the CPPA FAQ."
  }),
  pdp_id: Object.freeze({
    name: "Lembaga Pelindungan Data Pribadi (authority designated under Article 58)",
    website: "https://jdih.komdigi.go.id/produk_hukum/view/id/832/t/crc32/",
    legalBasis: "UU No. 27 Tahun 2022, Pasal 30, 32, 40–41, 43–45, 58 dan 60",
    sourceUrl: "https://peraturan.bpk.go.id/Download/224884/UU%20Nomor%2027%20Tahun%202022.pdf",
    baseDeadline: "3 × 24 hours for specified access, correction, withdrawal and restriction duties; no general 72-hour deletion deadline.",
    filingNote: "This is the official law register, not a complaint portal. Confirm the designated authority's current filing route before sending."
  })
});

export const fail = reason => ({ ok: false, reason });
export const validOptionalDate = value => value == null || isValidIsoDate(value);
export const ticketToken = value => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/.test(value);
export const boundedText = (value, max) => typeof value === "string" && value.length <= max &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff]/u.test(value);

// Reuse the Kit guard without changing agent-side validation; never echo rejected data.
export function assertZeroPii(value) {
  return assertNoPii(value).ok ? { ok: true } : fail("Personal data is not allowed in this local feature.");
}

// The Kit's phone heuristic sees a date-prefixed version as a phone number.
// Exempt only the structured date + short version suffix, not other record fields.
export function receiptPiiView(receipt) {
  const policyVersion = receipt?.record?.policyVersion;
  if (typeof policyVersion !== "string" || !/^\d{4}-\d{2}-\d{2}\.v\d{1,4}$/.test(policyVersion) ||
      !isValidIsoDate(policyVersion.slice(0, 10))) return receipt;
  return { ...receipt, record: { ...receipt.record, policyVersion: policyVersion.slice(0, 10) } };
}

function statutoryAssessment(statutoryDueDate, todayDate) {
  if (!isValidIsoDate(statutoryDueDate) || !isValidIsoDate(todayDate)) {
    return { complianceStatus: "statutory_deadline_unverified", daysOverdue: null };
  }
  const daysOverdue = Math.max(0, (Date.parse(todayDate) - Date.parse(statutoryDueDate)) / 86400000);
  return { complianceStatus: daysOverdue ? "overdue" : "within_window", daysOverdue };
}

export const TICKET_STATUSES = Object.freeze(["received", "verifying", "extension_claimed", "fulfilled", "overdue", "not_found"]);
export function validTimestamp(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value) &&
    isValidIsoDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

export function parseTicketStatusSnapshot(input) {
  const keys = ["ticketId", "status", "updatedAt", "extensionClaimed", "extensionReason", "companyTargetDate"];
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail("A status snapshot object is required.");
  const pii = assertZeroPii(input);
  if (!pii.ok) return pii;
  if (Object.keys(input).some(key => !keys.includes(key))) return fail("Unexpected status snapshot field.");
  const { ticketId, status, updatedAt, extensionClaimed = status === "extension_claimed", extensionReason = null, companyTargetDate = null } = input;
  if (!ticketToken(ticketId) || !TICKET_STATUSES.includes(status) || !validTimestamp(updatedAt) ||
      typeof extensionClaimed !== "boolean" || (status === "extension_claimed" && !extensionClaimed) ||
      (extensionReason !== null && (!extensionClaimed || !boundedText(extensionReason, 300))) || !validOptionalDate(companyTargetDate)) {
    return fail("Invalid ticket status, timestamp, extension, or company target date.");
  }
  return { ok: true, snapshot: { ticketId, status, updatedAt, extensionClaimed, extensionReason, companyTargetDate } };
}

export function evaluateReceiptCompliance({ receipt, statutoryDueDate = receipt?.statutoryDueDate, todayDate } = {}) {
  const assessment = statutoryAssessment(statutoryDueDate, todayDate);
  const snapshot = receipt?.statusSnapshot;
  let badge;
  if (snapshot?.status === "fulfilled") badge = "Fulfilled";
  else if (assessment.complianceStatus === "overdue") badge = "Overdue";
  else if (snapshot?.extensionClaimed || snapshot?.status === "extension_claimed") badge = "Extension Claimed";
  else if (assessment.complianceStatus === "within_window") badge = "On Track";
  else badge = "Unverified Deadline";
  return { ...assessment, badge };
}

const escapeMarkdown = text => text.replace(/[\\`*_{}\[\]()#+!|<>~&]/g, "\\$&");

export function buildEscalationDossier({ receipt, statutoryDueDate, companyTargetDate, todayDate, notes = "" } = {}, nowIso = () => new Date().toISOString()) {
  const pii = assertZeroPii({ receipt: receiptPiiView(receipt), statutoryDueDate, companyTargetDate, todayDate, notes });
  if (!pii.ok) return pii;
  const parsed = toAgentReceipt(receipt);
  if (!parsed.ok || !ticketToken(receipt.ticketId)) return fail("A valid receipt ticket ID and SHA-256 digest are required.");
  const jurisdiction = receipt.record?.jurisdiction ?? receipt.jurisdiction;
  const right = receipt.record?.right ?? receipt.right;
  if (!VALID_JURISDICTIONS.includes(jurisdiction) || !VALID_RIGHTS.includes(right)) {
    return fail("Select the receipt's jurisdiction and request type before building a dossier.");
  }
  const target = companyTargetDate ?? receipt.statusSnapshot?.companyTargetDate ?? receipt.companyTargetDate ?? receipt.dueDate;
  const due = statutoryDueDate === undefined ? receipt.statutoryDueDate : statutoryDueDate;
  if (![target, due, todayDate].every(validOptionalDate)) return fail("Dates must be valid calendar dates (YYYY-MM-DD).");
  if (!boundedText(notes, 500)) return fail("Notes must be plain text, up to 500 characters, without personal details.");

  const authority = REGULATOR_AUTHORITIES[jurisdiction];
  const generatedAt = nowIso();
  const { ticketId, sha256Receipt } = parsed.data;
  const dossierId = `RM-DOSSIER-${ticketId}-${sha256Receipt.slice(0, 12)}`;
  const { complianceStatus, daysOverdue } = statutoryAssessment(due, todayDate);
  const verificationBlock = { ...parsed.data, algorithm: "SHA-256", canonicalRecordIncludedInVault: Boolean(receipt.record) };
  const snapshot = receipt.statusSnapshot ? parseTicketStatusSnapshot(receipt.statusSnapshot) : null;
  const ticketStatus = snapshot?.ok && snapshot.snapshot.ticketId === ticketId ? snapshot.snapshot : null;
  const company = receipt.companyId === "northstar" ? "Northstar Cloud" : receipt.companyId === "velogrid" ? "VeloGrid AdTech" : null;
  const localLock = receipt.record?.originId === "rightsmesh_desk";
  const lockDate = validTimestamp(receipt.lockedAt) ? receipt.lockedAt : null;
  const subject = `Privacy rights escalation — ${ticketId}`;
  const markdownReport = [
    `# ${subject}`, "", `Dossier ID: ${dossierId}`, `Generated: ${generatedAt}`,
    `Jurisdiction: ${jurisdiction}`, `Request type: ${right}`, "",
    "## Where to file", authority.name, `Official site: ${authority.website}`, authority.filingNote,
    `Legal basis: ${authority.legalBasis}`, `Baseline: ${authority.baseDeadline}`, `Source: ${authority.sourceUrl}`, "",
    "## Case timeline", `Company: ${company ?? "Not established by this receipt"}`,
    `Vault entry recorded: ${lockDate ?? "Not provided"}`, `Company target date: ${target ?? "Not provided"}`,
    `Estimated statutory response date: ${due ?? "Not verified"}`, `Assessment date: ${todayDate ?? "Not provided"}`,
    `Deadline comparison: ${complianceStatus}`, `Days past supplied date: ${daysOverdue ?? "Not assessed"}`,
    `Latest recorded ticket status (not independently verified): ${ticketStatus?.status ?? "Not recorded"}`,
    ...(ticketStatus ? [`Status recorded at: ${ticketStatus.updatedAt}`, `Extension claimed: ${ticketStatus.extensionClaimed ? "Yes (not verified)" : "No"}`] : []),
    "A deadline comparison is not a finding of infringement. Verify the clock start, any extension and actual response date before filing.",
    ...(notes.trim() ? ["", "## Non-personal notes", ...escapeMarkdown(notes.trim()).split(/\r\n?|\n/).map(line => `> ${line}`)] : []), "",
    "## Receipt verification", `Ticket: ${ticketId}`, `Original receipt target date: ${parsed.data.dueDate ?? "Not provided"}`,
    `SHA-256: ${sha256Receipt}`,
    receipt.record ? "Canonical record is available in the Vault export. A hash match checks integrity, not authenticity." : "The receipt is opaque; Desk cannot independently recompute its digest.",
    ...(localLock ? ["This is a local Desk lock, not proof of submission to a company."] : []), "",
    "## Request for review", "Please review the handling of this privacy rights request and advise on any further information needed."
  ].join("\n");
  const mailtoUrl = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(markdownReport)}`;
  return { ok: true, dossierId, generatedAt, jurisdiction, right, authority, complianceStatus, daysOverdue, markdownReport, mailtoUrl, verificationBlock };
}

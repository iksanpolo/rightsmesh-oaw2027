import {
  assertNoPii,
  VALID_JURISDICTIONS,
  VALID_RIGHTS
} from "./kit/privacy-guard.mjs";
import {
  canonicalReceiptPayload,
  createReceiptRecord,
  sha256Hex,
  toAgentReceipt,
  verifyReceiptHash
} from "./kit/receipt.mjs";
import { createDeskWriteWindowController } from "./kit/write-window.mjs";
import { getIndustryPreset } from "./kit/industry-presets.mjs";
import { buildEscalationDossier, fail, parseTicketStatusSnapshot, validOptionalDate } from "./desk-evidence.mjs";
import { createSweepController } from "./desk-sweep.mjs";
import { auditVault, exportVaultBundle, parseVaultJson } from "./desk-vault.mjs";
export { buildEscalationDossier, evaluateReceiptCompliance, REGULATOR_AUTHORITIES, TICKET_STATUSES } from "./desk-evidence.mjs";
export { highlightRetentionRisks, SWEEP_COMPANIES, validateCustomSweepCompany } from "./desk-sweep.mjs";

const EMPTY_OBJECT_SCHEMA = Object.freeze({
  type: "object",
  properties: {},
  additionalProperties: false
});

export const DESK_ORIGIN_ID = "rightsmesh_desk";
export const DESK_POLICY_VERSION = "2026-12-08.v1";

export const DESK_ALLOWLISTED_COMPANY_ORIGINS = Object.freeze([
  "https://iksanpolo.github.io",
  "https://northstar-cloud-lake.vercel.app",
  "https://velogrid-privacy.vercel.app",
  "https://velogrid-privacy-mavtd17w5-iksanpolos-projects.vercel.app"
]);

const LEGAL_BASIS_BY_JURISDICTION = Object.freeze({
  gdpr_eu: {
    label: "EU GDPR (Regulation (EU) 2016/679)",
    citation: "Articles 12, 15, 16, 17, 18, 20, and 77",
    note: "Statutory response period is generally one calendar month from receipt under Art. 12(3), calculated separately by StatuteClock."
  },
  uk_gdpr: {
    label: "UK GDPR & Data Protection Act 2018",
    citation: "Article 12A and Chapter III rights",
    note: "Statutory response period starts from the latest verified clock-start event and UK holiday region, calculated separately by StatuteClock."
  },
  ccpa_ca: {
    label: "California CCPA / CPRA",
    citation: "Cal. Civ. Code § 1798.105–1798.130 & 11 CCR § 7021(b)",
    note: "Conservative 45-day estimate counts the business's local receipt date as day one, calculated separately by StatuteClock."
  },
  pdp_id: {
    label: "Indonesia UU PDP (UU No. 27 Tahun 2022)",
    citation: "Pasal 6–13, Pasal 30–32, dan Pasal 43–45",
    note: "72-hour operational rules apply only to specific verified rights (access, correction, withdrawal, restriction); deletion has no general 72-hour statutory deadline."
  }
});

const RIGHT_LABELS = Object.freeze({
  access: "Access to Personal Data",
  correct: "Correction / Rectification of Personal Data",
  delete: "Deletion / Erasure of Personal Data",
  portability: "Data Portability",
  withdraw_consent: "Withdrawal of Consent",
  restrict_processing: "Restriction of Processing"
});

export const DESK_TOOLS = Object.freeze([
  {
    name: "get_desk_state",
    effect: "read",
    description: "Read the current non-PII RightsMesh Desk case selection, version, draft summary, and SHA-256 vault counts.",
    inputSchema: EMPTY_OBJECT_SCHEMA
  },
  {
    name: "set_jurisdiction_and_right",
    effect: "write",
    description: "Set the active privacy jurisdiction and right on RightsMesh Desk using expectedVersion optimistic concurrency.",
    inputSchema: {
      type: "object",
      properties: {
        jurisdiction: { type: "string", enum: [...VALID_JURISDICTIONS] },
        right: { type: "string", enum: [...VALID_RIGHTS] },
        expectedVersion: { type: "integer", minimum: 1 }
      },
      required: ["jurisdiction", "right", "expectedVersion"],
      additionalProperties: false
    }
  },
  {
    name: "draft_dsar_letter",
    effect: "write",
    description: "Generate a local-only, zero-PII DSAR letter template and preview verification hash for the selected jurisdiction and right.",
    inputSchema: {
      type: "object",
      properties: {
        jurisdiction: { type: "string", enum: [...VALID_JURISDICTIONS] },
        right: { type: "string", enum: [...VALID_RIGHTS] },
        expectedVersion: { type: "integer", minimum: 1 }
      },
      required: ["jurisdiction", "right", "expectedVersion"],
      additionalProperties: false
    }
  },
  {
    name: "lock_escalation_receipt",
    effect: "irreversible",
    description: "Irreversibly lock the confirmed non-PII escalation preview into the local SHA-256 Evidence Vault and return a 3-field receipt.",
    inputSchema: {
      type: "object",
      properties: {
        expectedVersion: { type: "integer", minimum: 1 },
        confirmedPreviewHash: { type: "string", minLength: 64, maxLength: 64 }
      },
      required: ["expectedVersion", "confirmedPreviewHash"],
      additionalProperties: false
    }
  }
]);

function rejectExtraKeys(args, allowedKeys) {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    return { ok: false, reason: "Arguments must be a plain object." };
  }
  for (const key of Object.keys(args)) {
    if (!allowedKeys.includes(key)) {
      return { ok: false, reason: `Unexpected argument: ${key}` };
    }
  }
  return { ok: true };
}

function buildNonPiiTemplate(jurisdiction, right) {
  const basis = LEGAL_BASIS_BY_JURISDICTION[jurisdiction];
  const rightLabel = RIGHT_LABELS[right];
  const templateSubject = `Privacy Rights Request — ${rightLabel} (${basis.label})`;
  const templateBody = [
    "To the Privacy Team / Data Protection Officer,",
    "",
    `I am submitting a formal request to exercise my right to ${rightLabel} under ${basis.label} (${basis.citation}).`,
    "",
    "Requester details (filled locally in your browser only — never shared with assistants):",
    "- Full name: [YOUR FULL NAME]",
    "- Contact email: [YOUR CONTACT EMAIL]",
    "- Account or customer reference: [YOUR ACCOUNT REFERENCE]",
    "",
    "Please confirm receipt of this request and provide a written response within the applicable statutory timeframe.",
    `Reference note: ${basis.note}`,
    "",
    "Note: This draft is prepared for self-help organizational use and is not legal advice.",
    "",
    "Sincerely,",
    "[YOUR FULL NAME]"
  ].join("\n");

  return {
    jurisdiction,
    right,
    legalBasisLabel: basis.label,
    legalCitation: basis.citation,
    legalBasisNote: basis.note,
    templateSubject,
    templateBody
  };
}

/**
 * Local browser-only helper for panel 1 mailto: link and copyable letter.
 * Never called by agents, never stored in Desk agent state or SHA-256 receipts.
 */
export function buildLocalMailtoDraft({
  templateSubject,
  templateBody,
  industrySector = "general",
  recipientEmail = "",
  requesterName = "",
  requesterEmail = "",
  requesterAccountRef = ""
}) {
  const safeName = requesterName.trim() || "[YOUR FULL NAME]";
  const safeEmail = requesterEmail.trim() || "[YOUR CONTACT EMAIL]";
  const safeRef = requesterAccountRef.trim() || "[YOUR ACCOUNT REFERENCE]";
  const preset = getIndustryPreset(industrySector);
  let bodyWithIndustry = String(templateBody || "");
  if (preset && Array.isArray(preset.dsarChecklist) && preset.dsarChecklist.length > 0) {
    const checklistLines = [
      "",
      `Industry-specific items to address (${preset.label}):`,
      ...preset.dsarChecklist.map(item => `- ${item}`),
      ...(preset.legalRetentionException ? [`Note on statutory retention: ${preset.legalRetentionException}`] : [])
    ].join("\n");
    const marker = "\nNote: This draft is prepared";
    if (bodyWithIndustry.includes(marker)) {
      bodyWithIndustry = bodyWithIndustry.replace(marker, `${checklistLines}\n${marker}`);
    } else {
      bodyWithIndustry = `${bodyWithIndustry}\n${checklistLines}`;
    }
  }
  const filledBody = bodyWithIndustry
    .replaceAll("[YOUR FULL NAME]", safeName)
    .replaceAll("[YOUR CONTACT EMAIL]", safeEmail)
    .replaceAll("[YOUR ACCOUNT REFERENCE]", safeRef);
  const to = String(recipientEmail || "").trim();
  const params = new URLSearchParams({
    subject: String(templateSubject || ""),
    body: filledBody
  });
  return {
    filledBody,
    mailtoHref: `mailto:${encodeURIComponent(to)}?${params.toString().replaceAll("+", "%20")}`
  };
}

/**
 * Independent zero-key SHA-256 receipt verifier for Desk Evidence Vault UI.
 * Re-computes the canonical SHA-256 hash and detects any 1-character tamper.
 */
export async function verifyReceiptJsonPayload(recordJsonText, expectedHash) {
  const hash = String(expectedHash || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) {
    return { ok: false, reason: "Expected SHA-256 verification code must be 64 lowercase hexadecimal characters." };
  }
  let parsed;
  try {
    parsed = JSON.parse(String(recordJsonText || ""));
  } catch {
    return { ok: false, reason: "Canonical receipt JSON could not be parsed. Paste a valid JSON object." };
  }
  let canonical;
  try {
    canonical = canonicalReceiptPayload(parsed);
  } catch (err) {
    return { ok: false, reason: err.message };
  }
  const actualHash = await sha256Hex(canonical);
  const valid = actualHash === hash;
  return {
    ok: true,
    data: {
      valid,
      ticketId: parsed.ticketId,
      actualHash,
      expectedHash: hash,
      reason: valid
        ? "VALID: Canonical record matches the SHA-256 verification code."
        : "TAMPERED / MISMATCH: Computed SHA-256 does not match the expected verification code."
    }
  };
}

export function createRightsMeshDesk(config = {}) {
  let version = 1;
  let ticketCounter = 0;
  let jurisdiction = "gdpr_eu";
  let right = "access";
  let activeDraft = null;
  let lockInFlight = false;
  const vaultEntries = [];

  const nowIso = config.nowIso || (() => new Date().toISOString());
  const sweepController = createSweepController({
    nowIso,
    legalBasis: LEGAL_BASIS_BY_JURISDICTION,
    findReceipt: ticketId => {
      const matches = vaultEntries.filter(entry => entry.ticketId === ticketId);
      return matches.length === 1 ? matches[0] : null;
    }
  });
  const writeWindowController = createDeskWriteWindowController({
    allowlistedOrigins: config.allowlistedOrigins || DESK_ALLOWLISTED_COMPANY_ORIGINS,
    now: config.now
  });

  function getDeskState(args = {}) {
    const keyCheck = rejectExtraKeys(args, []);
    if (!keyCheck.ok) return keyCheck;
    return {
      ok: true,
      data: {
        originId: DESK_ORIGIN_ID,
        policyVersion: DESK_POLICY_VERSION,
        version,
        jurisdiction,
        right,
        activeDraft: activeDraft
          ? {
              jurisdiction: activeDraft.jurisdiction,
              right: activeDraft.right,
              templateSubject: activeDraft.templateSubject,
              previewHash: activeDraft.previewHash,
              draftedAtVersion: activeDraft.draftedAtVersion
            }
          : null,
        vaultCount: vaultEntries.length,
        vaultReceipts: vaultEntries.map(entry => ({
          ticketId: entry.ticketId,
          dueDate: entry.dueDate,
          sha256Receipt: entry.sha256Receipt,
          sourceLabel: entry.sourceLabel,
          statutoryDueDate: entry.statutoryDueDate ?? null
        })),
        pendingWriteWindows: writeWindowController.pendingCount()
      }
    };
  }

  function validateSelectionAndVersion(args) {
    const keyCheck = rejectExtraKeys(args, ["jurisdiction", "right", "expectedVersion"]);
    if (!keyCheck.ok) return keyCheck;
    const piiCheck = assertNoPii(args, "deskArguments");
    if (!piiCheck.ok) return piiCheck;
    if (!VALID_JURISDICTIONS.includes(args.jurisdiction)) {
      return { ok: false, reason: `Unsupported jurisdiction: ${args.jurisdiction}` };
    }
    if (!VALID_RIGHTS.includes(args.right)) {
      return { ok: false, reason: `Unsupported privacy right: ${args.right}` };
    }
    if (!Number.isInteger(args.expectedVersion) || args.expectedVersion !== version) {
      return {
        ok: false,
        reason: `Version conflict: expectedVersion ${args.expectedVersion} does not match current version ${version}.`
      };
    }
    return { ok: true };
  }

  function setJurisdictionAndRight(args = {}) {
    const check = validateSelectionAndVersion(args);
    if (!check.ok) return check;
    jurisdiction = args.jurisdiction;
    right = args.right;
    activeDraft = null;
    version += 1;
    return {
      ok: true,
      data: {
        version,
        jurisdiction,
        right,
        legalBasisLabel: LEGAL_BASIS_BY_JURISDICTION[jurisdiction].label,
        legalBasisNote: LEGAL_BASIS_BY_JURISDICTION[jurisdiction].note
      }
    };
  }

  async function draftDsarLetter(args = {}) {
    const check = validateSelectionAndVersion(args);
    if (!check.ok) return check;
    const template = buildNonPiiTemplate(args.jurisdiction, args.right);
    const previewCanonical = JSON.stringify({
      originId: DESK_ORIGIN_ID,
      policyVersion: DESK_POLICY_VERSION,
      jurisdiction: args.jurisdiction,
      right: args.right,
      templateSubject: template.templateSubject,
      vaultCount: vaultEntries.length
    });
    const previewHash = await sha256Hex(previewCanonical);
    const current = validateSelectionAndVersion(args);
    if (!current.ok) return current;
    jurisdiction = args.jurisdiction;
    right = args.right;
    version += 1;
    activeDraft = {
      ...template,
      previewHash,
      draftedAtVersion: version
    };
    return {
      ok: true,
      data: {
        version,
        jurisdiction: activeDraft.jurisdiction,
        right: activeDraft.right,
        legalBasisLabel: activeDraft.legalBasisLabel,
        legalCitation: activeDraft.legalCitation,
        legalBasisNote: activeDraft.legalBasisNote,
        templateSubject: activeDraft.templateSubject,
        templateBody: activeDraft.templateBody,
        previewHash: activeDraft.previewHash,
        localOnlyNotice: "Add personal details only in the local form on this page. Personal details are never sent to assistants or receipts."
      }
    };
  }

  function preflightLockEscalationReceipt(args = {}) {
    const keyCheck = rejectExtraKeys(args, ["expectedVersion", "confirmedPreviewHash"]);
    if (!keyCheck.ok) return keyCheck;
    const piiCheck = assertNoPii(args, "lockEscalationArguments");
    if (!piiCheck.ok) return piiCheck;
    if (!Number.isInteger(args.expectedVersion) || args.expectedVersion !== version) {
      return {
        ok: false,
        reason: `Version conflict: expectedVersion ${args.expectedVersion} does not match current version ${version}.`
      };
    }
    if (!activeDraft) {
      return {
        ok: false,
        reason: "No local DSAR draft preview is ready to lock. Draft a request first."
      };
    }
    if (typeof args.confirmedPreviewHash !== "string" || args.confirmedPreviewHash !== activeDraft.previewHash) {
      return {
        ok: false,
        reason: "Preview hash mismatch. Review the latest draft preview before locking."
      };
    }
    return {
      ok: true,
      data: {
        version,
        jurisdiction: activeDraft.jurisdiction,
        right: activeDraft.right,
        legalBasisLabel: activeDraft.legalBasisLabel,
        previewHash: activeDraft.previewHash,
        dueDate: null,
        deadlineNote: "No company target date is attached to a local Desk receipt. Statutory deadlines are calculated separately by StatuteClock."
      }
    };
  }

  async function lockEscalationReceipt(args = {}) {
    if (lockInFlight) {
      return { ok: false, reason: "An escalation receipt lock is already in progress." };
    }
    const preflight = preflightLockEscalationReceipt(args);
    if (!preflight.ok) return preflight;

    lockInFlight = true;
    const reservedVersion = version + 1;
    const previousCounter = ticketCounter;
    let reservedCounter = previousCounter + 1;
    while (vaultEntries.some(entry => entry.ticketId === `RM-ESC-${String(reservedCounter).padStart(4, "0")}`)) reservedCounter += 1;
    version = reservedVersion;
    ticketCounter = reservedCounter;
    try {
      const receivedAt = nowIso();
      const ticketId = `RM-ESC-${String(reservedCounter).padStart(4, "0")}`;
      const { agentReceipt, record } = await createReceiptRecord({
        ticketId,
        originId: DESK_ORIGIN_ID,
        jurisdiction: activeDraft.jurisdiction,
        right: activeDraft.right,
        receivedAt,
        dueDate: null,
        policyVersion: DESK_POLICY_VERSION
      });
      vaultEntries.unshift({
        ...agentReceipt,
        sourceLabel: "RightsMesh Desk (Local Escalation Lock)",
        companyTargetDate: null,
        statutoryDueDate: null,
        lockedAt: receivedAt,
        verifiableLocally: true,
        record
      });
      return {
        ok: true,
        data: {
          ticketId: agentReceipt.ticketId,
          dueDate: agentReceipt.dueDate,
          sha256Receipt: agentReceipt.sha256Receipt
        }
      };
    } catch (err) {
      version = reservedVersion - 1;
      ticketCounter = previousCounter;
      throw err;
    } finally {
      lockInFlight = false;
    }
  }

  function importCompanyReceipt(rawReceipt, { sourceLabel = "Company Peer Receipt", statutoryDueDate = null, caseContext } = {}) {
    const piiCheck = assertNoPii({ rawReceipt, sourceLabel, statutoryDueDate }, "vaultImport");
    if (!piiCheck.ok) return piiCheck;
    const parsed = toAgentReceipt(rawReceipt);
    if (!parsed.ok) return parsed;
    if (vaultEntries.some(e => e.ticketId === parsed.data.ticketId && e.sha256Receipt === parsed.data.sha256Receipt)) {
      return { ok: false, reason: "This receipt is already stored in the Evidence Vault." };
    }
    vaultEntries.unshift({
      ...parsed.data,
      sourceLabel,
      companyTargetDate: parsed.data.dueDate,
      statutoryDueDate,
      lockedAt: nowIso(),
      verifiableLocally: false,
      record: null,
      ...(caseContext?.companyId === "northstar" &&
        caseContext.companyOrigin === "https://northstar-cloud-lake.vercel.app" && { companyOrigin: caseContext.companyOrigin }),
      ...(VALID_JURISDICTIONS.includes(caseContext?.jurisdiction) && VALID_RIGHTS.includes(caseContext?.right) && {
        jurisdiction: caseContext.jurisdiction,
        right: caseContext.right,
        ...(["northstar", "velogrid"].includes(caseContext.companyId) && { companyId: caseContext.companyId })
      })
    });
    version += 1;
    return { ok: true, data: parsed.data };
  }

  function getVaultEntries() {
    return structuredClone(vaultEntries);
  }

  function recordTicketStatusSnapshot(input) {
    const parsed = parseTicketStatusSnapshot(input);
    if (!parsed.ok) return parsed;
    const { snapshot } = parsed;
    const matches = vaultEntries.filter(entry => entry.ticketId === snapshot.ticketId);
    if (matches.length !== 1) return fail("The ticket is missing or ambiguous in the Vault.");
    const [entry] = matches;
    if (entry.statusSnapshot && snapshot.status === "not_found" && entry.statusSnapshot.status !== "not_found") {
      return fail("A lookup miss (not_found) cannot overwrite an existing recorded ticket status.");
    }
    if (entry.statusSnapshot && Date.parse(snapshot.updatedAt) < Date.parse(entry.statusSnapshot.updatedAt)) {
      return fail("An older snapshot cannot replace the latest ticket status.");
    }
    entry.statusSnapshot = snapshot;
    return { ok: true, snapshot: { ...snapshot } };
  }

  async function verifyVaultEntry(ticketId) {
    const entry = vaultEntries.find(e => e.ticketId === ticketId);
    if (!entry) return { ok: false, reason: `Ticket not found in vault: ${ticketId}` };
    if (!entry.record) {
      return {
        ok: true,
        data: {
          ticketId: entry.ticketId,
          verified: null,
          mode: "opaque_company_receipt",
          note: "This verification code came from a company site. Desk stores it as received. Ticket numbers may identify you. Keep this receipt private."
        }
      };
    }
    const verified = await verifyReceiptHash(entry.record, entry.sha256Receipt);
    return {
      ok: true,
      data: {
        ticketId: entry.ticketId,
        verified,
        mode: "local_desk_canonical_sha256"
      }
    };
  }

  function getReceiptForVerification(ticketId) {
    const entry = ticketId
      ? vaultEntries.find(e => e.ticketId === ticketId && e.record)
      : vaultEntries.find(e => e.record);
    if (!entry) {
      return { ok: false, reason: "No locally verifiable Desk receipt is in the Evidence Vault yet. Lock a local draft first." };
    }
    return {
      ok: true,
      data: {
        ticketId: entry.ticketId,
        sha256Receipt: entry.sha256Receipt,
        canonicalRecord: { ...entry.record }
      }
    };
  }

  function exportNonPiiVaultBundle({ includeEvidence = false } = {}) {
    const entries = includeEvidence ? vaultEntries : vaultEntries.map(({
      ticketId, dueDate, sha256Receipt, sourceLabel, companyTargetDate, statutoryDueDate, lockedAt
    }) => ({ ticketId, dueDate, sha256Receipt, sourceLabel, companyTargetDate, statutoryDueDate, lockedAt }));
    return exportVaultBundle(entries, nowIso(), includeEvidence);
  }

  function importVaultJson(rawJsonText) {
    if (lockInFlight) return fail("Wait for the current receipt lock to finish before importing.");
    const parsed = parseVaultJson(rawJsonText);
    if (!parsed.ok) return parsed;
    const tickets = new Set(vaultEntries.map(entry => entry.ticketId));
    const additions = parsed.entries.filter(entry => {
      if (tickets.has(entry.ticketId)) return false;
      tickets.add(entry.ticketId);
      return true;
    });
    if (additions.length) {
      vaultEntries.unshift(...additions);
      version += 1;
    }
    return { ok: true, importedCount: additions.length, skippedDuplicateCount: parsed.entries.length - additions.length, totalCount: vaultEntries.length };
  }

  function verifyAllVaultReceipts() {
    return auditVault(vaultEntries);
  }

  function setReceiptStatutoryDueDate({ ticketId, sha256Receipt, statutoryDueDate }) {
    if (!validOptionalDate(statutoryDueDate)) return fail("Use a valid StatuteClock date (YYYY-MM-DD) or leave it blank.");
    const entry = vaultEntries.find(item => item.ticketId === ticketId && item.sha256Receipt === sha256Receipt);
    if (!entry) return fail("Receipt not found in the Vault.");
    entry.statutoryDueDate = statutoryDueDate ?? null;
    return { ok: true };
  }

  async function callTool(name, args = {}) {
    switch (name) {
      case "get_desk_state":
        return getDeskState(args);
      case "set_jurisdiction_and_right":
        return setJurisdictionAndRight(args);
      case "draft_dsar_letter":
        return draftDsarLetter(args);
      case "lock_escalation_receipt":
        return lockEscalationReceipt(args);
      default:
        return { ok: false, reason: `Unknown tool: ${name}` };
    }
  }

  return {
    getDeskState,
    ...sweepController,
    buildEscalationDossier: args => buildEscalationDossier(args, nowIso),
    setJurisdictionAndRight,
    draftDsarLetter,
    preflightLockEscalationReceipt,
    lockEscalationReceipt,
    importCompanyReceipt,
    getVaultEntries,
    recordTicketStatusSnapshot,
    verifyVaultEntry,
    getReceiptForVerification,
    exportNonPiiVaultBundle,
    importVaultJson,
    verifyAllVaultReceipts,
    setReceiptStatutoryDueDate,
    writeWindowController,
    callTool
  };
}

export const deskInstance = createRightsMeshDesk();

export function registerDeskLocalActions(registry, instance = deskInstance) {
  for (const tool of DESK_TOOLS) {
    registry.register({
      name: tool.name,
      effect: tool.effect,
      description: tool.description,
      inputSchema: tool.inputSchema,
      execute: args => instance.callTool(tool.name, args || {})
    });
  }
}

import { VALID_JURISDICTIONS, VALID_RIGHTS } from "./kit/privacy-guard.mjs";
import { canonicalReceiptPayload, toAgentReceipt, verifyReceiptHash } from "./kit/receipt.mjs";
import { assertZeroPii, fail, boundedText, parseTicketStatusSnapshot, receiptPiiView, ticketToken, validOptionalDate, validTimestamp } from "./desk-evidence.mjs";

export const MAX_VAULT_JSON = 2_000_000;
const SCHEMA = "rightsmesh-evidence-vault/v1";
const PRIVATE_SCHEMA = "rightsmesh-evidence-vault/v2";
const BUNDLE_KEYS = ["schema", "exportedAt", "personalDataIncluded", "entries"];
const ENTRY_KEYS = ["ticketId", "dueDate", "sha256Receipt", "sourceLabel", "companyTargetDate", "statutoryDueDate", "lockedAt", "record", "statusSnapshot", "jurisdiction", "right", "companyId", "companyOrigin"];
const RECORD_KEYS = ["ticketId", "dueDate", "jurisdiction", "right", "originId", "policyVersion", "receivedAt"];
const onlyKeys = (object, keys) => object !== null && typeof object === "object" && !Array.isArray(object) && Object.keys(object).every(key => keys.includes(key));
const validCase = (jurisdiction, right) => VALID_JURISDICTIONS.includes(jurisdiction) && VALID_RIGHTS.includes(right);
const machineLabel = text => typeof text === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(text);

export function parseVaultJson(text) {
  if (typeof text !== "string" || text.length > MAX_VAULT_JSON) return fail("Choose a Vault JSON bundle under 2 MB.");
  let bundle;
  try { bundle = JSON.parse(text); }
  catch { return fail("Vault JSON could not be parsed."); }
  const validHeader = bundle?.schema === PRIVATE_SCHEMA
    ? onlyKeys(bundle, ["schema","exportedAt","entries"])
    : onlyKeys(bundle, BUNDLE_KEYS) && bundle.schema === SCHEMA && bundle.personalDataIncluded === false;
  if (!validHeader ||
      !validTimestamp(bundle.exportedAt) || !Array.isArray(bundle.entries)) return fail("Expected a RightsMesh Evidence Vault file.");

  const entries = [];
  for (const input of bundle.entries) {
    if (!onlyKeys(input, ENTRY_KEYS)) return fail("Vault entry has unknown or sensitive fields.");
    const parsed = toAgentReceipt(input);
    const { record = null, statusSnapshot = null, jurisdiction, right, companyId, companyOrigin, sourceLabel, lockedAt,
      companyTargetDate = parsed.data?.dueDate, statutoryDueDate = null } = input;
    if (!parsed.ok || !ticketToken(input.ticketId) || !boundedText(sourceLabel, 120) || !sourceLabel.trim() ||
        !validTimestamp(lockedAt) || !validOptionalDate(companyTargetDate) || !validOptionalDate(statutoryDueDate) ||
        ((jurisdiction !== undefined || right !== undefined) && !validCase(jurisdiction, right)) ||
        (companyId !== undefined && !["northstar", "velogrid"].includes(companyId)) ||
        (companyOrigin !== undefined && (companyId !== "northstar" || companyOrigin !== "https://northstar-cloud-lake.vercel.app"))) return fail("Invalid Vault receipt metadata.");
    let canonicalRecord = null;
    if (record !== null) {
      if (!onlyKeys(record, RECORD_KEYS) || !ticketToken(record.ticketId) || !validCase(record.jurisdiction, record.right) ||
          !validTimestamp(record.receivedAt) || !machineLabel(record.originId) || !machineLabel(record.policyVersion)) return fail("Invalid canonical receipt record.");
      try { canonicalRecord = JSON.parse(canonicalReceiptPayload(record)); }
      catch { return fail("Invalid canonical receipt record."); }
    }
    let normalizedSnapshot = null;
    if (statusSnapshot !== null) {
      // Bound shape and value types before handing untrusted JSON to the recursive PII guard.
      if (typeof statusSnapshot !== "object" || Array.isArray(statusSnapshot) ||
          Object.values(statusSnapshot).some(value => value !== null && typeof value === "object")) return fail("Invalid status snapshot in Vault bundle.");
      const snapshot = parseTicketStatusSnapshot(statusSnapshot);
      if (!snapshot.ok || snapshot.snapshot.ticketId !== input.ticketId) return fail("Invalid or non-zero-PII status snapshot in Vault bundle.");
      normalizedSnapshot = snapshot.snapshot;
    }
    const entry = {
      ...parsed.data, sourceLabel, companyTargetDate, statutoryDueDate, lockedAt,
      record: canonicalRecord, verifiableLocally: canonicalRecord !== null,
      ...(normalizedSnapshot && { statusSnapshot: normalizedSnapshot }),
      ...(jurisdiction && { jurisdiction, right }), ...(companyId && { companyId }), ...(companyOrigin && { companyOrigin })
    };
    const pii = assertZeroPii(receiptPiiView(entry));
    if (!pii.ok) return pii;
    entries.push(entry);
  }
  return { ok: true, entries };
}

export function exportVaultBundle(entries, exportedAt, includeEvidence = false) {
  return {
    exportedAt, ...(includeEvidence ? {schema:PRIVATE_SCHEMA} : {schema:SCHEMA, personalDataIncluded:false}),
    entries: structuredClone(entries.map(entry => Object.fromEntries(ENTRY_KEYS
      .filter(key => Object.hasOwn(entry, key)).map(key => [key, entry[key]]))))
  };
}

export async function auditVault(entries) {
  if (entries.some(entry => entry.record) && !globalThis.crypto?.subtle) throw new Error("SHA-256 is unavailable in this browser context.");
  const results = await Promise.all(entries.map(async ({ ticketId, sha256Receipt, dueDate, record }) => {
    const verified = !record ? null : record.ticketId === ticketId && (record.dueDate ?? null) === dueDate && await verifyReceiptHash(record, sha256Receipt);
    return { ticketId, sha256Receipt, verified };
  }));
  return {
    ok: true, total: results.length,
    verifiedCount: results.filter(item => item.verified === true).length,
    tamperedCount: results.filter(item => item.verified === false).length,
    unverifiableCount: results.filter(item => item.verified === null).length,
    results
  };
}

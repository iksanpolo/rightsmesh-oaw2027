const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/;
const RECEIPT_RECORD_KEYS = Object.freeze([
  "dueDate",
  "jurisdiction",
  "originId",
  "policyVersion",
  "receivedAt",
  "right",
  "ticketId"
]);

export function isValidIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function canonicalReceiptPayload(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Receipt input must be a plain object.");
  }
  const keys = Object.keys(input);
  for (const key of keys) {
    if (!RECEIPT_RECORD_KEYS.includes(key)) {
      throw new Error(`Unexpected field in canonical receipt record: ${key}`);
    }
  }
  for (const required of ["ticketId", "originId", "jurisdiction", "right", "receivedAt", "policyVersion"]) {
    if (typeof input[required] !== "string" || input[required].trim().length === 0) {
      throw new Error(`Missing or invalid receipt field: ${required}`);
    }
  }
  const dueDate = input.dueDate ?? null;
  if (dueDate !== null && !isValidIsoDate(dueDate)) {
    throw new Error("Receipt dueDate must be an ISO calendar date (YYYY-MM-DD) or null.");
  }

  const ordered = {
    dueDate,
    jurisdiction: input.jurisdiction,
    originId: input.originId,
    policyVersion: input.policyVersion,
    receivedAt: input.receivedAt,
    right: input.right,
    ticketId: input.ticketId
  };
  return JSON.stringify(ordered);
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export async function createReceiptRecord(input) {
  const canonical = canonicalReceiptPayload(input);
  const sha256Receipt = await sha256Hex(canonical);
  const record = JSON.parse(canonical);
  return {
    record,
    canonical,
    agentReceipt: Object.freeze({
      ticketId: record.ticketId,
      dueDate: record.dueDate,
      sha256Receipt
    })
  };
}

export async function verifyReceiptHash(record, expectedHash) {
  if (typeof expectedHash !== "string" || !SHA256_HEX_RE.test(expectedHash)) {
    return false;
  }
  try {
    const canonical = canonicalReceiptPayload(record);
    const actual = await sha256Hex(canonical);
    return actual === expectedHash;
  } catch {
    return false;
  }
}

export function toAgentReceipt(envelope) {
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
    return { ok: false, reason: "Receipt payload must be an object." };
  }
  const { ticketId, dueDate = null, sha256Receipt } = envelope;
  if (typeof ticketId !== "string" || ticketId.trim().length < 3 || ticketId.length > 64) {
    return { ok: false, reason: "Receipt ticketId must be a string between 3 and 64 characters." };
  }
  if (dueDate !== null && !isValidIsoDate(dueDate)) {
    return { ok: false, reason: "Receipt dueDate must be an ISO date (YYYY-MM-DD) or null." };
  }
  if (typeof sha256Receipt !== "string" || !SHA256_HEX_RE.test(sha256Receipt)) {
    return { ok: false, reason: "Receipt sha256Receipt must be a 64-character lowercase hex SHA-256 digest." };
  }
  return {
    ok: true,
    data: {
      ticketId,
      dueDate,
      sha256Receipt
    }
  };
}

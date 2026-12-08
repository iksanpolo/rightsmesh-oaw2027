import { assertNoPii, VALID_JURISDICTIONS, VALID_RIGHTS } from "./privacy-guard.mjs";
import { toAgentReceipt } from "./receipt.mjs";

export const DEFAULT_NONCE_TTL_MS = 5 * 60 * 1000;

export function generateNonce() {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function isExactHttpsOrigin(origin) {
  if (typeof origin !== "string" || origin.includes("*")) return false;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && parsed.origin === origin;
  } catch {
    return false;
  }
}

export function createDeskWriteWindowController({
  allowlistedOrigins,
  now = () => Date.now(),
  nonceTtlMs = DEFAULT_NONCE_TTL_MS
}) {
  const allowed = new Set((allowlistedOrigins || []).filter(isExactHttpsOrigin));
  const pending = new Map();

  function pruneExpired() {
    const current = now();
    for (const [nonce, entry] of pending.entries()) {
      if (current >= entry.expiresAt) {
        pending.delete(nonce);
      }
    }
  }

  function beginRequest({ companyOrigin, jurisdiction, right, windowRef = null }) {
    pruneExpired();
    if (!allowed.has(companyOrigin)) {
      return { ok: false, reason: "Company origin is not in the exact HTTPS allowlist." };
    }
    if (!VALID_JURISDICTIONS.includes(jurisdiction) || !VALID_RIGHTS.includes(right)) {
      return { ok: false, reason: "Unsupported jurisdiction or privacy right." };
    }
    const piiCheck = assertNoPii({ companyOrigin, jurisdiction, right }, "writeWindowContext");
    if (!piiCheck.ok) return piiCheck;

    const nonce = generateNonce();
    const createdAt = now();
    const entry = {
      nonce,
      companyOrigin,
      jurisdiction,
      right,
      windowRef,
      createdAt,
      expiresAt: createdAt + nonceTtlMs
    };
    pending.set(nonce, entry);
    return {
      ok: true,
      data: {
        nonce,
        companyOrigin,
        jurisdiction,
        right,
        expiresAt: entry.expiresAt
      }
    };
  }

  function attachWindowRef(nonce, windowRef) {
    const entry = pending.get(nonce);
    if (!entry) return false;
    entry.windowRef = windowRef;
    return true;
  }

  function handleMessage(event) {
    pruneExpired();
    if (!event || typeof event !== "object") return { ignored: true };
    const data = event.data;
    if (!data || typeof data !== "object" || data.type !== "rm.receipt") {
      return { ignored: true };
    }
    const nonce = data.nonce;
    if (typeof nonce !== "string" || !pending.has(nonce)) {
      return { ignored: true };
    }
    const entry = pending.get(nonce);
    if (event.origin !== entry.companyOrigin) {
      return { ignored: true };
    }
    if (entry.windowRef === null || event.source !== entry.windowRef) {
      return { ignored: true };
    }
    if (now() >= entry.expiresAt) {
      pending.delete(nonce);
      return { ignored: true };
    }

    const piiCheck = assertNoPii(
      { ticketId: data.ticketId, dueDate: data.dueDate, sha256Receipt: data.sha256Receipt },
      "receipt"
    );
    if (!piiCheck.ok) {
      return { ignored: true };
    }

    const parsed = toAgentReceipt(data);
    if (!parsed.ok) {
      return { ignored: true };
    }

    pending.delete(nonce);
    return {
      ignored: false,
      ok: true,
      data: parsed.data
    };
  }

  function resolveClosedOrTimedOut(nonce) {
    pending.delete(nonce);
    return {
      ok: false,
      outcome: "unknown_outcome",
      reason: "The company write window closed or timed out before an accepted receipt arrived. Check for an existing ticket before resubmitting to avoid duplicates."
    };
  }

  function pendingCount() {
    pruneExpired();
    return pending.size;
  }

  return {
    beginRequest,
    attachWindowRef,
    handleMessage,
    resolveClosedOrTimedOut,
    pendingCount
  };
}

export function createCompanyWriteWindowResponder({
  configuredDeskOrigin,
  submitHandler,
  now = () => Date.now(),
  nonceTtlMs = DEFAULT_NONCE_TTL_MS
}) {
  if (!isExactHttpsOrigin(configuredDeskOrigin)) {
    throw new Error("configuredDeskOrigin must be an exact HTTPS origin.");
  }

  let activeContext = null;
  const usedNonces = new Set();

  function acceptContext(event, expectedOpener) {
    if (!event || event.origin !== configuredDeskOrigin) {
      return { ok: false, reason: "Rejected message from untrusted origin." };
    }
    if (!expectedOpener || event.source !== expectedOpener) {
      return { ok: false, reason: "Rejected message from unexpected window source." };
    }
    const data = event.data;
    if (!data || typeof data !== "object" || data.type !== "rm.context") {
      return { ok: false, reason: "Unsupported context message type." };
    }
    if (typeof data.nonce !== "string" || data.nonce.length < 16 || data.nonce.length > 128) {
      return { ok: false, reason: "Missing or invalid single-use nonce." };
    }
    if (usedNonces.has(data.nonce)) {
      return { ok: false, reason: "Rejected replayed single-use nonce." };
    }
    if (activeContext !== null && now() < activeContext.expiresAt) {
      return { ok: false, reason: "An active write-window context is already pending. Complete or expire it before opening another." };
    }
    if (!VALID_JURISDICTIONS.includes(data.jurisdiction) || !VALID_RIGHTS.includes(data.right)) {
      return { ok: false, reason: "Unsupported jurisdiction or privacy right." };
    }
    const piiCheck = assertNoPii(data, "writeWindowContext");
    if (!piiCheck.ok) return piiCheck;

    const createdAt = now();
    activeContext = {
      nonce: data.nonce,
      jurisdiction: data.jurisdiction,
      right: data.right,
      opener: expectedOpener,
      createdAt,
      expiresAt: createdAt + nonceTtlMs
    };
    return { ok: true, data: { jurisdiction: data.jurisdiction, right: data.right, expiresAt: activeContext.expiresAt } };
  }

  async function confirmAndSend({ localPiiProvided, confirmed }) {
    if (!activeContext) {
      return { ok: false, reason: "No verified Desk write-window context is active." };
    }
    if (now() >= activeContext.expiresAt) {
      usedNonces.add(activeContext.nonce);
      activeContext = null;
      return { ok: false, reason: "Write-window context expired. Re-open the window from Desk." };
    }
    if (usedNonces.has(activeContext.nonce)) {
      activeContext = null;
      return { ok: false, reason: "Write-window nonce was already consumed." };
    }
    if (confirmed !== true) {
      return { ok: false, reason: "Explicit visitor confirmation is required before submitting." };
    }
    if (localPiiProvided !== true) {
      return { ok: false, reason: "Personal verification details must be entered directly inside this company window." };
    }

    const ctx = activeContext;
    const result = await submitHandler({
      jurisdiction: ctx.jurisdiction,
      right: ctx.right,
      idempotencyKey: `ww-${ctx.nonce.slice(0, 32)}`
    });
    if (!result.ok) return result;

    const receiptCheck = toAgentReceipt(result.data);
    if (!receiptCheck.ok) return receiptCheck;

    const envelope = {
      type: "rm.receipt",
      nonce: ctx.nonce,
      ticketId: receiptCheck.data.ticketId,
      dueDate: receiptCheck.data.dueDate,
      sha256Receipt: receiptCheck.data.sha256Receipt
    };
    usedNonces.add(ctx.nonce);
    activeContext = null;
    ctx.opener.postMessage(envelope, configuredDeskOrigin);
    return { ok: true, data: receiptCheck.data };
  }

  return {
    acceptContext,
    confirmAndSend,
    hasActiveContext: () => activeContext !== null && now() < activeContext.expiresAt
  };
}

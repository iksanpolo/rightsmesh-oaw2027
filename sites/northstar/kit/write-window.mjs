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
    if (Object.keys(data).some(key => !["type", "nonce", "ticketId", "dueDate", "sha256Receipt"].includes(key))) {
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
    if (Object.keys(data).some(key => !["type", "nonce", "jurisdiction", "right", "expiresAt"].includes(key))) {
      return { ok: false, reason: "Unsupported fields in write-window context." };
    }
    if (typeof data.nonce !== "string" || !/^[a-f0-9]{48}$/.test(data.nonce)) {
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
    const createdAt = now();
    const expiresAt = data.expiresAt ?? createdAt + nonceTtlMs;
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= createdAt || expiresAt > createdAt + nonceTtlMs) {
      return { ok: false, reason: "Write-window context expired or has an invalid expiry." };
    }
    activeContext = {
      nonce: data.nonce,
      jurisdiction: data.jurisdiction,
      right: data.right,
      opener: expectedOpener,
      createdAt,
      expiresAt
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
    // Lock single-use transaction immediately before async submission starts (G3-04).
    usedNonces.add(ctx.nonce);
    activeContext = null;

    const result = await submitHandler({
      jurisdiction: ctx.jurisdiction,
      right: ctx.right,
      idempotencyKey: ctx.nonce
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
    ctx.opener.postMessage(envelope, configuredDeskOrigin);
    return { ok: true, data: receiptCheck.data };
  }

  return {
    acceptContext,
    confirmAndSend,
    hasActiveContext: () => activeContext !== null && now() < activeContext.expiresAt
  };
}

export function wireCompanyRequestForm({ window, document, peer, configuredDeskOrigin }) {
  const form = document.querySelector("#dsar-form");
  const jurisdiction = document.querySelector("#jurisdiction");
  const right = document.querySelector("#right");
  const verifier = document.querySelector("#local-verifier");
  const confirmed = document.querySelector("#confirm-submit");
  const submit = document.querySelector("#submit-btn");
  const banner = document.querySelector("#write-window-banner");
  const context = document.querySelector("#write-window-context");
  const preflightEl = document.querySelector("#preflight-summary");
  const receipt = document.querySelector("#receipt-box");
  const output = document.querySelector("#receipt-output");
  const linked = new URL(window.location.href).searchParams.get("rightsmesh") === "desk";
  const responder = createCompanyWriteWindowResponder({
    configuredDeskOrigin,
    submitHandler: args => peer.submitLocalDsar({ ...args, expectedVersion: peer.getState().version })
  });
  let complete = false;

  function renderPreflightSummary() {
    if (!preflightEl || typeof peer.preflightLocalDsar !== "function") return;
    const check = peer.preflightLocalDsar({
      jurisdiction: jurisdiction.value,
      right: right.value,
      expectedVersion: peer.getState().version
    });
    if (!check.ok) {
      preflightEl.textContent = check.reason;
      return;
    }
    const targetText = check.data.claimedDueDate
      ? `company service target ${check.data.claimedDueDate} (not a statutory deadline)`
      : "no company target date (refer to StatuteClock for statutory deadlines)";
    preflightEl.textContent = `Summary: ${check.data.companyName} · ${check.data.jurisdiction} · ${check.data.right} · ${targetText}. Local demo receipt only.`;
  }

  if (linked) {
    submit.disabled = true;
    banner.hidden = false;
    context.textContent = "Waiting for RightsMesh Desk to verify the request. If this stalls, reopen the company form from Desk.";
    window.addEventListener("message", event => {
      if (complete) return;
      const accepted = responder.acceptContext(event, window.opener);
      if (!accepted.ok) return;
      jurisdiction.value = accepted.data.jurisdiction;
      right.value = accepted.data.right;
      jurisdiction.disabled = true;
      right.disabled = true;
      confirmed.checked = false;
      submit.disabled = false;
      renderPreflightSummary();
      context.textContent = "RightsMesh Desk verified the selection. Enter a demo identifier and confirm to return the receipt.";
    });
    window.opener?.postMessage({ type: "rm.ready" }, configuredDeskOrigin);
  } else {
    submit.disabled = false;
    jurisdiction.addEventListener("change", renderPreflightSummary);
    right.addEventListener("change", renderPreflightSummary);
    renderPreflightSummary();
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled || complete) return;
    submit.disabled = true;
    let result;
    try {
      if (linked) {
        result = await responder.confirmAndSend({
          localPiiProvided: verifier.value.trim().length > 0,
          confirmed: confirmed.checked
        });
      } else if (!verifier.value.trim() || !confirmed.checked) {
        result = { ok: false, reason: "Enter a demo identifier and confirm the request." };
      } else {
        result = await peer.submitLocalDsar({
          jurisdiction: jurisdiction.value, right: right.value, expectedVersion: peer.getState().version
        });
      }
      if (result.ok) {
        form.reset();
        complete = linked;
      }
    } catch {
      result = { ok: false, reason: "Submission outcome is unknown. Check for an existing receipt before retrying." };
      complete = linked;
    } finally {
      submit.disabled = complete || (linked && !responder.hasActiveContext());
    }
    receipt.hidden = false;
    output.textContent = JSON.stringify(result, null, 2);
  });

  return responder;
}

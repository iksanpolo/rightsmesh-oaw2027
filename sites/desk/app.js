import {logEvent} from "./services.js";
import { setupPersonal } from "./personal-ui.js";
import { buildLocalMailtoDraft, deskInstance, verifyReceiptJsonPayload } from "./desk-core.mjs";
import { createVaultUi, downloadText } from "./desk-vault-ui.js";
import { createSweepUi } from "./desk-sweep-ui.js";

const jurisdictionEl = document.querySelector("#desk-jurisdiction");
const rightEl = document.querySelector("#desk-right");
const industryEl = document.querySelector("#desk-industry");
const legalNoteEl = document.querySelector("#legal-basis-note");
const companyEmailEl = document.querySelector("#local-company-email");
const localNameEl = document.querySelector("#local-name");
const localEmailEl = document.querySelector("#local-email");
const localRefEl = document.querySelector("#local-account-ref");
const generateBtn = document.querySelector("#btn-generate-draft");
const emailLink = document.querySelector("#btn-open-email");
const draftPreviewEl = document.querySelector("#draft-preview");
const lockBtn = document.querySelector("#btn-lock-receipt");
const exportBtn = document.querySelector("#btn-export-vault");

const feedbackEl = document.querySelector("#vault-feedback");
const unknownBannerEl = document.querySelector("#unknown-outcome-banner");
const lockDialog = document.querySelector("#lock-confirm-dialog");
const lockSummaryEl = document.querySelector("#lock-dialog-summary");
const confirmLockBtn = document.querySelector("#btn-confirm-lock");
const cancelLockBtn = document.querySelector("#btn-cancel-lock");
const companySelect = document.querySelector("#desk-company");
const openCompanyBtn = document.querySelector("#btn-open-company");
const companyStatus = document.querySelector("#company-status");
const loadLatestReceiptBtn = document.querySelector("#btn-load-latest-receipt");
const tamperDemoBtn = document.querySelector("#btn-tamper-demo");
const verifyRecordJsonEl = document.querySelector("#verify-record-json");
const verifyExpectedHashEl = document.querySelector("#verify-expected-hash");
const verifyReceiptBtn = document.querySelector("#btn-verify-receipt");
const verifyResultEl = document.querySelector("#verify-result");

let latestDraft = null;
let companyRequest = null;
let pendingLock = null;

const companyPages = new Map([
  ["northstar", "https://iksanpolo.github.io/rightsmesh-oaw2027/"],
  ["velogrid", "https://velogrid-privacy.vercel.app/"]
]);
const sweepUi = createSweepUi({ openCompanyForm });
const vaultUi = createVaultUi({ showFeedback, onImport: () => sweepUi.render() });

const validateLetter = setupPersonal({generate:handleGenerateDraft,change:handleSelectionChange,refresh:refreshLocalMailto,renderVault});

function finishCompanyRequest() {
  clearInterval(companyRequest.timer);
  companyRequest = null;
  openCompanyBtn.disabled = false;
}

function openCompanyForm({ companyId = companySelect.value, jurisdiction = jurisdictionEl.value, right = rightEl.value, sweepId } = {}) {
  if (companyRequest) return false;
  const companyPage = companyPages.get(companyId);
  if (!companyPage) return false;
  const url = new URL(companyPage);
  url.searchParams.set("rightsmesh", "desk");
  const started = deskInstance.writeWindowController.beginRequest({
    companyOrigin: url.origin, jurisdiction, right
  });
  if (!started.ok) {
    companyStatus.textContent = started.reason;
    return false;
  }
  const { nonce, companyOrigin, expiresAt } = started.data;
  const child = window.open(url.href, "_blank", "popup");
  if (!child) {
    deskInstance.writeWindowController.resolveClosedOrTimedOut(nonce);
    companyStatus.textContent = "Your browser blocked the form window. Allow pop-ups and try again.";
    return false;
  }
  deskInstance.writeWindowController.attachWindowRef(nonce, child);
  unknownBannerEl.hidden = true;
  openCompanyBtn.disabled = true;
  companyStatus.textContent = "Waiting for the company form to open.";
  const timer = setInterval(() => {
    if (Date.now() < expiresAt && !child.closed) return;
    const outcome = deskInstance.writeWindowController.resolveClosedOrTimedOut(nonce);
    finishCompanyRequest();
    companyStatus.textContent = outcome.reason;
    unknownBannerEl.hidden = false;
    if (sweepId) sweepUi.message(`${outcome.reason} Check the company window and the Vault before retrying.`, true);
  }, 250);
  logEvent("Opened a practice company form.");
  companyRequest = {
    child, timer, companyOrigin, companyId, sweepId,
    context: { type: "rm.context", nonce, jurisdiction, right, expiresAt }
  };
  return true;
}

function showFeedback(message, isWarning = false) {
  if (!feedbackEl) return;
  feedbackEl.textContent = message;
  feedbackEl.className = isWarning ? "warn-box" : "ok-box";
  feedbackEl.hidden = false;
}

function refreshLocalMailto() {
  if (!latestDraft) {
    draftPreviewEl.value = "";
    validateLetter("");
    emailLink.setAttribute("aria-disabled", "true");
    return;
  }
  const { filledBody, mailtoHref } = buildLocalMailtoDraft({
    templateSubject: latestDraft.templateSubject,
    templateBody: localRefEl.value.trim() ? latestDraft.templateBody : latestDraft.templateBody.replace("- Account or customer reference: [YOUR ACCOUNT REFERENCE]\n", ""),
    industrySector: industryEl?.value || "general",
    recipientEmail: companyEmailEl.value,
    requesterName: localNameEl.value,
    requesterEmail: localEmailEl.value,
    requesterAccountRef: localRefEl.value
  });
  draftPreviewEl.value = filledBody;
  validateLetter(filledBody, mailtoHref);
}

function renderVault() {
  lockBtn.disabled = !deskInstance.getDeskState().data.activeDraft;
  vaultUi.render();
}

function selectedCase() {
  return {
    jurisdiction: jurisdictionEl.value,
    right: rightEl.value,
    expectedVersion: deskInstance.getDeskState().data.version
  };
}

function handleSelectionChange() {
  const res = deskInstance.setJurisdictionAndRight(selectedCase());
  if (!res.ok) {
    showFeedback(res.reason, true);
    return;
  }
  latestDraft = null;
  pendingLock = null;
  legalNoteEl.textContent = "Generate a local draft for the selected privacy law and request type.";
  refreshLocalMailto();
  renderVault();
  feedbackEl.hidden = true;
}

async function handleGenerateDraft() {
  const res = await deskInstance.draftDsarLetter(selectedCase());
  if (!res.ok) {
    showFeedback(res.reason, true);
    return;
  }
  latestDraft = res.data;
  logEvent("Prepared a letter on this device.");
  legalNoteEl.textContent = `${res.data.legalBasisLabel} (${res.data.legalCitation}) — ${res.data.legalBasisNote}`;
  refreshLocalMailto();
  renderVault();
  showFeedback("Local draft ready. Review it before opening your email app or locking a receipt.");
}

function handleOpenLockDialog() {
  const state = deskInstance.getDeskState().data;
  if (!state.activeDraft) return;
  const args = {
    expectedVersion: state.version,
    confirmedPreviewHash: state.activeDraft.previewHash
  };
  const preflight = deskInstance.preflightLockEscalationReceipt(args);
  if (!preflight.ok) {
    showFeedback(preflight.reason, true);
    return;
  }
  pendingLock = args;
  lockSummaryEl.textContent =
    `Company: Local Desk · Request: ${preflight.data.right} · Area: ${preflight.data.legalBasisLabel} · Ticket: assigned on lock. Locking saves this receipt in the vault. It cannot be undone, and it does not send a new request to the company. Check every detail before you continue.`;
  if (typeof lockDialog.showModal === "function") {
    lockDialog.showModal();
  } else {
    lockDialog.setAttribute("open", "");
  }
}

async function handleConfirmLock() {
  const args = pendingLock;
  if (!args) return;
  pendingLock = null;
  const res = await deskInstance.lockEscalationReceipt(args);
  if (typeof lockDialog.close === "function") {
    lockDialog.close();
  } else {
    lockDialog.removeAttribute("open");
  }
  if (!res.ok) {
    showFeedback(res.reason, true);
    return;
  }
  renderVault();
  sweepUi.render();
  showFeedback(`Locked receipt ${res.data.ticketId} in the Evidence Vault without personal details.`);
}

function handleExportVault() {
  const bundle = deskInstance.exportNonPiiVaultBundle({ includeEvidence: true });
  downloadText(JSON.stringify(bundle, null, 2), "rightsmesh-evidence-vault-non-pii.json", "application/json");
}

generateBtn?.addEventListener("click", handleGenerateDraft);
jurisdictionEl?.addEventListener("change", handleSelectionChange);
rightEl?.addEventListener("change", handleSelectionChange);
industryEl?.addEventListener("change", refreshLocalMailto);
for (const input of [companyEmailEl, localNameEl, localEmailEl, localRefEl]) {
  input?.addEventListener("input", refreshLocalMailto);
}
emailLink?.addEventListener("click", event => {
  refreshLocalMailto();
  if (!latestDraft || !emailLink.hasAttribute("href")) event.preventDefault();
  else logEvent("Asked your email app to open the letter. Delivery is unknown.");
});
lockBtn?.addEventListener("click", handleOpenLockDialog);
confirmLockBtn?.addEventListener("click", handleConfirmLock);
cancelLockBtn?.addEventListener("click", () => {
  pendingLock = null;
  if (typeof lockDialog.close === "function") lockDialog.close();
  else lockDialog.removeAttribute("open");
});
lockDialog?.addEventListener("cancel", () => { pendingLock = null; });
function showVerifyResult(message, isWarning = false) {
  if (!verifyResultEl) return;
  verifyResultEl.textContent = message;
  verifyResultEl.className = isWarning ? "warn-box" : "ok-box";
  verifyResultEl.hidden = false;
}

function handleLoadLatestReceipt() {
  const res = deskInstance.getReceiptForVerification();
  if (!res.ok) {
    showVerifyResult(res.reason, true);
    return;
  }
  if (verifyRecordJsonEl) verifyRecordJsonEl.value = JSON.stringify(res.data.canonicalRecord, null, 2);
  if (verifyExpectedHashEl) verifyExpectedHashEl.value = res.data.sha256Receipt;
  showVerifyResult(`Loaded ${res.data.ticketId}. Click "Verify SHA-256" to confirm integrity, or edit a character to test tamper detection.`);
}

async function handleVerifyReceipt() {
  const res = await verifyReceiptJsonPayload(verifyRecordJsonEl?.value, verifyExpectedHashEl?.value);
  if (!res.ok) {
    showVerifyResult(res.reason, true);
    return;
  }
  if (res.data.valid) {
    showVerifyResult(`VALID — ${res.data.ticketId} matches SHA-256 (${res.data.actualHash.slice(0, 16)}…).`, false);
  } else {
    showVerifyResult(`TAMPERED / MISMATCH — Computed ${res.data.actualHash.slice(0, 16)}… does not match expected ${res.data.expectedHash.slice(0, 16)}….`, true);
  }
}

async function handleTamperDemo() {
  if (!verifyRecordJsonEl?.value.trim()) {
    handleLoadLatestReceipt();
    if (!verifyRecordJsonEl?.value.trim()) return;
  }
  const current = verifyRecordJsonEl.value;
  if (current.includes('"RM-ESC-')) {
    verifyRecordJsonEl.value = current.replace('"RM-ESC-', '"RM-MOD-');
  } else if (current.length > 2) {
    verifyRecordJsonEl.value = current.replace(/"right":\s*"([^"]+)"/, '"right": "tampered"');
  }
  await handleVerifyReceipt();
}

exportBtn?.addEventListener("click", handleExportVault);
openCompanyBtn?.addEventListener("click", () => openCompanyForm());
loadLatestReceiptBtn?.addEventListener("click", handleLoadLatestReceipt);
verifyReceiptBtn?.addEventListener("click", handleVerifyReceipt);
tamperDemoBtn?.addEventListener("click", handleTamperDemo);

window.addEventListener("message", event => {
  const request = companyRequest;
  if (!request || event.origin !== request.companyOrigin || event.source !== request.child) return;
  if (event.data?.type === "rm.ready" && !request.contextSent && Date.now() < request.context.expiresAt) {
    request.contextSent = true;
    request.child.postMessage(request.context, request.companyOrigin);
    logEvent("Shared the selected region, request type and a temporary verification code with "+request.companyOrigin+".");
    companyStatus.textContent = "Review and confirm the demo request in the company window.";
    return;
  }
  const result = deskInstance.writeWindowController.handleMessage(event);
  if (!result.ignored && result.ok) {
    finishCompanyRequest();
    const imported = deskInstance.importCompanyReceipt(result.data, {
      sourceLabel: request.companyId === "northstar" ? "Northstar Cloud (Company Write Window)" : "VeloGrid AdTech (Company Write Window)",
      caseContext: { jurisdiction: request.context.jurisdiction, right: request.context.right, companyId: request.companyId }
    });
    if (imported.ok) {
      if (unknownBannerEl) unknownBannerEl.hidden = true;
      renderVault();
      if (request.sweepId) {
        const update = deskInstance.updateSweepCompanyStatus({
          sweepId: request.sweepId, companyId: request.companyId, status: "submitted", ticketId: imported.data.ticketId
        });
        sweepUi.message(update.ok ? "Company receipt saved. Link the receipt in the queue to mark its evidence as locked." : `Receipt saved, but sweep queue not updated: ${update.reason}`, !update.ok);
      }
      sweepUi.render();
      logEvent("Saved a practice company receipt in this tab.");
      companyStatus.textContent = `Saved company receipt ${imported.data.ticketId} to the Evidence Vault.`;
    } else {
      companyStatus.textContent = imported.reason;
      if (request.sweepId) sweepUi.message(imported.reason, true);
    }
  }
});

renderVault();

import { buildLocalMailtoDraft, deskInstance } from "./desk-core.mjs";

const jurisdictionEl = document.querySelector("#desk-jurisdiction");
const rightEl = document.querySelector("#desk-right");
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
const vaultCountEl = document.querySelector("#vault-count");
const vaultListEl = document.querySelector("#vault-list");
const feedbackEl = document.querySelector("#vault-feedback");
const unknownBannerEl = document.querySelector("#unknown-outcome-banner");
const lockDialog = document.querySelector("#lock-confirm-dialog");
const lockSummaryEl = document.querySelector("#lock-dialog-summary");
const confirmLockBtn = document.querySelector("#btn-confirm-lock");
const cancelLockBtn = document.querySelector("#btn-cancel-lock");

let latestDraft = null;

function showFeedback(message, isWarning = false) {
  if (!feedbackEl) return;
  feedbackEl.textContent = message;
  feedbackEl.className = isWarning ? "warn-box" : "ok-box";
  feedbackEl.hidden = false;
}

function refreshLocalMailto() {
  if (!latestDraft) {
    emailLink.href = "#";
    emailLink.setAttribute("aria-disabled", "true");
    return;
  }
  const { filledBody, mailtoHref } = buildLocalMailtoDraft({
    templateSubject: latestDraft.templateSubject,
    templateBody: latestDraft.templateBody,
    recipientEmail: companyEmailEl.value,
    requesterName: localNameEl.value,
    requesterEmail: localEmailEl.value,
    requesterAccountRef: localRefEl.value
  });
  draftPreviewEl.value = filledBody;
  emailLink.href = mailtoHref;
  emailLink.removeAttribute("aria-disabled");
}

function renderVault() {
  const state = deskInstance.getDeskState().data;
  vaultCountEl.textContent = String(state.vaultCount);
  lockBtn.disabled = !state.activeDraft;

  if (state.vaultReceipts.length === 0) {
    vaultListEl.innerHTML = '<li class="help-note">No receipts saved yet. Generate a local draft and lock it, or import a company receipt.</li>';
    return;
  }

  vaultListEl.textContent = "";
  for (const item of state.vaultReceipts) {
    const li = document.createElement("li");
    li.className = "vault-card";

    const targetLabel = item.dueDate
      ? `Company target date: ${item.dueDate}`
      : "No company target date was given for this request.";
    const statutoryLabel = item.statutoryDueDate
      ? `Statutory deadline (StatuteClock): ${item.statutoryDueDate}`
      : "Statutory deadline: shown separately by StatuteClock.";

    const title = document.createElement("strong");
    title.textContent = `${item.ticketId} — ${item.sourceLabel}`;
    li.appendChild(title);

    const targetP = document.createElement("div");
    targetP.textContent = targetLabel;
    li.appendChild(targetP);

    const statP = document.createElement("div");
    statP.textContent = statutoryLabel;
    li.appendChild(statP);

    const codeDiv = document.createElement("div");
    codeDiv.textContent = "Verification code: ";
    const codeEl = document.createElement("code");
    codeEl.textContent = item.sha256Receipt;
    codeDiv.appendChild(codeEl);
    li.appendChild(codeDiv);

    vaultListEl.appendChild(li);
  }
}

async function handleGenerateDraft() {
  const state = deskInstance.getDeskState().data;
  const res = await deskInstance.draftDsarLetter({
    jurisdiction: jurisdictionEl.value,
    right: rightEl.value,
    expectedVersion: state.version
  });
  if (!res.ok) {
    showFeedback(res.reason, true);
    return;
  }
  latestDraft = res.data;
  legalNoteEl.textContent = `${res.data.legalBasisLabel} (${res.data.legalCitation}) — ${res.data.legalBasisNote}`;
  refreshLocalMailto();
  renderVault();
  showFeedback("Local draft ready. Review it before opening your email app or locking a receipt.");
}

function handleOpenLockDialog() {
  const state = deskInstance.getDeskState().data;
  if (!state.activeDraft) return;
  const preflight = deskInstance.preflightLockEscalationReceipt({
    expectedVersion: state.version,
    confirmedPreviewHash: state.activeDraft.previewHash
  });
  if (!preflight.ok) {
    showFeedback(preflight.reason, true);
    return;
  }
  lockSummaryEl.textContent =
    `Company: Local Desk · Request: ${preflight.data.right} · Area: ${preflight.data.legalBasisLabel} · Ticket: assigned on lock. Locking saves this receipt in the vault. It cannot be undone, and it does not send a new request to the company. Check every detail before you continue.`;
  if (typeof lockDialog.showModal === "function") {
    lockDialog.showModal();
  } else {
    lockDialog.setAttribute("open", "");
  }
}

async function handleConfirmLock() {
  const state = deskInstance.getDeskState().data;
  if (!state.activeDraft) return;
  const res = await deskInstance.lockEscalationReceipt({
    expectedVersion: state.version,
    confirmedPreviewHash: state.activeDraft.previewHash
  });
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
  showFeedback(`Locked receipt ${res.data.ticketId} in the Evidence Vault without personal details.`);
}

function handleExportVault() {
  const bundle = deskInstance.exportNonPiiVaultBundle();
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "rightsmesh-evidence-vault-non-pii.json";
  link.click();
  URL.revokeObjectURL(url);
}

generateBtn?.addEventListener("click", handleGenerateDraft);
for (const input of [companyEmailEl, localNameEl, localEmailEl, localRefEl]) {
  input?.addEventListener("input", refreshLocalMailto);
}
emailLink?.addEventListener("click", event => {
  if (!latestDraft) event.preventDefault();
});
lockBtn?.addEventListener("click", handleOpenLockDialog);
confirmLockBtn?.addEventListener("click", handleConfirmLock);
cancelLockBtn?.addEventListener("click", () => {
  if (typeof lockDialog.close === "function") lockDialog.close();
  else lockDialog.removeAttribute("open");
});
exportBtn?.addEventListener("click", handleExportVault);

window.addEventListener("message", event => {
  const result = deskInstance.writeWindowController.handleMessage(event);
  if (!result.ignored && result.ok) {
    const imported = deskInstance.importCompanyReceipt(result.data, {
      sourceLabel: "Verified Company Write Window"
    });
    if (imported.ok) {
      if (unknownBannerEl) unknownBannerEl.hidden = true;
      renderVault();
      showFeedback(`Saved company receipt ${imported.data.ticketId} to the Evidence Vault.`);
    }
  }
});

renderVault();

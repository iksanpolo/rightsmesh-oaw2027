import { deskInstance, evaluateReceiptCompliance, TICKET_STATUSES } from "./desk-core.mjs";
import { MAX_PORTABLE_BYTES, encryptVault, readVault, receiptCounts } from "./portable.mjs";

export const byId = id => document.getElementById(id);
export function element(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}
export function action(text, handler) {
  const button = element("button", text, "secondary");
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
}
export function downloadText(text, filename, mimeType) {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function localCalendarDate(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-");
}
const statusLabel = status => status.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
const entryKey = item => JSON.stringify([item.ticketId, item.sha256Receipt]);
const COMPANY_STATUS_URLS = Object.freeze({
  northstar: "https://northstar-cloud-lake.vercel.app",
  velogrid: "https://velogrid-privacy.vercel.app"
});

export function resolveCompanyStatusTarget(item) {
  const id = item.companyId ?? (/^NS-/i.test(item.ticketId) || /northstar/i.test(item.sourceLabel ?? "") ? "northstar"
    : /^VG-/i.test(item.ticketId) || /velogrid/i.test(item.sourceLabel ?? "") ? "velogrid" : null);
  const base = id ? COMPANY_STATUS_URLS[id] : null;
  if (!base) return null;
  // Pre-migration Northstar receipts belonged to the retired GitHub Pages origin,
  // which now redirects to Vercel rather than serving that origin's browser ledger.
  if (id === "northstar" && item.companyOrigin !== base) {
    return {
      legacyUnavailable: true,
      message: "Live status lookup on the retired GitHub Pages Northstar origin is unavailable on the new Vercel site. Your historical receipt and local SHA-256 verification remain intact in this Vault."
    };
  }
  const url = new URL(base);
  url.hash = "ticket-status-heading";
  return { liveUrl: url.toString(), expectedOrigin: url.origin };
}

export function createVaultUi({ showFeedback, onImport }) {
  const list = byId("vault-list");
  const statusEditor = byId("ticket-status-editor");
  const statusSelect = byId("ticket-status");
  const statusFeedback = byId("ticket-status-feedback");
  const statusReason = byId("status-reason");
  const statusTarget = byId("status-target");
  const dossierEditor = byId("dossier-editor");
  const dossierOutput = byId("dossier-output");
  const dossierFeedback = byId("dossier-feedback");
  const auditSummary = byId("vault-audit-summary");
  const auditButton = byId("btn-audit-vault");
  const dossierJurisdiction = byId("dossier-jurisdiction");
  const dossierRight = byId("dossier-right");
  const deadlineInput = byId("dossier-deadline");
  let selectedStatusKey = null;
  let selectedDossierKey = null;
  let currentDossier = null;
  let audited = new Map();
  let auditInFlight = false;
  let activeStatusCheck = null;

  const getEntry = key => deskInstance.getVaultEntries().find(item => entryKey(item) === key);
  const setMessage = (node, text, warning = false) => {
    node.textContent = text;
    node.className = text ? (warning ? "warn-box" : "ok-box") : "";
  };
  const hideDossier = () => {
    currentDossier = null;
    dossierOutput.hidden = true;
    byId("dossier-report").textContent = "";
    byId("btn-email-dossier").removeAttribute("href");
  };

  function openStatus(item) {
    selectedStatusKey = entryKey(item);
    const snapshot = item.statusSnapshot;
    statusSelect.value = snapshot?.status ?? "received";
    statusTarget.value = snapshot?.companyTargetDate ?? item.companyTargetDate ?? "";
    statusReason.value = snapshot?.extensionReason ?? "";
    statusReason.disabled = statusSelect.value !== "extension_claimed";
    setMessage(statusFeedback, "");
    statusEditor.hidden = false;
    const title = byId("ticket-status-title");
    title.textContent = `Update / Check Status — ${item.ticketId}`;
    title.focus();
  }

  function openDossier(item) {
    selectedDossierKey = entryKey(item);
    const jurisdiction = item.record?.jurisdiction ?? item.jurisdiction;
    const right = item.record?.right ?? item.right;
    byId("dossier-context").hidden = Boolean(jurisdiction && right);
    dossierJurisdiction.value = jurisdiction ?? "";
    dossierRight.value = right ?? "";
    dossierJurisdiction.required = !jurisdiction;
    dossierRight.required = !right;
    deadlineInput.value = item.statutoryDueDate ?? "";
    setMessage(dossierFeedback, "");
    hideDossier();
    dossierEditor.hidden = false;
    const title = byId("dossier-title");
    title.textContent = `Regulator Escalation — ${item.ticketId}`;
    title.focus();
  }

  function render() {
    const entries = deskInstance.getVaultEntries();
    byId("vault-count").textContent = String(entries.length);
    auditButton.disabled = auditInFlight || !entries.length;
    if (audited.size && entries.some(entry => !audited.has(entryKey(entry)))) auditSummary.textContent = "The Vault changed; run Verify All Receipts for an updated summary.";
    list.replaceChildren();
    if (!entries.length) {
      list.append(element("li", "No receipts saved yet. Generate a local draft and lock it, or import a company receipt.", "help-note"));
      return;
    }
    for (const item of entries) {
      const li = element("li", "", "vault-card");
      const snapshot = item.statusSnapshot;
      const compliance = evaluateReceiptCompliance({ receipt: item, todayDate: localCalendarDate() });
      const companyTarget = snapshot?.companyTargetDate ?? item.companyTargetDate ?? item.dueDate;
      const badges = element("div", "", "badge-row");
      badges.append(element("span", `Ticket: ${snapshot ? statusLabel(snapshot.status) : "Not checked"}`, "desk-badge"));
      badges.append(element("span", compliance.badge, `desk-badge${["Extension Claimed", "Overdue"].includes(compliance.badge) ? " desk-badge-warning" : ""}`));
      const key = entryKey(item);
      if (audited.has(key)) {
        const verified = audited.get(key);
        badges.append(element("span", verified === true ? "Verified" : verified === false ? "Tampered" : "Not verifiable locally", `desk-badge${verified === false ? " desk-badge-warning" : ""}`));
      }
      const code = element("div", "Verification code: ");
      code.append(element("code", item.sha256Receipt));
      li.append(element("strong", `${item.ticketId} — ${item.sourceLabel}`), badges,
        element("div", `Company target date: ${companyTarget ?? "Not provided"}`),
        element("div", `Estimated statutory date (StatuteClock): ${item.statutoryDueDate ?? "Not verified"}`), code);
      if (snapshot) li.append(element("div", `Status recorded locally: ${snapshot.updatedAt}`));
      if (snapshot?.extensionClaimed) li.append(element("p", `Extension claimed; verify the reason and deadline separately.${snapshot.extensionReason ? ` Recorded reason: ${snapshot.extensionReason}` : ""}`, "warn-box"));
      if (snapshot?.status === "overdue" || compliance.badge === "Overdue") {
        li.append(element("p", compliance.badge === "Overdue" ? `${compliance.daysOverdue} calendar day(s) past the supplied statutory date. This is not a finding of infringement.` : "The snapshot reports overdue; verify this against the statutory deadline.", "warn-box"));
      }
      const buttons = element("div", "", "btn-row no-print");
      const update = action("Update / Check Status", () => openStatus(item));
      const dossier = action("Build Escalation Dossier", () => openDossier(item));
      update.setAttribute("aria-controls", "ticket-status-editor");
      dossier.setAttribute("aria-controls", "dossier-editor");
      buttons.append(update);
      const statusTarget = resolveCompanyStatusTarget(item);
      if (statusTarget?.legacyUnavailable) {
        li.append(element("p", statusTarget.message, "help-note"));
      }
      if (statusTarget?.liveUrl) {
        const expectedOrigin = statusTarget.expectedOrigin;
        const liveCheck = action("Check Live on Company Site", () => {
          const popup = window.open(statusTarget.liveUrl, "_blank", "noopener=no");
          if (!popup) {
            activeStatusCheck = null;
            showFeedback("Allow pop-ups to open the company status check page.", true);
          } else {
            activeStatusCheck = { popup, expectedOrigin, ticketId: item.ticketId };
            showFeedback(`Opened company status page without placing your ticket ID in the URL. Enter ${item.ticketId} on the company page to return a verified status snapshot.`);
          }
        });
        buttons.append(liveCheck);
      }
      buttons.append(dossier);
      li.append(buttons);
      list.append(li);
    }
  }

  for (const status of TICKET_STATUSES) statusSelect.add(new Option(statusLabel(status), status));
  for (const [target, source] of [[dossierJurisdiction, "desk-jurisdiction"], [dossierRight, "desk-right"]]) {
    target.add(new Option("Choose the receipt's original selection", ""));
    for (const opt of byId(source).options) target.add(new Option(opt.text, opt.value));
  }
  statusSelect.addEventListener("change", () => { statusReason.disabled = statusSelect.value !== "extension_claimed"; });
  byId("ticket-status-form").addEventListener("submit", event => {
    event.preventDefault();
    const item = getEntry(selectedStatusKey);
    if (!item) return setMessage(statusFeedback, "Receipt not found.", true);
    const extensionClaimed = statusSelect.value === "extension_claimed";
    const result = deskInstance.recordTicketStatusSnapshot({
      ticketId: item.ticketId, status: statusSelect.value, updatedAt: new Date().toISOString(),
      extensionClaimed, extensionReason: extensionClaimed ? statusReason.value.trim() || null : null,
      companyTargetDate: statusTarget.value || null
    });
    if (!result.ok) return setMessage(statusFeedback, result.reason, true);
    if (selectedDossierKey === selectedStatusKey && currentDossier) {
      hideDossier();
      setMessage(dossierFeedback, "Status changed. Build the dossier again before sharing it.");
    }
    render();
    const warning = extensionClaimed || statusSelect.value === "overdue";
    setMessage(statusFeedback, warning ? "Snapshot saved. Verify the statutory deadline independently." : "Status snapshot saved locally.", warning);
  });
  byId("dossier-form").addEventListener("input", hideDossier);
  byId("dossier-form").addEventListener("submit", event => {
    event.preventDefault();
    hideDossier();
    const item = getEntry(selectedDossierKey);
    if (!item) return setMessage(dossierFeedback, "Receipt not found.", true);
    const statutoryDueDate = deadlineInput.value || null;
    const result = deskInstance.buildEscalationDossier({
      receipt: { ...item, jurisdiction: item.jurisdiction ?? dossierJurisdiction.value, right: item.right ?? dossierRight.value },
      statutoryDueDate, todayDate: localCalendarDate()
    });
    if (!result.ok) return setMessage(dossierFeedback, result.reason, true);
    const saved = deskInstance.setReceiptStatutoryDueDate({ ticketId: item.ticketId, sha256Receipt: item.sha256Receipt, statutoryDueDate });
    if (!saved.ok) return setMessage(dossierFeedback, saved.reason, true);
    currentDossier = result;
    byId("dossier-report").textContent = result.markdownReport;
    byId("btn-email-dossier").href = result.mailtoUrl;
    setMessage(dossierFeedback, "");
    setMessage(byId("dossier-actions-feedback"), "");
    dossierOutput.hidden = false;
    render();
    byId("dossier-preview-title").focus();
  });
  byId("btn-copy-dossier").addEventListener("click", async () => {
    if (!currentDossier) return;
    try {
      await navigator.clipboard.writeText(currentDossier.markdownReport);
      setMessage(byId("dossier-actions-feedback"), "Dossier copied.");
    } catch {
      setMessage(byId("dossier-actions-feedback"), "Clipboard unavailable. Select and copy the preview or download the Markdown file.", true);
    }
  });
  byId("btn-download-dossier").addEventListener("click", () => {
    if (currentDossier) downloadText(currentDossier.markdownReport, `${currentDossier.dossierId}.md`, "text/markdown;charset=utf-8");
  });
  byId("btn-print-vault").addEventListener("click", () => window.print());
  byId("btn-print-dossier").addEventListener("click", () => {
    if (!currentDossier) return;
    document.body.classList.add("print-dossier-only");
    try { window.print(); }
    finally { document.body.classList.remove("print-dossier-only"); }
  });

  const exportButton = byId("btn-export-vault");
  const passwordField = byId("vault-password");
  const confirmField = byId("vault-confirm");
  const locked = () => document.body.hasAttribute("data-locked");
  const takePassword = () => {
    const password = passwordField.value;
    const repeated = confirmField.value;
    passwordField.value = confirmField.value = "";
    return {password, repeated};
  };
  exportButton.addEventListener("click", async () => {
    if (locked()) return;
    const {password, repeated} = takePassword();
    const bundle = deskInstance.exportNonPiiVaultBundle({includeEvidence:true});
    if (!bundle.entries.length) return showFeedback("Save a receipt before exporting.", true);
    if (password.trim().length < 12 || repeated !== password)
      return showFeedback("Enter the same file passphrase twice. Use at least 12 characters.", true);
    const counts = receiptCounts(bundle.entries);
    if (!confirm(`Encrypt ${counts.receipts} receipt(s), including ${counts.withRecord} original record(s) and ${counts.withStatus} status update(s)? The file may include ticket numbers, companies, dates, request types, regions, notes and verification codes. Keep the passphrase separately. It cannot be recovered.`)) return;
    exportButton.disabled = true;
    try {
      const output = await encryptVault(bundle, password);
      if (locked()) return;
      downloadText(output, "rightsmesh-vault-encrypted.json", "application/json");
      showFeedback("Encrypted file prepared. Keep your passphrase separate from the file.");
    } catch {
      if (!locked()) showFeedback("Could not encrypt this Vault. Check the size and contents. No file was exported.", true);
    } finally {
      exportButton.disabled = false;
    }
  });
  byId("vault-counts").addEventListener("click", () => {
    if (locked()) return;
    const counts = receiptCounts(deskInstance.getVaultEntries());
    if (confirm(`Download plain counts only? Receipts: ${counts.receipts}. With records: ${counts.withRecord}. With status updates: ${counts.withStatus}. This cannot restore your Vault.`))
      downloadText(JSON.stringify(counts), "rightsmesh-counts.json", "application/json");
  });
  const fileInput = byId("vault-import-file");
  const importButton = byId("btn-import-vault");
  importButton.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file || locked()) return;
    const {password} = takePassword();
    if (file.size > MAX_PORTABLE_BYTES || !/\.json$/i.test(file.name)) return showFeedback("Choose a local .json Vault file up to 4 MB.", true);
    importButton.disabled = true;
    try {
      const raw = await readVault(await file.text(), password, () => !locked() &&
        confirm("This file is unencrypted. Anyone with a copy can read the receipts. Import it into this session? The original file will remain unencrypted."));
      if (!raw || locked()) return;
      const result = deskInstance.importVaultJson(raw);
      if (!result.ok) return showFeedback(result.reason, true);
      render();
      onImport();
      showFeedback(`Imported ${result.importedCount}; skipped ${result.skippedDuplicateCount} duplicate(s). Vault total: ${result.totalCount}.`);
    } catch {
      if (!locked()) showFeedback("Could not open the Vault. Check your file passphrase and choose an intact Vault file.", true);
    } finally {
      importButton.disabled = false;
    }
  });
  auditButton.addEventListener("click", async () => {
    if (auditInFlight) return;
    auditInFlight = true;
    auditButton.disabled = true;
    auditSummary.hidden = false;
    auditSummary.textContent = "Checking saved receipts…";
    try {
      const audit = await deskInstance.verifyAllVaultReceipts();
      audited = new Map(audit.results.map(result => [entryKey(result), result.verified]));
      auditSummary.textContent = `${audit.total} checked: ${audit.verifiedCount} verified, ${audit.tamperedCount} tampered, ${audit.unverifiableCount} not verifiable locally.`;
    } catch {
      auditSummary.textContent = "The Vault audit could not complete. Try again in a supported browser.";
    } finally {
      auditInFlight = false;
      render();
    }
  });
  window.addEventListener("message", event => {
    if (!activeStatusCheck || !activeStatusCheck.popup || activeStatusCheck.popup.closed) return;
    if (event.source !== activeStatusCheck.popup) return;
    if (event.origin !== activeStatusCheck.expectedOrigin) return;
    const msg = event.data;
    if (!msg || typeof msg !== "object" || !msg.payload || msg.payload.ticketId !== activeStatusCheck.ticketId) return;
    if (msg.type === "rightsmesh.status_lookup_miss") {
      showFeedback(`Company lookup for ${msg.payload.ticketId} returned not found in that browser ledger; existing Vault status was kept unchanged.`);
      return;
    }
    if (msg.type !== "rightsmesh.status_snapshot") return;
    const { ticketId, status, updatedAt, extensionClaimed, extensionReason, companyTargetDate } = msg.payload;
    if (status === "not_found") {
      showFeedback(`Company lookup for ${ticketId} returned not found in that browser ledger; existing Vault status was kept unchanged.`);
      return;
    }
    const result = deskInstance.recordTicketStatusSnapshot({
      ticketId, status, updatedAt: updatedAt ?? new Date().toISOString(),
      extensionClaimed: Boolean(extensionClaimed), extensionReason: extensionReason ?? null,
      companyTargetDate: companyTargetDate ?? null
    });
    if (result.ok) {
      render();
      showFeedback(`Received verified live status snapshot for ${ticketId}: ${statusLabel(status)}.`);
    } else {
      showFeedback(result.reason, true);
    }
  });
  return { render };
}

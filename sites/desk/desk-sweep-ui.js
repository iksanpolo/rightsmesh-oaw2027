import { deskInstance, highlightRetentionRisks, SWEEP_COMPANIES, validateCustomSweepCompany } from "./desk-core.mjs";
import { INDUSTRY_PRESETS } from "./kit/industry-presets.mjs";
import { action, byId, element } from "./desk-vault-ui.js";

export function createSweepUi({ openCompanyForm }) {
  const queue = byId("sweep-queue");
  const options = byId("sweep-company-options");
  const feedback = byId("sweep-feedback");
  const sweepRight = byId("sweep-right");
  const caseRight = byId("desk-right");
  const caseJurisdiction = byId("desk-jurisdiction");
  const customName = byId("sweep-custom-name");
  const sector = byId("sweep-sector");
  const companyChoices = [];
  const previewed = new Set();
  const displayRight = right => right === "opt_out" ? "Opt out of sale/sharing" : [...caseRight.options].find(opt => opt.value === right)?.text ?? right;

  function message(text, warning = false) {
    feedback.textContent = text;
    feedback.className = text ? (warning ? "warn-box" : "ok-box") : "";
  }

  function addChoice(name, value) {
    const label = element("label", "", "sweep-option");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    label.append(checkbox, document.createTextNode(name));
    options.append(label);
    companyChoices.push({ name, value, checkbox });
  }

  function renderRetention() {
    const right = sweepRight.value || caseRight.value;
    const risks = highlightRetentionRisks({ right });
    const longest = risks.longestRetention;
    byId("retention-risk-summary").textContent = `${displayRight(right)}: ${risks.highlighted.length} relevant categories. Longest stated period: ${longest.days} days (${longest.category}). Different start events make total retention times incomparable.`;
    for (const row of document.querySelectorAll(".retention-table tbody tr")) {
      const cell = row.cells[1];
      const key = `${row.cells[0].textContent.trim()}|${cell.firstChild.textContent.trim()}`;
      const matches = item => `${SWEEP_COMPANIES.find(company => company.companyId === item.companyId)?.companyName}|${item.category}` === key;
      const risk = risks.highlighted.find(matches);
      row.classList.toggle("retention-highlight", Boolean(risk));
      row.querySelector(".retention-flags")?.remove();
      const flags = element("div", "", "retention-flags");
      if (risk) flags.append(element("div", risk.reason, "retention-reason"));
      if (risks.sensitiveCategories.some(matches)) flags.append(element("span", "Privacy-sensitive", "desk-badge"));
      if (matches(longest)) flags.append(element("span", "Longest stated period", "desk-badge"));
      if (flags.childElementCount) cell.append(flags);
    }
  }

  function render(focusCompanyId) {
    const sweep = deskInstance.getActiveSweep();
    if (!sweep) return;
    byId("sweep-progress-panel").hidden = false;
    const law = [...caseJurisdiction.options].find(opt => opt.value === sweep.jurisdiction)?.text;
    byId("sweep-active-case").textContent = `Active sweep: ${law} · ${displayRight(sweep.right)}`;
    const progress = byId("sweep-progress");
    progress.max = sweep.totalCount;
    progress.value = sweep.completedCount;
    byId("sweep-counter").textContent = `${sweep.completedCount} of ${sweep.totalCount} submitted or linked to saved evidence`;
    const entries = deskInstance.getVaultEntries();
    queue.replaceChildren();
    for (const company of sweep.companies) {
      const { companyId, companyName, status, ticketId, draft } = company;
      const item = element("li", "", "vault-card");
      const title = element("strong", companyName);
      title.tabIndex = -1;
      item.append(title, element("span", status[0].toUpperCase() + status.slice(1), "desk-badge"));
      if (ticketId) item.append(element("div", `Linked ticket: ${ticketId}`));
      const update = (next, ticket) => {
        const result = deskInstance.updateSweepCompanyStatus({ sweepId: sweep.sweepId, companyId, status: next, ticketId: ticket });
        if (!result.ok) return message(result.reason, true);
        message("Sweep queue updated locally.");
        render(companyId);
      };
      const buttons = element("div", "", "btn-row");
      buttons.append(action(previewed.has(companyId) ? "Hide Draft" : "Review Draft", () => {
        if (previewed.has(companyId)) previewed.delete(companyId);
        else previewed.add(companyId);
        if (status === "pending") update("drafted");
        else render(companyId);
      }));
      if (["pending", "drafted"].includes(status)) {
        if (SWEEP_COMPANIES.some(item => item.companyId === companyId) && sweep.right !== "opt_out") {
          buttons.append(action("Open Company Form", () => {
            if (openCompanyForm({ companyId, jurisdiction: sweep.jurisdiction, right: sweep.right, sweepId: sweep.sweepId })) {
              message("Company window opened. Review and confirm there; closing before a receipt may leave the outcome unknown.");
            } else message("The company form could not open. Check for an existing company window or allow pop-ups.", true);
          }));
        }
        buttons.append(action("Mark Submitted Manually", () => update("submitted")));
      }
      item.append(buttons);
      if (previewed.has(companyId)) {
        const text = `${draft.subject}\n\n${draft.body}`;
        const preview = element("pre", text, "document-preview");
        preview.tabIndex = 0;
        item.append(preview, action("Copy Draft", async () => {
          try { await navigator.clipboard.writeText(text); message("Draft copied. Nothing sent."); }
          catch { message("Clipboard unavailable. Select and copy the draft text manually.", true); }
        }));
      }
      if (status === "submitted") {
        const linkedElsewhere = new Set(sweep.companies.filter(item => item.companyId !== companyId).map(item => item.ticketId));
        const linkable = entries.filter(entry => !linkedElsewhere.has(entry.ticketId) &&
          (!ticketId || entry.ticketId === ticketId) &&
          (!entry.companyId || entry.companyId === companyId) &&
          (!(entry.record?.jurisdiction ?? entry.jurisdiction) || (entry.record?.jurisdiction ?? entry.jurisdiction) === sweep.jurisdiction) &&
          (!(entry.record?.right ?? entry.right) || (entry.record?.right ?? entry.right) === sweep.right));
        if (linkable.length) {
          const field = element("div", "", "field sweep-link");
          const id = `sweep-ticket-${companyId}`;
          const label = element("label", `Receipt evidence for ${companyName}`);
          label.htmlFor = id;
          const select = document.createElement("select");
          select.id = id;
          if (!ticketId) select.add(new Option("Choose a saved receipt", ""));
          for (const entry of linkable) select.add(new Option(`${entry.ticketId} — ${entry.sourceLabel}`, entry.ticketId));
          field.append(label, select, action("Link Saved Receipt", () => {
            if (!select.value) return message("Choose the matching saved receipt first.", true);
            update("locked", select.value);
          }));
          item.append(field);
        } else item.append(element("p", "No matching saved receipt yet. Import the evidence in the Vault when available.", "help-note"));
      }
      queue.append(item);
      if (focusCompanyId === companyId) title.focus();
    }
  }

  for (const company of SWEEP_COMPANIES) addChoice(company.companyName, company.companyId);
  sector.add(new Option("General / Any Industry", "general"));
  for (const preset of Object.values(INDUSTRY_PRESETS)) sector.add(new Option(preset.label, preset.id));
  byId("sweep-custom-form").addEventListener("submit", event => {
    event.preventDefault();
    const custom = validateCustomSweepCompany({ companyName: customName.value, sector: sector.value });
    if (!custom.ok) return message(custom.reason, true);
    const key = name => name.normalize("NFKC").toLowerCase();
    if (companyChoices.some(choice => key(choice.name) === key(custom.companyName))) return message("That company is already in the checklist.", true);
    if (companyChoices.length >= 20) return message("The checklist supports up to 20 companies.", true);
    addChoice(custom.companyName, { companyName: custom.companyName, sector: custom.sector });
    customName.value = "";
    message("Custom organization added to the checklist. Start a sweep to include it.");
  });
  byId("btn-start-sweep").addEventListener("click", () => {
    const result = deskInstance.createCompanySweep({
      jurisdiction: caseJurisdiction.value, right: sweepRight.value || caseRight.value,
      companies: companyChoices.filter(choice => choice.checkbox.checked).map(choice => choice.value)
    });
    if (!result.ok) return message(result.reason, true);
    previewed.clear();
    message("Sweep started. Review each draft and submit separately.");
    render();
  });
  sweepRight.addEventListener("change", renderRetention);
  caseRight.addEventListener("change", renderRetention);
  renderRetention();
  return { render, message };
}

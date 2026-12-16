import { auditStatutoryExtension, calculateStatutoryDeadline } from "./statute-clock.mjs";
import { clearDeadlineWatch, getDeadlineWatchlist, onWatchlistChange, saveDeadlineWatch } from "./statute-watchlist.mjs";

export const App = { page: { calculateStatutoryDeadline, auditStatutoryExtension, saveDeadlineWatch, clearDeadlineWatch, getDeadlineWatchlist } };

const form = document.querySelector("#deadline-form");
const output = document.querySelector("#result");
const auditForm = document.querySelector("#extension-audit-form");
const auditOutput = document.querySelector("#extension-audit-result");
const saveWatchBtn = document.querySelector("#save-watch-btn");
const clearWatchBtn = document.querySelector("#clear-watch-btn");
const watchlistEl = document.querySelector("#watchlist-items");
const jurisdictionSelect = form.elements.namedItem("jurisdiction");
const jurisdictionFields = form.querySelectorAll("[data-jurisdiction]");
const euHolidaysConfirmed = form.elements.namedItem("euHolidaysConfirmed");
const changedInputsMessage = "Details changed. Select Calculate for a new estimate.";
let lastValidInput = null;
const validationMessages = {
  receivedAt_must_be_valid_iso8601_with_offset: "Enter the receipt date and time with a time zone offset, for example 2026-12-03T09:00:00+07:00.",
  receipt_time_zone_required_for_ccpa_ca: "Enter the business receipt time zone, for example America/Los_Angeles.",
  receipt_time_zone_must_be_valid_iana: "Use a time zone name such as America/Los_Angeles.",
  invalid_eu_holiday_dates: "Enter up to 50 public holiday dates as YYYY-MM-DD, separated by commas.",
  deadline_outside_supported_year_range: "The response date is outside the supported year range.",
  companyClaimedDueDate_must_be_valid_yyyy_mm_dd: "Enter a valid claimed response date as YYYY-MM-DD.",
  extension_limit_outside_supported_calendar: "The estimated extension ceiling is outside the supported calendar."
};
const verdictLabels = {
  within_base_deadline: "Within the base deadline",
  extension_not_permitted: "Extension not permitted under the encoded rule",
  within_statutory_extension: "Within the estimated extension ceiling",
  exceeds_statutory_limit: "Exceeds the estimated extension ceiling",
  unverifiable_base_deadline: "Base deadline could not be verified"
};

function renderWatchlist(items = getDeadlineWatchlist().data.items) {
  if (!watchlistEl) return;
  watchlistEl.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("li");
    empty.textContent = "No saved comparisons yet.";
    watchlistEl.append(empty);
  } else {
    for (const item of items) {
      const li = document.createElement("li");
      li.textContent = `${item.jurisdiction} · ${item.right} · received ${item.receivedAt} → due ${item.dueDate}${item.dueAt ? ` (${item.dueAt})` : ""} [${item.sourceId}]`;
      watchlistEl.append(li);
    }
  }
  if (clearWatchBtn) clearWatchBtn.disabled = items.length === 0;
}

onWatchlistChange(renderWatchlist);
renderWatchlist();

function showJurisdictionFields() {
  for (const fields of jurisdictionFields) {
    fields.hidden = fields.dataset.jurisdiction !== jurisdictionSelect.value;
  }
}
jurisdictionSelect.addEventListener("change", showJurisdictionFields);
showJurisdictionFields();

function invalidateResult(event) {
  if (event.target.name === "receivedAt" || event.target.name === "euHolidayDates") {
    euHolidaysConfirmed.checked = false;
  }
  lastValidInput = null;
  if (saveWatchBtn) saveWatchBtn.disabled = true;
  if (output.dataset.calculated === "true") {
    output.textContent = changedInputsMessage;
    delete output.dataset.calculated;
  }
  invalidateAudit();
}

function invalidateAudit() {
  if (auditOutput.dataset.calculated === "true") {
    auditOutput.textContent = "Details changed. Select Audit Extension Claim to compare the current dates.";
    delete auditOutput.dataset.calculated;
  }
}

function readCaseInput() {
  const data = new FormData(form);
  const jurisdiction = data.get("jurisdiction");
  const input = { jurisdiction, right: data.get("right"), receivedAt: data.get("receivedAt").trim() };
  if (jurisdiction === "uk_gdpr") {
    input.clockStartAt = data.get("clockStartAt").trim() || undefined;
    input.ukHolidayRegion = data.get("ukHolidayRegion") || undefined;
  }
  if (jurisdiction === "ccpa_ca") input.receiptTimeZone = data.get("receiptTimeZone").trim() || undefined;
  if (jurisdiction === "gdpr_eu" && data.has("euHolidaysConfirmed")) {
    const dates = data.get("euHolidayDates").trim();
    input.euHolidayDates = dates ? dates.split(",").map(date => date.trim()) : [];
  }
  return input;
}

form.addEventListener("input", invalidateResult);
form.addEventListener("change", invalidateResult);
form.addEventListener("submit", event => {
  event.preventDefault();
  const input = readCaseInput();
  const result = App.page.calculateStatutoryDeadline(input);
  output.replaceChildren();
  output.dataset.calculated = "true";
  if (!result.ok) {
    lastValidInput = null;
    if (saveWatchBtn) saveWatchBtn.disabled = true;
    output.textContent = validationMessages[result.reason] ?? "Check the jurisdiction, right, and receipt details.";
    return;
  }
  lastValidInput = result.data.dueDate ? input : null;
  if (saveWatchBtn) saveWatchBtn.disabled = !lastValidInput;
  const line = document.createElement("strong");
  line.textContent = result.data.dueDate ? `Estimated response date: ${result.data.dueDate}${result.data.dueAt ? ` · ${result.data.dueAt}` : ""}` : "No estimate available";
  const explanation = document.createElement("p");
  explanation.textContent = result.data.explanation;
  const source = document.createElement("p");
  source.textContent = `Source register ID: ${result.data.sourceId}`;
  output.append(line, explanation, source);
});

auditForm.addEventListener("input", invalidateAudit);
auditForm.addEventListener("change", invalidateAudit);
auditForm.addEventListener("submit", event => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const { receivedAt, receiptTimeZone, ukHolidayRegion, ...caseInput } = readCaseInput();
  const result = App.page.auditStatutoryExtension({
    ...caseInput,
    submittedAt: receivedAt,
    businessTimeZone: receiptTimeZone,
    ukRegion: ukHolidayRegion,
    companyClaimedDueDate: auditForm.elements.namedItem("companyClaimedDueDate").value
  });
  auditOutput.dataset.calculated = "true";
  if (!result.ok) {
    auditOutput.textContent = validationMessages[result.reason] ?? "Check the jurisdiction, right, and receipt details.";
    return;
  }
  const verdict = document.createElement("strong");
  verdict.textContent = verdictLabels[result.data.verdict];
  const summary = document.createElement("p");
  summary.textContent = result.data.summary;
  const source = document.createElement("p");
  source.append("Sources: ");
  for (const citation of result.data.articleCitation.split("; ")) {
    const [label, url] = citation.split(" — ");
    if (source.childNodes.length > 1) source.append("; ");
    const link = document.createElement("a");
    link.href = url;
    link.textContent = label;
    source.append(link);
  }
  auditOutput.replaceChildren(verdict, summary, source);
});
if (saveWatchBtn) {
  saveWatchBtn.addEventListener("click", () => {
    if (!lastValidInput) return;
    App.page.saveDeadlineWatch(lastValidInput);
  });
}
if (clearWatchBtn) {
  clearWatchBtn.addEventListener("click", () => {
    App.page.clearDeadlineWatch();
  });
}
form.querySelector('button[type="submit"]').disabled = false;
auditForm.querySelector('button[type="submit"]').disabled = false;

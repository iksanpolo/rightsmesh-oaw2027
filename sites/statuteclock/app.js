import { companyTargets } from "./company-targets.mjs";
import { handoff } from "./handoff.mjs";
import { auditStatutoryExtension, calculateStatutoryDeadline, getEscalationAuthority } from "./statute-clock.mjs";
import { clearDeadlineWatch, getDeadlineWatchlist, onWatchlistChange, saveDeadlineWatch } from "./statute-watchlist.mjs";

export const App = { page: { calculateStatutoryDeadline, auditStatutoryExtension, getEscalationAuthority, saveDeadlineWatch, clearDeadlineWatch, getDeadlineWatchlist } };

export function formatLocalIsoTimestamp(date = new Date()) {
  const pad = n => String(n).padStart(2, "0");
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin < 0 ? "-" : "+";
  const abs = Math.abs(offsetMin);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const AUDIENCE_PRESETS = Object.freeze({
  "eu-access": { jurisdiction: "gdpr_eu", right: "access", receivedAt: "2026-12-03T09:00:00+01:00", euHolidayDates: "", euHolidaysConfirmed: true },
  "uk-access": { jurisdiction: "uk_gdpr", right: "access", receivedAt: "2026-12-03T10:00:00Z", clockStartAt: "2026-12-03T10:00:00Z", ukHolidayRegion: "england-and-wales" },
  "ca-delete": { jurisdiction: "ccpa_ca", right: "delete", receivedAt: "2026-12-03T09:00:00-08:00", receiptTimeZone: "America/Los_Angeles" },
  "id-access": { jurisdiction: "pdp_id", right: "access", receivedAt: "2026-12-03T09:00:00+07:00" }
});

const form = document.querySelector("#deadline-form");
const output = document.querySelector("#result");
const auditForm = document.querySelector("#extension-audit-form");
const auditOutput = document.querySelector("#extension-audit-result");
const saveWatchBtn = document.querySelector("#save-watch-btn");
const watchStatus = document.querySelector("#watch-status");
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
  time_required: "Same day · exact response time needed",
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
      li.textContent = `${item.jurisdiction ?? "Legacy region unknown"} · ${item.right ?? "right unknown"} · received ${item.receivedAt} → due ${item.dueDate}${item.dueAt ? ` (${item.dueAt})` : ""} [${item.sourceId}]`;
      watchlistEl.append(li);
    }
  }
  if (clearWatchBtn) clearWatchBtn.disabled = items.length === 0;
}

onWatchlistChange(renderWatchlist);
window.addEventListener("storage", event => {
  if (!event.key || event.key === "rightsmesh_statuteclock_watchlist_v1") renderWatchlist();
});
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
  watchStatus.textContent = "";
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
  const authority = App.page.getEscalationAuthority(input.jurisdiction);
  if (authority.ok) {
    const authLine = document.createElement("p");
    authLine.className = "result-authority";
    authLine.textContent = `Escalation authority: ${authority.data.authority}`;
    output.append(authLine);
  }
  const actions = document.createElement("div");
  actions.className = "result-actions";
  const auditLink = document.createElement("a");
  auditLink.href = "#extension-audit-title";
  auditLink.textContent = "Audit a company extension claim ↓";
  const deskLink = document.createElement("a");
  deskLink.href = "https://rightsmesh-desk.vercel.app/#draft-workbench";
  deskLink.textContent = "Draft a zero-PII request on RightsMesh Desk →";
  const preview = document.createElement("button");
  preview.type = "button";
  preview.textContent = "Preview a letter in Desk";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  preview.onclick = () => handoff("desk", input, preview, status);
  actions.append(auditLink, deskLink, preview, status);
  output.append(actions);
  if (result.data.dueDate) output.append(companyTargets(result.data.dueAt ?? result.data.dueDate));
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
    const result = App.page.saveDeadlineWatch(lastValidInput);
    watchStatus.textContent = !result.ok ? "List full. Review your 12 saved entries before clearing the list."
      : result.data.sessionOnly ? "Saved for this tab only. Browser storage unavailable."
      : "Saved in this browser. " + result.data.count + " of 12 comparisons.";
  });
}
if (clearWatchBtn) {
  clearWatchBtn.addEventListener("click", () => {
    if (!window.confirm("Clear your saved comparison list? This only removes the list stored in this browser.")) return;
    watchStatus.textContent = App.page.clearDeadlineWatch().ok ? "Comparison list cleared." : "Unable to clear browser storage.";
  });
}
const useNowBtn = document.querySelector("#use-now-btn");
if (useNowBtn) {
  useNowBtn.addEventListener("click", () => {
    const nowIso = formatLocalIsoTimestamp(new Date());
    form.elements.namedItem("receivedAt").value = nowIso;
    const clockStartEl = form.elements.namedItem("clockStartAt");
    if (jurisdictionSelect.value === "uk_gdpr" && clockStartEl) {
      clockStartEl.value = ""; // The verified start is a separate input.
    }
    invalidateResult({ target: form.elements.namedItem("receivedAt") });
  });
}
for (const btn of document.querySelectorAll(".preset-chip[data-preset]")) {
  btn.addEventListener("click", () => {
    const preset = AUDIENCE_PRESETS[btn.dataset.preset];
    if (!preset) return;
    invalidateResult({ target: jurisdictionSelect });
    auditForm.reset();
    jurisdictionSelect.value = preset.jurisdiction;
    form.elements.namedItem("right").value = preset.right;
    form.elements.namedItem("receivedAt").value = preset.receivedAt;
    form.elements.namedItem("euHolidayDates").value = preset.euHolidayDates ?? "";
    euHolidaysConfirmed.checked = Boolean(preset.euHolidaysConfirmed);
    form.elements.namedItem("receiptTimeZone").value = preset.receiptTimeZone ?? "";
    form.elements.namedItem("clockStartAt").value = preset.clockStartAt ?? "";
    form.elements.namedItem("ukHolidayRegion").value = preset.ukHolidayRegion ?? "";
    showJurisdictionFields();
    form.requestSubmit();
  });
}
form.querySelector('button[type="submit"]').disabled = false;
auditForm.querySelector('button[type="submit"]').disabled = false;

import { calculateStatutoryDeadline } from "./statute-clock.mjs";

export const App = { page: { calculateStatutoryDeadline } };

const form = document.querySelector("#deadline-form");
const output = document.querySelector("#result");
const jurisdictionSelect = form.elements.namedItem("jurisdiction");
const jurisdictionFields = form.querySelectorAll("[data-jurisdiction]");
const euHolidaysConfirmed = form.elements.namedItem("euHolidaysConfirmed");
const changedInputsMessage = "Details changed. Select Calculate for a new estimate.";
const validationMessages = {
  receivedAt_must_be_valid_iso8601_with_offset: "Enter the receipt date and time with a time zone offset, for example 2026-12-03T09:00:00+07:00.",
  receipt_time_zone_required_for_ccpa_ca: "Enter the business receipt time zone, for example America/Los_Angeles.",
  receipt_time_zone_must_be_valid_iana: "Use a time zone name such as America/Los_Angeles.",
  invalid_eu_holiday_dates: "Enter up to 50 public holiday dates as YYYY-MM-DD, separated by commas.",
  deadline_outside_supported_year_range: "The response date is outside the supported year range."
};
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
  if (output.dataset.calculated === "true") {
    output.textContent = changedInputsMessage;
    delete output.dataset.calculated;
  }
}

form.addEventListener("input", invalidateResult);
form.addEventListener("change", invalidateResult);
form.addEventListener("submit", event => {
  event.preventDefault();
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
  const result = App.page.calculateStatutoryDeadline(input);
  output.replaceChildren();
  output.dataset.calculated = "true";
  if (!result.ok) {
    output.textContent = validationMessages[result.reason] ?? "Check the jurisdiction, right, and receipt details.";
    return;
  }
  const line = document.createElement("strong");
  line.textContent = result.data.dueDate ? `Estimated response date: ${result.data.dueDate}${result.data.dueAt ? ` · ${result.data.dueAt}` : ""}` : "No estimate available";
  const explanation = document.createElement("p");
  explanation.textContent = result.data.explanation;
  const source = document.createElement("p");
  source.textContent = `Source register ID: ${result.data.sourceId}`;
  output.append(line, explanation, source);
});
form.querySelector('button[type="submit"]').disabled = false;

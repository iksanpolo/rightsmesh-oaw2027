import { FIRST_HOLIDAY_YEAR, LAST_HOLIDAY_YEAR, UK_BANK_HOLIDAYS } from "./uk-bank-holidays.mjs";

const JURISDICTIONS = Object.freeze({
  gdpr_eu: { label: "EU GDPR", authority: "Your national supervisory authority under GDPR Article 77.", sourceId: "eu-gdpr-art-12-3" },
  ccpa_ca: { label: "California CCPA/CPRA", authority: "California Privacy Protection Agency (CPPA) or the California Attorney General, subject to the applicable rules.", sourceId: "ccpa-11-ccr-7021" },
  pdp_id: { label: "Indonesia UU PDP", authority: "The competent Indonesian data-protection authority; the institutional route may depend on current implementing arrangements.", sourceId: "uu-pdp-27-2022" },
  uk_gdpr: { label: "UK GDPR", authority: "The Information Commissioner’s Office (ICO).", sourceId: "uk-gdpr-art-12a-duaa-2025" }
});

const RIGHTS = Object.freeze(["access", "correct", "delete", "portability", "withdraw_consent", "restrict_processing"]);
const RULES = Object.freeze({
  gdpr_eu: Object.freeze({ access: "calendar_month", correct: "calendar_month", delete: "calendar_month", portability: "calendar_month", restrict_processing: "calendar_month" }),
  ccpa_ca: Object.freeze({ access: "calendar_days_45", correct: "calendar_days_45", delete: "calendar_days_45" }),
  pdp_id: Object.freeze({ access: "hours_72", correct: "hours_72", withdraw_consent: "hours_72", restrict_processing: "hours_72" }),
  // UK clock start can be later than receipt (identity information or a fee); without
  // a separately verified clockStartAt this implementation deliberately returns null.
  uk_gdpr: Object.freeze({ access: "uk_calendar_month", correct: "uk_calendar_month", delete: "uk_calendar_month", portability: "uk_calendar_month", restrict_processing: "uk_calendar_month" })
});

function parseOffsetTimestamp(value) {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!m) return null;
  const [, ys, mos, ds, hs, mis, ss, frac = "0", zone, sign, oh = "0", om = "0"] = m;
  const [y, mo, d, h, mi, s] = [ys, mos, ds, hs, mis, ss].map(Number);
  const ms = Number(frac.padEnd(3, "0"));
  const offset = zone === "Z" ? 0 : (sign === "+" ? 1 : -1) * (Number(oh) * 60 + Number(om));
  if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo) || h > 23 || mi > 59 || s > 59 || Math.abs(offset) > 14 * 60 || Number(om) > 59 || zone === "-00:00") return null;
  return { y, mo, d, h, mi, s, ms, offset, zone, epoch: utcTimestamp(y, mo, d, h, mi, s, ms) - offset * 60_000 };
}

function utcTimestamp(y, mo, d, h = 0, mi = 0, s = 0, ms = 0) {
  const date = new Date(0);
  date.setUTCFullYear(y, mo - 1, d);
  date.setUTCHours(h, mi, s, ms);
  return date.getTime();
}

function daysInMonth(y, mo) { return new Date(utcTimestamp(y, mo + 1, 0)).getUTCDate(); }

function datePartsInTimeZone(epoch, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(epoch));
    const value = Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
    return { y: value.year, mo: value.month, d: value.day };
  } catch { return null; }
}

function localDeadline(parts, kind, amount) {
  let y = parts.y, mo = parts.mo, d = parts.d, h = parts.h, mi = parts.mi, s = parts.s, ms = parts.ms;
  if (kind === "calendar_month") {
    const absoluteMonth = (mo - 1) + amount;
    y += Math.floor(absoluteMonth / 12);
    mo = ((absoluteMonth % 12) + 12) % 12 + 1;
    d = Math.min(d, daysInMonth(y, mo));
  } else if (kind === "calendar_days") {
    const shifted = new Date(utcTimestamp(y, mo, d + amount));
    y = shifted.getUTCFullYear(); mo = shifted.getUTCMonth() + 1; d = shifted.getUTCDate();
  }
  const dueEpoch = utcTimestamp(y, mo, d, h, mi, s, ms) - parts.offset * 60_000;
  return { y, mo, d, dueEpoch };
}

function formatDate({ y, mo, d }) {
  return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function nextWorkingDay(date, holidays, firstYear, lastYear) {
  let epoch = utcTimestamp(date.y, date.mo, date.d);
  for (;;) {
    const day = new Date(epoch);
    const y = day.getUTCFullYear();
    if (y < firstYear || y > lastYear) return null;
    const parts = { y, mo: day.getUTCMonth() + 1, d: day.getUTCDate() };
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6 && !holidays.has(formatDate(parts))) return parts;
    epoch += 24 * 60 * 60 * 1000;
  }
}

function isCalendarDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Boolean(parseOffsetTimestamp(`${value}T00:00:00Z`));
}

function formatOffsetInstant(epoch, offset, zone) {
  const date = new Date(epoch + offset * 60_000);
  const pad = n => String(n).padStart(2, "0");
  const ms = date.getUTCMilliseconds();
  const fraction = ms ? `.${String(ms).padStart(3, "0").replace(/0+$/, "")}` : "";
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  const suffix = zone === "Z" ? "Z" : `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}${fraction}${suffix}`;
}

export function listJurisdictions() {
  return { ok: true, data: Object.entries(JURISDICTIONS).map(([id, entry]) => ({ id, label: entry.label, rightsWithVerifiedDeadline: Object.keys(RULES[id]) })) };
}

export function getEscalationAuthority(jurisdiction) {
  if (!Object.hasOwn(JURISDICTIONS, jurisdiction)) return { ok: false, reason: "unsupported_jurisdiction" };
  const entry = JURISDICTIONS[jurisdiction];
  return { ok: true, data: { jurisdiction, authority: entry.authority, sourceId: entry.sourceId } };
}

function sourceIdFor(jurisdiction, right, hasRule) {
  if (jurisdiction === "pdp_id" && hasRule) {
    return {
      access: "uu-pdp-27-2022-art-32",
      correct: "uu-pdp-27-2022-art-30",
      withdraw_consent: "uu-pdp-27-2022-art-40",
      restrict_processing: "uu-pdp-27-2022-art-41"
    }[right];
  }
  return JURISDICTIONS[jurisdiction].sourceId;
}

export function calculateStatutoryDeadline(input = {}) {
  const allowed = new Set(["jurisdiction", "right", "receivedAt", "clockStartAt", "receiptTimeZone", "ukHolidayRegion", "euHolidayDates"]);
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => !allowed.has(key))) return { ok: false, reason: "invalid_arguments" };
  const { jurisdiction, right, receivedAt, clockStartAt, receiptTimeZone, ukHolidayRegion, euHolidayDates } = input;
  if (clockStartAt !== undefined && jurisdiction !== "uk_gdpr") return { ok: false, reason: "clockStartAt_only_for_uk_gdpr" };
  if (receiptTimeZone !== undefined && jurisdiction !== "ccpa_ca") return { ok: false, reason: "receiptTimeZone_only_for_ccpa_ca" };
  if (ukHolidayRegion !== undefined && jurisdiction !== "uk_gdpr") return { ok: false, reason: "ukHolidayRegion_only_for_uk_gdpr" };
  if (ukHolidayRegion !== undefined && (typeof ukHolidayRegion !== "string" || !Object.hasOwn(UK_BANK_HOLIDAYS, ukHolidayRegion))) return { ok: false, reason: "invalid_uk_holiday_region" };
  if (euHolidayDates !== undefined && jurisdiction !== "gdpr_eu") return { ok: false, reason: "euHolidayDates_only_for_gdpr_eu" };
  if (euHolidayDates !== undefined && (!Array.isArray(euHolidayDates) || euHolidayDates.length > 50 || !euHolidayDates.every(isCalendarDate))) return { ok: false, reason: "invalid_eu_holiday_dates" };
  if (jurisdiction === "ccpa_ca" && typeof receiptTimeZone !== "string") return { ok: false, reason: "receipt_time_zone_required_for_ccpa_ca" };
  const meta = JURISDICTIONS[jurisdiction];
  if (!Object.hasOwn(JURISDICTIONS, jurisdiction)) return { ok: false, reason: "unsupported_jurisdiction" };
  if (!RIGHTS.includes(right)) return { ok: false, reason: "unsupported_right" };
  const received = parseOffsetTimestamp(receivedAt);
  if (!received) return { ok: false, reason: "receivedAt_must_be_valid_iso8601_with_offset" };
  const californiaReceipt = jurisdiction === "ccpa_ca" && /^[A-Za-z]/.test(receiptTimeZone)
    ? datePartsInTimeZone(received.epoch, receiptTimeZone) : null;
  if (jurisdiction === "ccpa_ca" && !californiaReceipt) return { ok: false, reason: "receipt_time_zone_must_be_valid_iana" };
  const rule = RULES[jurisdiction][right];
  const sourceId = sourceIdFor(jurisdiction, right, Boolean(rule));
  if (!rule) return { ok: true, data: { dueDate: null, dueAt: null, kind: "statutory", sourceId, explanation: `No verified deadline is encoded for ${meta.label} / ${right}; no date was inferred.` } };
  let trigger = received;
  if (californiaReceipt) trigger = { ...received, ...californiaReceipt };
  if (jurisdiction === "uk_gdpr") {
    const start = parseOffsetTimestamp(clockStartAt);
    if (!start || start.epoch < received.epoch) return { ok: true, data: { dueDate: null, dueAt: null, kind: "statutory", sourceId: meta.sourceId, explanation: "UK GDPR Article 12A uses the latest relevant event (request, requested identity information, or fee). Provide a verified clockStartAt at or after receivedAt; otherwise no deadline is calculated." } };
    if (!ukHolidayRegion) return { ok: true, data: { dueDate: null, dueAt: null, kind: "statutory", sourceId, explanation: "Choose the applicable UK bank-holiday region to calculate the next working day." } };
    trigger = { ...start, ...datePartsInTimeZone(start.epoch, "Europe/London") };
  }
  const amount = rule === "calendar_month" || rule === "uk_calendar_month" ? 1 : rule === "calendar_days_45" ? 45 : 72;
  const unit = rule === "hours_72" ? "hours" : rule === "calendar_days_45" ? "calendar days" : "calendar month";
  let due;
  if (rule === "hours_72") {
    const epoch = trigger.epoch + 72 * 60 * 60 * 1000;
    const local = new Date(epoch + trigger.offset * 60_000);
    due = { y: local.getUTCFullYear(), mo: local.getUTCMonth() + 1, d: local.getUTCDate(), dueEpoch: epoch };
  } else {
    const calendarMonth = rule === "calendar_month" || rule === "uk_calendar_month";
    // The California estimate counts the local receipt date as day one.
    due = localDeadline(trigger, calendarMonth ? "calendar_month" : "calendar_days", calendarMonth ? amount : amount - 1);
  }
  if (rule === "uk_calendar_month") {
    due = nextWorkingDay(due, UK_BANK_HOLIDAYS[ukHolidayRegion], FIRST_HOLIDAY_YEAR, LAST_HOLIDAY_YEAR);
    if (!due) return { ok: true, data: { dueDate: null, dueAt: null, kind: "statutory", sourceId, explanation: `The UK bank-holiday calendar covers ${FIRST_HOLIDAY_YEAR}–${LAST_HOLIDAY_YEAR}. No date was calculated outside that range.` } };
  }
  if (rule === "calendar_month") {
    if (euHolidayDates === undefined) return { ok: true, data: { dueDate: null, dueAt: null, kind: "statutory", sourceId, explanation: "Check the official public holiday calendar for the country that applies to your request and provide the confirmed dates. A weekend or public holiday moves the deadline to the next working day." } };
    due = nextWorkingDay(due, new Set(euHolidayDates), 1, 9999);
  }
  if (!due || due.y < 1 || due.y > 9999) return { ok: false, reason: "deadline_outside_supported_year_range" };
  const special = jurisdiction === "ccpa_ca"
    ? ` This conservative estimate uses day 45, counting the local receipt date in ${receiptTimeZone} as day one under 11 CCR § 7021(b). Check any case-specific adjustments, including when the estimate falls on a weekend or holiday. A further 45 calendar days may be available only when necessary and with notice and explanation; this is not included in the base date.`
    : jurisdiction === "gdpr_eu"
      ? (euHolidayDates.length ? " The estimate uses the public holidays you supplied." : " The estimate assumes you checked the official calendar and found no applicable public holidays.") + " It skips weekends. A further two months may be available where necessary, with notice within the first month."
      : jurisdiction === "uk_gdpr"
        ? " The start date uses UK local time. A weekend or bank holiday in the selected region moves the base date to the next working day. Pauses and extensions require separate assessment."
      : "";
  const dueAt = rule === "hours_72" ? formatOffsetInstant(due.dueEpoch, trigger.offset, trigger.zone) : null;
  return { ok: true, data: { dueDate: formatDate(due), dueAt, kind: "statutory", sourceId, explanation: `Base statutory period: ${amount} ${unit} from the applicable trigger. This calculation is informational and does not assess exceptions or whether a request is valid.${special}` } };
}

export const statuteClockInternals = Object.freeze({ parseOffsetTimestamp, localDeadline, formatOffsetInstant });

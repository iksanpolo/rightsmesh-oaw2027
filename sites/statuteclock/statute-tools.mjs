import { calculateStatutoryDeadline, getEscalationAuthority, listJurisdictions } from "./statute-clock.mjs";

export const STATUTE_TOOLS = Object.freeze([
  { name: "list_jurisdictions", description: "List supported jurisdictions and rights with encoded, source-backed deadline rules.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "calculate_statutory_deadline", description: "Calculate only a base response deadline supported by the encoded source. Returns null when the right or trigger is not verified. For California, supply receiptTimeZone. For the UK, supply clockStartAt and ukHolidayRegion. For the EU, supply confirmed euHolidayDates. Informational, not legal advice.", inputSchema: { type: "object", properties: { jurisdiction: { type: "string", enum: ["gdpr_eu", "ccpa_ca", "pdp_id", "uk_gdpr"] }, right: { type: "string", enum: ["access", "correct", "delete", "portability", "withdraw_consent", "restrict_processing"] }, receivedAt: { type: "string", description: "ISO 8601 timestamp including time and explicit offset." }, euHolidayDates: { type: "array", maxItems: 50, items: { type: "string", format: "date" }, description: "Applicable public holidays around the EU response date. Use [] only when the user confirms there are none." }, receiptTimeZone: { type: "string", description: "Required for ccpa_ca: IANA business receipt time zone." }, clockStartAt: { type: "string", description: "UK GDPR Article 12A relevant time, verified at or after receivedAt." }, ukHolidayRegion: { type: "string", enum: ["england-and-wales", "scotland", "northern-ireland"], description: "Applicable UK bank-holiday calendar; required for a UK date." } }, required: ["jurisdiction", "right", "receivedAt"], additionalProperties: false } },
  { name: "get_escalation_authority", description: "Return the recorded supervisory or regulator route for a supported jurisdiction.", inputSchema: { type: "object", properties: { jurisdiction: { type: "string", enum: ["gdpr_eu", "ccpa_ca", "pdp_id", "uk_gdpr"] } }, required: ["jurisdiction"], additionalProperties: false } }
]);

export function callStatuteTool(name, args = {}) {
  if (name === "list_jurisdictions") return Object.keys(args).length ? { ok: false, reason: "unexpected_arguments" } : listJurisdictions();
  if (name === "calculate_statutory_deadline") return calculateStatutoryDeadline(args);
  if (name === "get_escalation_authority") return Object.keys(args).length === 1 && typeof args.jurisdiction === "string" ? getEscalationAuthority(args.jurisdiction) : { ok: false, reason: "invalid_arguments" };
  return { ok: false, reason: "unknown_tool" };
}

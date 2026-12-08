export const PARTNER_OUTPUT_MAX_CHARS = 2000;

export const VALID_JURISDICTIONS = Object.freeze([
  "gdpr_eu",
  "ccpa_ca",
  "pdp_id",
  "uk_gdpr"
]);

export const VALID_RIGHTS = Object.freeze([
  "access",
  "correct",
  "delete",
  "portability",
  "withdraw_consent",
  "restrict_processing"
]);

const FORBIDDEN_PII_KEYS = new Set([
  "name",
  "fullname",
  "full_name",
  "firstname",
  "lastname",
  "email",
  "emailaddress",
  "email_address",
  "phone",
  "phonenumber",
  "phone_number",
  "address",
  "postaladdress",
  "postal_address",
  "street",
  "dob",
  "dateofbirth",
  "date_of_birth",
  "nationalid",
  "national_id",
  "ssn",
  "nik",
  "ktp",
  "passport",
  "rawrequest",
  "raw_request",
  "requesttext",
  "request_text",
  "password",
  "secret",
  "apikey",
  "api_key"
]);

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE_RE = /(?:\+?\d[\d\s\-().]{7,}\d)/;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/;
const NIK_RE = /\b\d{16}\b/;

const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const CRYPTO_HEX_ONLY_RE = /^[a-f0-9]{32,128}$/;

export function detectPiiInString(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (ISO_DATE_ONLY_RE.test(trimmed) || ISO_TIMESTAMP_RE.test(trimmed) || CRYPTO_HEX_ONLY_RE.test(trimmed)) return null;
  if (EMAIL_RE.test(text)) return "email address";
  if (SSN_RE.test(text)) return "national identifier";
  if (NIK_RE.test(text)) return "16-digit identifier";
  if (PHONE_RE.test(text)) return "phone-like digit sequence";
  return null;
}

export function assertNoPii(value, path = "payload") {
  if (value === null || value === undefined) return { ok: true };
  if (typeof value === "number" && Number.isFinite(value)) {
    const digits = String(Math.trunc(Math.abs(value)));
    if (digits.length >= 9) {
      const found = detectPiiInString(digits);
      if (found) {
        return { ok: false, reason: `Personal data (${found}) is not allowed in ${path}.` };
      }
    }
    return { ok: true };
  }
  if (typeof value === "string") {
    const found = detectPiiInString(value);
    if (found) {
      return { ok: false, reason: `Personal data (${found}) is not allowed in ${path}.` };
    }
    return { ok: true };
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const check = assertNoPii(value[i], `${path}[${i}]`);
      if (!check.ok) return check;
    }
    return { ok: true };
  }
  if (typeof value === "object") {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_PII_KEYS.has(key.toLowerCase())) {
        return { ok: false, reason: `Personal data field '${key}' is not allowed in ${path}.` };
      }
      const check = assertNoPii(value[key], `${path}.${key}`);
      if (!check.ok) return check;
    }
  }
  return { ok: true };
}

export function clampPartnerField(text, maxChars = PARTNER_OUTPUT_MAX_CHARS) {
  const value = String(text ?? "");
  if (value.length <= maxChars) return value;
  return `${value.slice(0, Math.max(0, maxChars - 1))}…`;
}

export function validateBoundedPartnerData(value, path = "data", maxChars = PARTNER_OUTPUT_MAX_CHARS) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const digits = String(Math.trunc(Math.abs(value)));
    if (digits.length >= 9) {
      const pii = detectPiiInString(digits);
      if (pii) {
        return { ok: false, reason: `${path} contains disallowed personal data (${pii}).` };
      }
    }
    return { ok: true };
  }
  if (typeof value === "string") {
    if (value.length > maxChars) {
      return { ok: false, reason: `${path} exceeds ${maxChars} characters.` };
    }
    const pii = detectPiiInString(value);
    if (pii) {
      return { ok: false, reason: `${path} contains disallowed personal data (${pii}).` };
    }
    return { ok: true };
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const check = validateBoundedPartnerData(value[i], `${path}[${i}]`, maxChars);
      if (!check.ok) return check;
    }
    return { ok: true };
  }
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) {
      const check = validateBoundedPartnerData(value[key], `${path}.${key}`, maxChars);
      if (!check.ok) return check;
    }
  }
  return { ok: true };
}

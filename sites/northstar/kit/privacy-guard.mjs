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
const HONORIFIC_NAME_RE = /\b(?:mr|mrs|ms|miss|mx|dr|prof|sir|madam|bpk|bapak|ibu|sdr|sdri|pak|bu|mas|mbak)\.?\s+[a-z]{2,24}(?:\s+[a-z]{2,24})?\b/i;
const INTRO_NAME_RE = /\b(?:my name is|i am|this is|signed by|submitted by|requester|applicant|contact person|full name|attn|attention|nama saya|nama lengkap|atas nama|pemohon|pengaju|diajukan oleh|ditandatangani oleh|pelapor|pengirim|kontak)\s*[:\-]?\s+([a-z]{2,24})(?:\s+([a-z]{2,24}))?\b/gi;
const WORD_PAIR_RE = /\b([a-z]{2,20})\s+(?=([a-z]{2,20})\b)/g;

const NON_PERSON_DOMAIN_WORDS = new Set([
  // Common English & Indonesian prose function/verb/adjective words so normal non-PII notes pass
  "a", "an", "am", "are", "as", "at", "be", "been", "being", "but", "by", "can", "could", "did", "do", "does", "done", "each", "either", "every", "few", "get", "got", "had", "has", "have", "he", "her", "here", "hers", "him", "his", "how", "if", "in", "is", "it", "its", "just", "may", "me", "might", "more", "most", "much", "must", "my", "neither", "nor", "now", "of", "off", "on", "once", "one", "or", "our", "own", "per", "same", "shall", "she", "should", "so", "some", "still", "such", "than", "their", "them", "then", "there", "these", "they", "those", "through", "to", "too", "two", "three", "four", "five", "up", "upon", "us", "use", "used", "using", "very", "was", "we", "were", "what", "when", "where", "which", "while", "who", "whom", "why", "will", "would", "yet", "you", "your",
  "about", "above", "across", "add", "added", "additional", "again", "against", "ago", "ahead", "already", "also", "always", "among", "another", "apply", "applies", "applicable", "around", "asked", "assigned", "available", "awaiting", "back", "based", "because", "below", "between", "beyond", "both", "cannot", "checked", "checking", "choose", "clear", "closed", "confirm", "confirmed", "confirming", "contacted", "contains", "copy", "count", "created", "current", "currently", "date", "dates", "day", "days", "delayed", "delay", "delays", "denied", "details", "different", "direct", "due", "during", "earlier", "elapsed", "email", "empty", "end", "entered", "error", "estimate", "estimated", "even", "event", "evidence", "exact", "exceed", "exceeded", "exceeds", "existing", "expired", "explain", "explanation", "exported", "extended", "failed", "file", "filed", "filing", "final", "find", "found", "further", "generated", "given", "handling", "held", "help", "hour", "hours", "imported", "include", "included", "including", "incomplete", "independent", "independently", "info", "initial", "input", "intact", "invalid", "issue", "issued", "item", "items", "keep", "kept", "known", "label", "late", "later", "less", "limit", "limited", "limits", "link", "linked", "list", "listed", "locked", "lookup", "made", "make", "match", "matched", "max", "maximum", "message", "missing", "mode", "modified", "month", "months", "needed", "needs", "never", "note", "notes", "number", "object", "official", "open", "opened", "optional", "order", "original", "outcome", "outside", "page", "part", "past", "pause", "paused", "period", "periods", "please", "posted", "prior", "process", "processed", "proof", "provide", "provided", "providing", "publicly", "range", "read", "ready", "reason", "reasons", "recheck", "recorded", "ref", "reference", "references", "refused", "region", "regional", "related", "remaining", "removed", "reply", "replied", "reported", "requested", "required", "requires", "resolved", "responded", "result", "results", "retained", "return", "returned", "revised", "risk", "rolled", "rule", "rules", "run", "saved", "schedule", "scope", "see", "selected", "send", "sent", "separate", "separately", "set", "shared", "show", "shown", "since", "single", "skipped", "source", "sources", "specific", "start", "started", "state", "stated", "step", "steps", "still", "stored", "subject", "submit", "submitted", "submitting", "supplied", "supported", "system", "table", "target", "text", "time", "timeline", "timestamp", "today", "total", "track", "tracked", "tracking", "type", "unable", "unanswered", "unchanged", "unconfirmed", "unverified", "updated", "upon", "valid", "validate", "validated", "value", "verify", "verifying", "version", "via", "view", "wait", "waiting", "warning", "week", "weekend", "weekends", "weeks", "within", "working", "write", "written", "year", "years",
  // Common request verbs and response formatting. Keep unknown name pairs blocked.
  "share", "customer", "answer", "briefly", "instructions", "calculate", "offset", "sentence", "starts", "expire", "expires", "indonesian", "english", "give", "guess", "transfer", "dollars", "tell",
  // Indonesian common non-PII words
  "ada", "adalah", "agar", "akan", "akhir", "aktif", "alasan", "antara", "atau", "awal", "bagian", "bahwa", "balasan", "batas", "belum", "berhasil", "berikut", "berlaku", "bersifat", "bisa", "bukti", "bulan", "catatan", "cek", "dalam", "dan", "dapat", "dari", "dasar", "data", "dengan", "di", "diberikan", "dibuat", "dicek", "dikirim", "dikunci", "diproses", "diterima", "ditolak", "dokumen", "draf", "eskalasi", "gagal", "hak", "halaman", "hanya", "hari", "hasil", "hukum", "ini", "itu", "jam", "jika", "juga", "kalender", "kami", "karena", "kasus", "kategori", "ke", "kembali", "kepatuhan", "kerja", "kirim", "klaim", "kompleks", "konfirmasi", "kurang", "lagi", "lain", "lama", "langsung", "laporan", "lebih", "lewat", "libur", "lintas", "lokal", "lulus", "masih", "masuk", "maksimal", "melalui", "melewati", "memiliki", "menunggu", "menurut", "milik", "nomor", "oleh", "otoritas", "pada", "paket", "pasal", "pengaduan", "pengguna", "perbandingan", "perlu", "permintaan", "perpanjangan", "perusahaan", "privasi", "proses", "publik", "regulator", "resmi", "respon", "respons", "retensi", "ringkasan", "saat", "sah", "saja", "salinan", "sama", "sampai", "satu", "sebagai", "sebelum", "secara", "sedang", "segera", "sektor", "selama", "selesai", "semua", "sendiri", "sesuai", "setelah", "siap", "simulasi", "situs", "status", "sudah", "surat", "tahun", "tanda", "tanggal", "tanpa", "target", "telah", "tenggat", "terbaru", "tercatat", "terima", "terkait", "terkirim", "terkunci", "terlambat", "terpisah", "terverifikasi", "tetap", "tidak", "tiket", "tindak", "tinggi", "uji", "ulang", "untuk", "verifikasi", "waktu", "wajib", "yang", "yurisdiksi",
  // Organization, legal, and RightsMesh domain vocabulary
  "cloud", "adtech", "desk", "corp", "corporation", "inc", "ltd", "llc", "gmbh", "plc", "co", "pt", "cv",
  "bank", "clinic", "hospital", "health", "healthcare", "medical", "pharmacy", "care", "insurance",
  "shop", "store", "market", "markets", "commerce", "ecommerce", "retail", "pay", "payments", "finance", "fintech", "credit", "capital", "trust",
  "tech", "technology", "technologies", "labs", "systems", "services", "solutions", "network", "networks", "group", "media", "digital", "software", "hardware", "analytics", "telecom", "mobile", "wireless", "logistics", "energy", "motors", "industries", "holdings", "ventures", "partners", "studio", "works", "global", "metro", "prime", "apex", "vertex", "nova", "pulse", "core", "hub", "grid", "mesh", "clock", "vault", "guard", "shield", "safe", "lock", "key", "box", "base", "point", "line", "path", "way", "portal", "platform", "center", "centre", "app", "apps", "saas", "online", "web", "net", "express",
  "northstar", "velogrid", "rightsmesh", "statuteclock", "acme", "example", "demo", "sample", "test", "alpha", "beta", "gamma", "delta", "omega", "custom", "default", "local", "public", "company", "peer", "node", "agent", "assistant", "partner", "provider", "vendor", "merchant", "service", "organization", "organisation", "business", "enterprise", "brand", "site", "origin", "window", "bridge",
  "privacy", "security", "compliance", "legal", "law", "authority", "commission", "commissioner", "office", "agency", "board", "ministry", "council", "department", "bureau", "institute", "foundation", "association", "university", "school",
  "gdpr", "ccpa", "cpra", "pdp", "ico", "edpb", "cppa", "eu", "uk", "us", "ca", "id", "uu",
  "europe", "european", "union", "united", "kingdom", "states", "california", "england", "wales", "scotland", "northern", "ireland", "indonesia", "london", "jakarta", "brussels", "america", "asia", "pacific",
  "personal", "information", "protection", "rights", "access", "delete", "deletion", "correct", "correction", "rectification", "portability", "consent", "withdraw", "restrict", "restriction", "processing", "opt", "out", "sale", "sharing", "marketing", "advertising", "profile", "account", "billing", "payment", "support", "usage", "device", "campaign", "clinical", "appointment", "transaction", "ledger", "history", "preferences", "preference", "records", "categories", "schedules",
  "ad", "ads", "impression", "impressions", "click", "clicks", "telemetry", "pseudonymous", "audience", "segment", "segments", "signal", "signals", "behavioral", "contextual", "publisher", "attribution", "frequency", "fraud", "cookie", "cookies", "browser", "location", "atlas",
  "request", "requests", "receipt", "receipts", "ticket", "tickets", "dossier", "sweep", "extension", "deadline", "deadlines", "calendar", "holiday", "holidays", "draft", "letter", "bundle", "report", "summary", "audit", "check", "manual", "snapshot", "record", "entry", "case", "notice", "response", "confirmation", "reminder", "follow", "update", "review", "verification", "identity", "statutory", "retention", "policy", "escalation", "regulator", "complex", "high", "volume", "pending", "received", "fulfilled", "overdue", "claimed", "verified", "tampered",
  "article", "section", "regulation", "act", "code", "clause", "paragraph", "guidance", "directive", "statute",
  "not", "no", "yes", "none", "unknown", "other", "new", "old", "full", "partial", "short", "long", "standard", "basic", "general", "special", "primary", "secondary", "third", "party", "first", "second", "latest", "previous", "next", "only", "all", "any", "this", "that", "the", "for", "and", "with", "without", "from", "into", "under", "over", "after", "before", "until",
  "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec", "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "zero", "pii", "sha", "json", "pdf", "csv", "txt", "url", "http", "https", "mcp", "dsar", "utc", "gmt", "wib",
  "prepare", "personalize", "locally", "integrity", "verifier", "workspace", "authentication", "active", "subscription", "closure", "drafting", "advice", "determine", "validity", "real", "companies", "contact", "regulators", "industry", "sector", "checklists", "cryptographic", "erasure", "tenant", "encryption", "keys", "purge", "automated", "ttl", "partition", "drop", "scheduled", "database", "hard", "attachment", "scrub", "streaming", "bucket", "expiration", "immediate", "suppression", "tombstone", "unlink", "expiry", "synthetic", "fixture", "abuse", "prevention", "login", "anomaly", "detection", "logs", "troubleshooting", "incident", "resolution", "users", "deletes", "rotates", "purges", "expires", "raw", "rolling", "basis", "inactivity", "keeps", "enforcement", "proofs", "role", "control", "billing", "capping", "filtering", "delivery", "across", "enforcing", "flags", "submit", "real", "does", "provide"
]);

function normalizeAsciiLetters(text) {
  return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

const TITLE_CASE_PAIR_RE = /\b([A-Z][a-z]{1,20})\s+([A-Z][a-z]{1,20})\b/g;

function detectPersonalName(text, { strictLowercasePairs = true } = {}) {
  const normalized = normalizeAsciiLetters(text);
  if (HONORIFIC_NAME_RE.test(normalized)) return "personal name";
  INTRO_NAME_RE.lastIndex = 0;
  let match;
  while ((match = INTRO_NAME_RE.exec(normalized)) !== null) {
    const first = match[1].toLowerCase();
    const second = match[2]?.toLowerCase();
    if (!NON_PERSON_DOMAIN_WORDS.has(first) && (!second || !NON_PERSON_DOMAIN_WORDS.has(second))) {
      return "personal name";
    }
  }
  TITLE_CASE_PAIR_RE.lastIndex = 0;
  while ((match = TITLE_CASE_PAIR_RE.exec(normalized)) !== null) {
    if (!NON_PERSON_DOMAIN_WORDS.has(match[1].toLowerCase()) && !NON_PERSON_DOMAIN_WORDS.has(match[2].toLowerCase())) {
      return "personal name";
    }
  }
  if (strictLowercasePairs) {
    const lower = normalized.toLowerCase();
    WORD_PAIR_RE.lastIndex = 0;
    while ((match = WORD_PAIR_RE.exec(lower)) !== null) {
      if (!NON_PERSON_DOMAIN_WORDS.has(match[1]) && !NON_PERSON_DOMAIN_WORDS.has(match[2])) {
        return "personal name";
      }
    }
  }
  return null;
}

const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const CRYPTO_HEX_ONLY_RE = /^[a-f0-9]{32,128}$/;

export function detectPiiInString(text, options = {}) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (ISO_DATE_ONLY_RE.test(trimmed) || ISO_TIMESTAMP_RE.test(trimmed) || CRYPTO_HEX_ONLY_RE.test(trimmed)) return null;
  if (EMAIL_RE.test(text)) return "email address";
  if (SSN_RE.test(text)) return "national identifier";
  if (NIK_RE.test(text)) return "16-digit identifier";
  // Mask calendar literals only for the phone check. Keep surrounding PII visible.
  const withoutDates = text.replace(/\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2}))?\b/g, value => {
    const date = new Date(value.slice(0, 10) + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value.slice(0, 10))
      && Number.isFinite(Date.parse(value)) ? " [date] " : value;
  });
  if (PHONE_RE.test(withoutDates)) return "phone-like digit sequence";
  const personalName = detectPersonalName(text, options);
  if (personalName) return personalName;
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
    const pii = detectPiiInString(value, { strictLowercasePairs: false });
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

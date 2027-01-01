import {
  assertNoPii,
  clampPartnerField,
  VALID_JURISDICTIONS,
  VALID_RIGHTS
} from "./privacy-guard.mjs";
import { createReceiptRecord, isValidIsoDate } from "./receipt.mjs";

const TICKET_ID_RE = /^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+(?![\s\S])/;
const TICKET_STATUSES = new Set(["received", "verifying", "extension_claimed", "fulfilled", "overdue"]);
const TICKET_FIELDS = ["ticketId", "companyId", "jurisdiction", "right", "status", "submittedAt",
  "updatedAt", "companyTargetDate", "extensionClaimed", "extensionReason", "sha256Receipt"];
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function makeTicketId(prefix) {
  // Public lookups rely on possession of the receipt ID. Use 128 random bits encoded
  // with letters only to avoid phone-like digit sequences in the generated ID.
  const alphabet = "abcdefghijklmnop";
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return `${prefix}-${Array.from(bytes, byte => alphabet[byte >> 4] + alphabet[byte & 15]).join("")}`;
}

function browserTicketStorage() {
  try {
    return globalThis.window?.localStorage ?? null;
  } catch {
    return null;
  }
}

function validateTicketId(ticketId) {
  if (typeof ticketId !== "string" || ticketId.length < 3 || ticketId.length > 64) {
    return { ok: false, reason: "Enter a valid ticket ID from your receipt (3–64 characters)." };
  }
  const piiCheck = assertNoPii(ticketId, "ticketId");
  if (!piiCheck.ok) return piiCheck;
  if (!TICKET_ID_RE.test(ticketId)) {
    return { ok: false, reason: "Enter a valid ticket ID from your receipt (letters, numbers, and hyphens only)." };
  }
  return { ok: true };
}

function validExtensionReason(value) {
  return value === null || (typeof value === "string" && value.length <= 240 &&
    value.trim().length > 0 && !/[\x00-\x1f\x7f]/.test(value) && assertNoPii(value, "extensionReason").ok);
}

const EMPTY_OBJECT_SCHEMA = Object.freeze({
  type: "object",
  properties: {},
  additionalProperties: false
});

export const COMPANY_TOOLS = Object.freeze([
  {
    name: "get_privacy_profile",
    effect: "read",
    bridge: true,
    description: "Read this company's public privacy profile, supported jurisdictions, rights, and service promise.",
    inputSchema: EMPTY_OBJECT_SCHEMA
  },
  {
    name: "get_data_categories",
    effect: "read",
    bridge: true,
    description: "Read the public categories of personal data this company collects and processes.",
    inputSchema: EMPTY_OBJECT_SCHEMA
  },
  {
    name: "get_retention_policy",
    effect: "read",
    bridge: true,
    description: "Read this company's public data retention periods and deletion workflow summary.",
    inputSchema: EMPTY_OBJECT_SCHEMA
  },
  {
    name: "get_dsar_status",
    effect: "read",
    bridge: true,
    description: "Look up zero-PII status in this peer's browser-local ledger using only the exact receipt ticket ID. A miss applies only to the visible ledger.",
    inputSchema: {
      type: "object",
      properties: { ticketId: { type: "string", minLength: 3, maxLength: 64, description: "Exact receipt ID containing only letters, digits, and hyphens." } },
      required: ["ticketId"],
      additionalProperties: false
    }
  },
  {
    name: "prepare_dsar_window",
    effect: "write",
    bridge: false,
    description: "Prepare a zero-PII company-origin write window for a supported jurisdiction and privacy right.",
    inputSchema: {
      type: "object",
      properties: {
        jurisdiction: { type: "string", enum: [...VALID_JURISDICTIONS] },
        right: { type: "string", enum: [...VALID_RIGHTS] },
        expectedVersion: { type: "integer", minimum: 1 }
      },
      required: ["jurisdiction", "right", "expectedVersion"],
      additionalProperties: false
    }
  },
  {
    name: "submit_local_dsar",
    effect: "irreversible",
    bridge: false,
    description: "Submit a privacy request directly on this company origin after local confirmation and return a non-PII SHA-256 receipt.",
    inputSchema: {
      type: "object",
      properties: {
        jurisdiction: { type: "string", enum: [...VALID_JURISDICTIONS] },
        right: { type: "string", enum: [...VALID_RIGHTS] },
        expectedVersion: { type: "integer", minimum: 1 },
        idempotencyKey: { type: "string", minLength: 8, maxLength: 128 }
      },
      required: ["jurisdiction", "right", "expectedVersion"],
      additionalProperties: false
    }
  }
]);

function addDaysIsoDate(isoTimestamp, days) {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return null;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function createCompanyPrivacyPeer(config) {
  let version = 1;
  let pendingWindow = null;
  let submitInFlight = false;
  const submittedReceipts = [];
  const receiptsByIdempotencyKey = new Map();
  const tickets = new Map();
  const ticketStorage = config.ticketStorage === undefined ? browserTicketStorage() : config.ticketStorage;
  const ticketStoragePrefix = `rightsmesh:dsar:v1:${config.originId}:`;

  const supportedJurisdictions = new Set(config.supportedJurisdictions || VALID_JURISDICTIONS);
  const supportedRights = new Set(config.supportedRights || VALID_RIGHTS);
  const nowIso = config.nowIso || (() => new Date().toISOString());

  function getState() {
    return {
      version,
      originId: config.originId,
      companyName: config.companyName,
      policyVersion: config.policyVersion,
      pendingWindow,
      receipts: [...submittedReceipts]
    };
  }

  function rejectExtraKeys(args, allowedKeys) {
    if (!args || typeof args !== "object" || Array.isArray(args)) {
      return { ok: false, reason: "Arguments must be a plain object." };
    }
    for (const key of Object.keys(args)) {
      if (!allowedKeys.includes(key)) {
        return { ok: false, reason: `Unexpected argument: ${key}` };
      }
    }
    return { ok: true };
  }

  function getPrivacyProfile(args = {}) {
    const keyCheck = rejectExtraKeys(args, []);
    if (!keyCheck.ok) return keyCheck;
    return {
      ok: true,
      data: {
        originId: config.originId,
        companyName: clampPartnerField(config.companyName),
        fictionalScenario: true,
        policyVersion: config.policyVersion,
        version,
        supportedJurisdictions: [...supportedJurisdictions],
        supportedRights: [...supportedRights],
        servicePromiseDays: config.servicePromiseDays ?? null,
        servicePromiseNote: clampPartnerField(config.servicePromiseNote),
        statutoryDisclaimer: "Company service promises are separate from statutory deadlines. Use StatuteClock for statutory deadlines.",
        writeWindowMode: "company-origin-only-zero-pii"
      }
    };
  }

  function getDataCategories(args = {}) {
    const keyCheck = rejectExtraKeys(args, []);
    if (!keyCheck.ok) return keyCheck;
    return {
      ok: true,
      data: {
        originId: config.originId,
        policyVersion: config.policyVersion,
        categories: (config.dataCategories || []).map(item => ({
          id: item.id,
          label: clampPartnerField(item.label),
          purpose: clampPartnerField(item.purpose),
          sharedWithThirdParties: Boolean(item.sharedWithThirdParties)
        }))
      }
    };
  }

  function getRetentionPolicy(args = {}) {
    const keyCheck = rejectExtraKeys(args, []);
    if (!keyCheck.ok) return keyCheck;
    return {
      ok: true,
      data: {
        originId: config.originId,
        policyVersion: config.policyVersion,
        summary: clampPartnerField(config.retentionSummary),
        schedules: (config.retentionSchedules || []).map(item => ({
          categoryId: item.categoryId,
          retentionPeriod: clampPartnerField(item.retentionPeriod),
          startsWhen: clampPartnerField(item.startsWhen).trim() || null,
          deletionMethod: clampPartnerField(item.deletionMethod)
        }))
      }
    };
  }

  function readTicket(ticketId) {
    if (tickets.has(ticketId)) return tickets.get(ticketId);
    try {
      const saved = JSON.parse(ticketStorage?.getItem(`${ticketStoragePrefix}${ticketId}`) ?? "null");
      if (!saved || saved.ticketId !== ticketId || saved.companyId !== config.originId ||
        !supportedJurisdictions.has(saved.jurisdiction) || !supportedRights.has(saved.right) ||
        !TICKET_STATUSES.has(saved.status) || typeof saved.extensionClaimed !== "boolean" ||
        !validExtensionReason(saved.extensionReason) ||
        (saved.companyTargetDate !== null && !isValidIsoDate(saved.companyTargetDate)) ||
        typeof saved.sha256Receipt !== "string" || !/^[a-f0-9]{64}$/.test(saved.sha256Receipt) ||
        ![saved.submittedAt, saved.updatedAt].every(date => typeof date === "string" && TIMESTAMP_RE.test(date) && Number.isFinite(Date.parse(date)))) {
        return null;
      }
      return Object.fromEntries(TICKET_FIELDS.map(key => [key, saved[key]]));
    } catch {
      return null;
    }
  }

  function saveTicket(ticket) {
    try {
      if (ticketStorage) {
        ticketStorage.setItem(`${ticketStoragePrefix}${ticket.ticketId}`, JSON.stringify(ticket));
        tickets.delete(ticket.ticketId);
        return;
      }
    } catch {
      // When storage is blocked or full, the ticket remains available in this page instance.
    }
    tickets.set(ticket.ticketId, ticket);
  }

  function ticketResult(ticketId, ticket) {
    return ticket ? { ok: true, found: true, ...ticket } : {
      ok: true, found: false, ticketId, status: "not_found",
      message: "Ticket ID not found in this company peer local ledger."
    };
  }

  function getDsarStatus(args = {}) {
    const keyCheck = rejectExtraKeys(args, ["ticketId"]);
    if (!keyCheck.ok) return { ok: false, reason: "Pass only the ticketId from your receipt." };
    const { ticketId } = args;
    const check = validateTicketId(ticketId);
    return check.ok ? ticketResult(ticketId, readTicket(ticketId)) : check;
  }

  function updateTicketStatus(args = {}) {
    const keyCheck = rejectExtraKeys(args, ["ticketId", "status", "extensionClaimed", "extensionReason", "companyTargetDate"]);
    if (!keyCheck.ok) return { ok: false, reason: "Unexpected ticket update fields." };
    const { ticketId, status, extensionClaimed, extensionReason, companyTargetDate } = args;
    const check = validateTicketId(ticketId);
    if (!check.ok) return check;
    if (!TICKET_STATUSES.has(status)) return { ok: false, reason: "Invalid ticket status." };
    if (extensionClaimed !== undefined && typeof extensionClaimed !== "boolean") {
      return { ok: false, reason: "extensionClaimed must be a boolean." };
    }
    if (status === "extension_claimed" && extensionClaimed === false) {
      return { ok: false, reason: "An extension_claimed status cannot have extensionClaimed set to false." };
    }
    if (extensionReason !== undefined && !validExtensionReason(extensionReason)) {
      return { ok: false, reason: "Provide a short, non-personal extension reason or null." };
    }
    if (companyTargetDate !== undefined && companyTargetDate !== null && !isValidIsoDate(companyTargetDate)) {
      return { ok: false, reason: "companyTargetDate must be a valid YYYY-MM-DD date or null." };
    }
    const existing = readTicket(ticketId);
    if (!existing) return ticketResult(ticketId, null);
    const claimed = extensionClaimed ?? (status === "extension_claimed" || existing.extensionClaimed);
    if (!claimed && extensionReason != null) return { ok: false, reason: "An extension reason requires an extension claim." };
    const ticket = {
      ...existing, status, updatedAt: nowIso(), extensionClaimed: claimed,
      extensionReason: claimed ? (extensionReason === undefined ? existing.extensionReason : extensionReason) : null,
      companyTargetDate: companyTargetDate === undefined ? existing.companyTargetDate : companyTargetDate
    };
    saveTicket(ticket);
    return ticketResult(ticketId, ticket);
  }

  function validateDsarSelection(args, { allowIdempotencyKey = false } = {}) {
    const allowedKeys = allowIdempotencyKey
      ? ["jurisdiction", "right", "expectedVersion", "idempotencyKey"]
      : ["jurisdiction", "right", "expectedVersion"];
    const keyCheck = rejectExtraKeys(args, allowedKeys);
    if (!keyCheck.ok) return keyCheck;
    const piiCheck = assertNoPii(args, "dsarArguments");
    if (!piiCheck.ok) return piiCheck;
    if (!supportedJurisdictions.has(args.jurisdiction)) {
      return { ok: false, reason: `Unsupported jurisdiction: ${args.jurisdiction}` };
    }
    if (!supportedRights.has(args.right)) {
      return { ok: false, reason: `Unsupported privacy right: ${args.right}` };
    }
    if (allowIdempotencyKey && args.idempotencyKey !== undefined) {
      if (typeof args.idempotencyKey !== "string" || args.idempotencyKey.length < 8 || args.idempotencyKey.length > 128) {
        return { ok: false, reason: "idempotencyKey must be a string between 8 and 128 characters." };
      }
    }
    if (!Number.isInteger(args.expectedVersion) || args.expectedVersion !== version) {
      return {
        ok: false,
        reason: `Version conflict: expectedVersion ${args.expectedVersion} does not match current version ${version}.`
      };
    }
    return { ok: true };
  }

  function prepareDsarWindow(args = {}) {
    const check = validateDsarSelection(args);
    if (!check.ok) return check;
    version += 1;
    pendingWindow = {
      jurisdiction: args.jurisdiction,
      right: args.right,
      openedAtVersion: version
    };
    return {
      ok: true,
      data: {
        originId: config.originId,
        windowMode: "company_origin_write_window",
        jurisdiction: args.jurisdiction,
        right: args.right,
        version,
        piiRequiredLocally: true,
        servicePromiseDays: config.servicePromiseDays ?? null,
        note: "Enter personal verification details only inside this company origin window. No personal data is returned to the assistant."
      }
    };
  }

  function preflightLocalDsar(args = {}) {
    const check = validateDsarSelection(args, { allowIdempotencyKey: true });
    if (!check.ok) return check;
    const receivedAt = nowIso();
    const claimedDueDate = typeof config.servicePromiseDays === "number"
      ? addDaysIsoDate(receivedAt, config.servicePromiseDays)
      : null;
    return {
      ok: true,
      data: {
        originId: config.originId,
        companyName: config.companyName,
        jurisdiction: args.jurisdiction,
        right: args.right,
        version,
        claimedDueDate,
        claimedDueDateLabel: claimedDueDate
          ? `${config.servicePromiseDays}-day company service promise (not a statutory deadline)`
          : "No separate company service promise; refer to StatuteClock for statutory deadlines."
      }
    };
  }

  async function submitLocalDsar(args = {}) {
    if (args && typeof args.idempotencyKey === "string" && receiptsByIdempotencyKey.has(args.idempotencyKey)) {
      const keyCheck = rejectExtraKeys(args, ["jurisdiction", "right", "expectedVersion", "idempotencyKey"]);
      if (!keyCheck.ok) return keyCheck;
      const piiCheck = assertNoPii(args, "dsarArguments");
      if (!piiCheck.ok) return piiCheck;
      const existing = receiptsByIdempotencyKey.get(args.idempotencyKey);
      if (existing.jurisdiction !== args.jurisdiction || existing.right !== args.right) {
        return {
          ok: false,
          reason: "Idempotency key was already used with a different jurisdiction or privacy right."
        };
      }
      return {
        ok: true,
        data: {
          ticketId: existing.agentReceipt.ticketId,
          dueDate: existing.agentReceipt.dueDate,
          sha256Receipt: existing.agentReceipt.sha256Receipt
        }
      };
    }
    if (submitInFlight) {
      return {
        ok: false,
        reason: "A local privacy request submission is already in progress. Wait for it to finish before retrying."
      };
    }
    const check = validateDsarSelection(args, { allowIdempotencyKey: true });
    if (!check.ok) return check;
    submitInFlight = true;
    const reservedVersion = version + 1;
    version = reservedVersion;
    try {
      const receivedAt = nowIso();
      const dueDate = typeof config.servicePromiseDays === "number"
        ? addDaysIsoDate(receivedAt, config.servicePromiseDays)
        : null;
      const ticketId = makeTicketId(config.ticketPrefix);
      const { agentReceipt, record } = await createReceiptRecord({
        ticketId,
        originId: config.originId,
        jurisdiction: args.jurisdiction,
        right: args.right,
        receivedAt,
        dueDate,
        policyVersion: config.policyVersion
      });
      saveTicket({
        ticketId, companyId: config.originId, jurisdiction: record.jurisdiction, right: record.right,
        status: "received", submittedAt: receivedAt, updatedAt: receivedAt, companyTargetDate: dueDate,
        extensionClaimed: false, extensionReason: null, sha256Receipt: agentReceipt.sha256Receipt
      });
      pendingWindow = null;
      submittedReceipts.unshift({ ...agentReceipt, record });
      if (typeof args.idempotencyKey === "string") {
        receiptsByIdempotencyKey.set(args.idempotencyKey, {
          jurisdiction: args.jurisdiction,
          right: args.right,
          agentReceipt
        });
      }
      return {
        ok: true,
        data: {
          ticketId: agentReceipt.ticketId,
          dueDate: agentReceipt.dueDate,
          sha256Receipt: agentReceipt.sha256Receipt
        }
      };
    } catch (err) {
      version = reservedVersion - 1;
      throw err;
    } finally {
      submitInFlight = false;
    }
  }

  async function callTool(name, args = {}) {
    switch (name) {
      case "get_privacy_profile":
        return getPrivacyProfile(args);
      case "get_data_categories":
        return getDataCategories(args);
      case "get_retention_policy":
        return getRetentionPolicy(args);
      case "get_dsar_status":
        return getDsarStatus(args);
      case "prepare_dsar_window":
      case "submit_dsar_window": // Compatibility for direct v1 kit callers.
        return prepareDsarWindow(args);
      case "submit_local_dsar":
        return submitLocalDsar(args);
      default:
        return { ok: false, reason: `Unknown tool: ${name}` };
    }
  }

  return {
    getState,
    getPrivacyProfile,
    getDataCategories,
    getRetentionPolicy,
    getDsarStatus,
    updateTicketStatus,
    prepareDsarWindow,
    submitDsarWindow: prepareDsarWindow,
    preflightLocalDsar,
    submitLocalDsar,
    callTool
  };
}

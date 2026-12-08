import {
  assertNoPii,
  clampPartnerField,
  VALID_JURISDICTIONS,
  VALID_RIGHTS
} from "./privacy-guard.mjs";
import { createReceiptRecord } from "./receipt.mjs";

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
    name: "submit_dsar_window",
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
  let ticketCounter = 0;
  let pendingWindow = null;
  let submitInFlight = false;
  const submittedReceipts = [];
  const receiptsByIdempotencyKey = new Map();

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
          deletionMethod: clampPartnerField(item.deletionMethod)
        }))
      }
    };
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

  function submitDsarWindow(args = {}) {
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
    const reservedCounter = ticketCounter + 1;
    version = reservedVersion;
    ticketCounter = reservedCounter;
    try {
      const receivedAt = nowIso();
      const dueDate = typeof config.servicePromiseDays === "number"
        ? addDaysIsoDate(receivedAt, config.servicePromiseDays)
        : null;
      const ticketId = `${config.ticketPrefix}-${String(reservedCounter).padStart(4, "0")}`;
      const { agentReceipt, record } = await createReceiptRecord({
        ticketId,
        originId: config.originId,
        jurisdiction: args.jurisdiction,
        right: args.right,
        receivedAt,
        dueDate,
        policyVersion: config.policyVersion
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
      ticketCounter = reservedCounter - 1;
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
      case "submit_dsar_window":
        return submitDsarWindow(args);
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
    submitDsarWindow,
    preflightLocalDsar,
    submitLocalDsar,
    callTool
  };
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  canonicalReceiptPayload,
  createReceiptRecord,
  toAgentReceipt,
  verifyReceiptHash
} from "../kits/privacy-agent/receipt.mjs";
import {
  assertNoPii,
  PARTNER_OUTPUT_MAX_CHARS,
  validateBoundedPartnerData
} from "../kits/privacy-agent/privacy-guard.mjs";
import {
  createCompanyWriteWindowResponder,
  createDeskWriteWindowController
} from "../kits/privacy-agent/write-window.mjs";
import {
  COMPANY_TOOLS,
  createCompanyPrivacyPeer
} from "../kits/privacy-agent/company-core.mjs";
import { calculateStatutoryDeadline } from "../sites/statuteclock/statute-clock.mjs";

import { NORTHSTAR_CONFIG, northstarPeer } from "../sites/northstar/northstar-peer.mjs";
import { VELOGRID_CONFIG, velogridPeer } from "../sites/velogrid/velogrid-peer.mjs";
import { registerActions as registerNorthstarLocal } from "../sites/northstar/site-actions.js";
import {
  BRIDGE_CALLER_ORIGINS as NORTHSTAR_BRIDGE_ORIGINS,
  registerActions as registerNorthstarBridge
} from "../sites/northstar/bridge/bridge-actions.js";
import { registerActions as registerVelogridLocal } from "../sites/velogrid/site-actions.js";
import {
  BRIDGE_CALLER_ORIGINS as VELOGRID_BRIDGE_ORIGINS,
  registerActions as registerVelogridBridge
} from "../sites/velogrid/bridge/bridge-actions.js";
import { keepTraceMetadata as keepNorthstarTrace } from "../sites/northstar/site.js";
import { keepTraceMetadata as keepVelogridTrace } from "../sites/velogrid/site.js";

const root = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");

test("canonical SHA-256 receipt is deterministic, verifiable, and strips transport/PII fields", async () => {
  const input = {
    ticketId: "NS-DSAR-0001",
    originId: "northstar",
    jurisdiction: "gdpr_eu",
    right: "access",
    receivedAt: "2026-12-06T12:00:00.000Z",
    dueDate: "2026-12-20",
    policyVersion: "northstar-privacy-2026.1"
  };

  const canonical = canonicalReceiptPayload(input);
  assert.equal(
    canonical,
    '{"dueDate":"2026-12-20","jurisdiction":"gdpr_eu","originId":"northstar","policyVersion":"northstar-privacy-2026.1","receivedAt":"2026-12-06T12:00:00.000Z","right":"access","ticketId":"NS-DSAR-0001"}'
  );

  const builtA = await createReceiptRecord(input);
  const builtB = await createReceiptRecord(input);
  assert.equal(builtA.agentReceipt.sha256Receipt, builtB.agentReceipt.sha256Receipt);
  assert.deepEqual(Object.keys(builtA.agentReceipt).sort(), ["dueDate", "sha256Receipt", "ticketId"]);
  assert.equal(await verifyReceiptHash(builtA.record, builtA.agentReceipt.sha256Receipt), true);
  assert.equal(await verifyReceiptHash({ ...builtA.record, dueDate: "2026-12-21" }, builtA.agentReceipt.sha256Receipt), false);

  const stripped = toAgentReceipt({
    type: "rm.receipt",
    nonce: "secret-nonce-value-123456",
    ...builtA.agentReceipt,
    extraField: "should-be-dropped"
  });
  assert.equal(stripped.ok, true);
  assert.deepEqual(stripped.data, builtA.agentReceipt);
});

test("zero-PII guard rejects personal data keys and patterns and bounds partner outputs", () => {
  assert.equal(assertNoPii({ jurisdiction: "gdpr_eu", right: "delete" }).ok, true);
  assert.equal(assertNoPii({ email: "alice@example.com" }).ok, false);
  assert.equal(assertNoPii({ note: "contact alice@example.com" }).ok, false);
  assert.equal(assertNoPii({ note: "+62 812-3456-7890" }).ok, false);
  assert.equal(assertNoPii({ note: "123-45-6789" }).ok, false);
  assert.equal(assertNoPii({ note: "3171010101900001" }).ok, false);

  const oversize = "x".repeat(PARTNER_OUTPUT_MAX_CHARS + 1);
  assert.equal(validateBoundedPartnerData({ summary: oversize }).ok, false);
  assert.equal(validateBoundedPartnerData(northstarPeer.getPrivacyProfile().data).ok, true);
  assert.equal(validateBoundedPartnerData(northstarPeer.getDataCategories().data).ok, true);
  assert.equal(validateBoundedPartnerData(northstarPeer.getRetentionPolicy().data).ok, true);
  assert.equal(validateBoundedPartnerData(velogridPeer.getPrivacyProfile().data).ok, true);
  assert.equal(validateBoundedPartnerData(velogridPeer.getDataCategories().data).ok, true);
  assert.equal(validateBoundedPartnerData(velogridPeer.getRetentionPolicy().data).ok, true);
});

test("company peer enforces expectedVersion, rejects PII, and distinguishes Northstar 14-day promise from VeloGrid null", async () => {
  const fixedNow = () => "2026-12-06T10:00:00.000Z";
  const ns = createCompanyPrivacyPeer({ ...NORTHSTAR_CONFIG, nowIso: fixedNow });
  const vg = createCompanyPrivacyPeer({ ...VELOGRID_CONFIG, nowIso: fixedNow });

  const stale = await ns.submitLocalDsar({ jurisdiction: "gdpr_eu", right: "access", expectedVersion: 99 });
  assert.equal(stale.ok, false);
  assert.match(stale.reason, /Version conflict/);
  assert.equal(ns.getState().version, 1);

  const piiAttempt = await ns.prepareDsarWindow({
    jurisdiction: "gdpr_eu",
    right: "delete",
    expectedVersion: 1,
    email: "user@example.com"
  });
  assert.equal(piiAttempt.ok, false);
  assert.equal(ns.getState().version, 1);

  const nsReceipt = await ns.submitLocalDsar({ jurisdiction: "gdpr_eu", right: "access", expectedVersion: 1 });
  assert.equal(nsReceipt.ok, true);
  assert.equal(nsReceipt.data.dueDate, "2026-12-20");
  assert.deepEqual(Object.keys(nsReceipt.data).sort(), ["dueDate", "sha256Receipt", "ticketId"]);
  assert.equal(ns.getState().version, 2);

  const vgReceipt = await vg.submitLocalDsar({ jurisdiction: "ccpa_ca", right: "delete", expectedVersion: 1 });
  assert.equal(vgReceipt.ok, true);
  assert.equal(vgReceipt.data.dueDate, null);
  assert.deepEqual(Object.keys(vgReceipt.data).sort(), ["dueDate", "sha256Receipt", "ticketId"]);
});

test("both preparation names leave the company request unsubmitted", async () => {
  for (const config of [NORTHSTAR_CONFIG, VELOGRID_CONFIG]) {
    const selection = { jurisdiction: "gdpr_eu", right: "access", expectedVersion: 1 };
    const peer = createCompanyPrivacyPeer({ ...config, ticketStorage: null });
    const legacyPeer = createCompanyPrivacyPeer({ ...config, ticketStorage: null });
    const prepared = await peer.callTool("prepare_dsar_window", selection);

    assert.equal(prepared.ok, true);
    assert.equal(prepared.data.ticketId, undefined);
    assert.equal(peer.getState().pendingWindow.right, selection.right);
    assert.deepEqual(peer.getState().receipts, []);
    assert.deepEqual(await legacyPeer.callTool("submit_dsar_window", selection), prepared);
    assert.deepEqual(legacyPeer.getState().receipts, []);
  }
});

test("write-window handshake verifies exact origin, source, single-use nonce, expiry, and unknown_outcome", async () => {
  let currentTime = 1_700_000_000_000;
  const deskOrigin = "https://rightsmesh-desk.vercel.app";
  const northstarOrigin = "https://iksanpolo.github.io";
  const fakeCompanyWindow = { id: "company-win" };
  const messagesToDesk = [];
  const fakeOpener = {
    postMessage(payload, targetOrigin) {
      messagesToDesk.push({ payload, targetOrigin });
    }
  };

  const desk = createDeskWriteWindowController({
    allowlistedOrigins: [northstarOrigin, "https://velogrid-privacy.vercel.app"],
    now: () => currentTime
  });

  const deniedOrigin = desk.beginRequest({
    companyOrigin: "https://evil.example",
    jurisdiction: "gdpr_eu",
    right: "delete"
  });
  assert.equal(deniedOrigin.ok, false);

  const started = desk.beginRequest({
    companyOrigin: northstarOrigin,
    jurisdiction: "gdpr_eu",
    right: "delete",
    windowRef: fakeCompanyWindow
  });
  assert.equal(started.ok, true);

  const peer = createCompanyPrivacyPeer({ ...NORTHSTAR_CONFIG, nowIso: () => "2026-12-06T12:00:00.000Z" });
  const responder = createCompanyWriteWindowResponder({
    configuredDeskOrigin: deskOrigin,
    submitHandler: async ({ jurisdiction, right }) => peer.submitLocalDsar({
      jurisdiction,
      right,
      expectedVersion: peer.getState().version
    })
  });

  // Wrong origin rejected on company side
  assert.equal(
    responder.acceptContext(
      { origin: "https://spoofed.example", source: fakeOpener, data: { type: "rm.context", nonce: started.data.nonce, jurisdiction: "gdpr_eu", right: "delete" } },
      fakeOpener
    ).ok,
    false
  );

  // Valid context accepted
  const accepted = responder.acceptContext(
    { origin: deskOrigin, source: fakeOpener, data: { type: "rm.context", nonce: started.data.nonce, jurisdiction: "gdpr_eu", right: "delete" } },
    fakeOpener
  );
  assert.equal(accepted.ok, true);

  // Requires explicit confirmation and local verification
  assert.equal((await responder.confirmAndSend({ localPiiProvided: true, confirmed: false })).ok, false);
  assert.equal((await responder.confirmAndSend({ localPiiProvided: false, confirmed: true })).ok, false);

  const sent = await responder.confirmAndSend({ localPiiProvided: true, confirmed: true });
  assert.equal(sent.ok, true);
  assert.equal(messagesToDesk.length, 1);
  assert.equal(messagesToDesk[0].targetOrigin, deskOrigin);

  // Wrong origin or wrong source ignored by Desk
  assert.equal(desk.handleMessage({ origin: "https://evil.example", source: fakeCompanyWindow, data: messagesToDesk[0].payload }).ignored, true);
  assert.equal(desk.handleMessage({ origin: northstarOrigin, source: { id: "other" }, data: messagesToDesk[0].payload }).ignored, true);

  // Exact origin + source + valid nonce accepted and stripped to 3 fields
  const received = desk.handleMessage({ origin: northstarOrigin, source: fakeCompanyWindow, data: messagesToDesk[0].payload });
  assert.equal(received.ok, true);
  assert.deepEqual(Object.keys(received.data).sort(), ["dueDate", "sha256Receipt", "ticketId"]);

  // Nonce replay rejected
  assert.equal(desk.handleMessage({ origin: northstarOrigin, source: fakeCompanyWindow, data: messagesToDesk[0].payload }).ignored, true);

  // Expired nonce and closed window reported as unknown_outcome
  const second = desk.beginRequest({ companyOrigin: northstarOrigin, jurisdiction: "uk_gdpr", right: "access", windowRef: fakeCompanyWindow });
  currentTime += 6 * 60 * 1000;
  assert.equal(desk.pendingCount(), 0);
  const closed = desk.resolveClosedOrTimedOut(second.data.nonce);
  assert.equal(closed.ok, false);
  assert.equal(closed.outcome, "unknown_outcome");
});

test("Northstar and VeloGrid bridges expose public reads with wildcard callerOrigins, exact-origin write window, and metadata-only traces", () => {
  for (const [label, regLocal, regBridge, origins, keepTrace, agentName] of [
    ["northstar", registerNorthstarLocal, registerNorthstarBridge, NORTHSTAR_BRIDGE_ORIGINS, keepNorthstarTrace, "northstar_privacy_assistant"],
    ["velogrid", registerVelogridLocal, registerVelogridBridge, VELOGRID_BRIDGE_ORIGINS, keepVelogridTrace, "velogrid_privacy_assistant"]
  ]) {
    const local = [];
    const bridge = [];
    regLocal({ register: item => local.push(item) });
    regBridge({ register: item => bridge.push(item) });

    assert.deepEqual(
      local.map(t => t.name).sort(),
      ["get_data_categories", "get_dsar_status", "get_privacy_profile", "get_retention_policy", "prepare_dsar_window", "submit_local_dsar", ...(label==="northstar"?["simulate_deletion","inspect_retention","issue_deletion_receipt"]:["simulate_consent","trace_data_flow","issue_consent_receipt"])].sort(),
      label
    );
    assert.deepEqual(
      bridge.map(t => t.name).sort(),
      ["get_data_categories", "get_dsar_status", "get_privacy_profile", "get_retention_policy", "submit_company_dsar"],
      label
    );
    const reads = bridge.filter(t => t.effect === "read");
    const writes = bridge.filter(t => t.effect !== "read");
    assert.equal(reads.length, 4, label);
    for (const read of reads) {
      assert.equal(read.availability, read.name === "get_dsar_status" ? "top-level" : "bridge", label);
      assert.deepEqual(read.callerOrigins, read.name === "get_dsar_status" ? ["https://rightsmesh-desk.vercel.app"] : ["*"], label);
    }
    assert.equal(writes.length, 1, label);
    assert.equal(writes[0].name, "submit_company_dsar", label);
    assert.equal(writes[0].effect, "irreversible", label);
    assert.equal(writes[0].confirmsInWindow, true, label);
    assert.deepEqual(writes[0].callerOrigins, ["https://rightsmesh-desk.vercel.app"], label);
    assert.ok(origins.every(o => o.startsWith("https://") && !o.includes("*")), label);

    const recorded = [];
    const trace = {
      start: (id, fields) => recorded.push({ method: "start", id, fields }),
      update: (id, fields) => recorded.push({ method: "update", id, fields }),
      end: (id, fields) => recorded.push({ method: "end", id, fields }),
      note: (id, fields) => recorded.push({ method: "note", id, fields })
    };
    keepTrace(trace);
    trace.start("t1", { agent: agentName, tool: "website_get_privacy_profile", input: "secret@example.com", output: "private text", status: "ok" });
    assert.deepEqual(recorded[0].fields, { status: "ok", agent: agentName, tool: "website_get_privacy_profile" });
  }
});

test("VeloGrid vercel.json sets strict CSP, exact frame-ancestors, nosniff, and no-referrer", () => {
  const vercel = JSON.parse(read("sites/velogrid/vercel.json"));
  const globalHeaders = vercel.headers.find(h => h.source === "/(.*)")?.headers || [];
  const byKey = Object.fromEntries(globalHeaders.map(h => [h.key, h.value]));
  assert.equal(byKey["X-Content-Type-Options"], "nosniff");
  assert.equal(byKey["Referrer-Policy"], "no-referrer");
  assert.match(byKey["Content-Security-Policy"], /frame-ancestors 'self' https:\/\/rightsmesh-desk\.vercel\.app/);
  assert.doesNotMatch(byKey["Content-Security-Policy"], /frame-ancestors[^;]*\*/);
});

test("Sprint 2 network instructions and tool schemas stay well within CALL_BUDGET (< 16000 chars)", () => {
  for (const path of [
    "sites/northstar/northstar_privacy.network.json",
    "sites/velogrid/velogrid_privacy.network.json"
  ]) {
    const net = JSON.parse(read(path));
    const serializedTools = JSON.stringify(COMPANY_TOOLS);
    const frontInstructions = net.tools[0].instructions;
    assert.ok(frontInstructions.length < 5000, `${path} instructions >= 5000`);
    assert.ok(frontInstructions.length + serializedTools.length < 16000, `${path} budget >= 16000`);
  }
});

test("Sprint 2 backlog: frozen 4x6 jurisdiction/right statutory matrix matches verified rules and explicit nulls", () => {
  const expectedSupport = {
    gdpr_eu: { access: true, correct: true, delete: true, portability: true, withdraw_consent: false, restrict_processing: true },
    ccpa_ca: { access: true, correct: true, delete: true, portability: false, withdraw_consent: false, restrict_processing: false },
    pdp_id: { access: true, correct: true, delete: false, portability: false, withdraw_consent: true, restrict_processing: true },
    uk_gdpr: { access: true, correct: true, delete: true, portability: true, withdraw_consent: false, restrict_processing: true }
  };

  for (const [jurisdiction, rightsMap] of Object.entries(expectedSupport)) {
    for (const [right, shouldHaveDate] of Object.entries(rightsMap)) {
      const payload = {
        jurisdiction,
        right,
        receivedAt: "2026-12-07T10:00:00Z",
        ...(jurisdiction === "gdpr_eu" ? { euHolidayDates: [] } : {}),
        ...(jurisdiction === "ccpa_ca" ? { receiptTimeZone: "America/Los_Angeles" } : {}),
        ...(jurisdiction === "uk_gdpr" ? { clockStartAt: "2026-12-07T10:00:00Z", ukHolidayRegion: "england-and-wales" } : {})
      };
      const res = calculateStatutoryDeadline(payload);
      assert.equal(res.ok, true, `${jurisdiction}/${right}`);
      if (shouldHaveDate) {
        assert.ok(res.data.dueDate !== null, `expected verified dueDate for ${jurisdiction}/${right}`);
      } else {
        assert.equal(res.data.dueDate, null, `expected explicit null dueDate for ${jurisdiction}/${right}`);
        assert.equal(res.data.dueAt, null, `expected explicit null dueAt for ${jurisdiction}/${right}`);
        assert.ok(typeof res.data.explanation === "string" && res.data.explanation.length > 0);
      }
    }
  }
});

test("G3-02 & G3-03 hardening: Northstar and VeloGrid forms fail closed without JS and omit name on local verifier", () => {
  for (const site of ["northstar", "velogrid"]) {
    const html = readFileSync(new URL(`../sites/${site}/index.html`, import.meta.url), "utf8");
    assert.match(html, /<form id="dsar-form" method="dialog">/, `${site} form must use method="dialog"`);
    assert.doesNotMatch(html, /id="local-verifier"[^>]*\bname=/, `${site} local-verifier must not have a name attribute`);
    assert.match(html, /<button type="submit" id="submit-btn" disabled>/, `${site} submit button must start disabled until JS handler attaches`);
    assert.match(html, /id="preflight-summary"/, `${site} form must include preflight summary element`);
  }
});

test("G3-04 hardening: concurrent confirmAndSend locks single-use nonce immediately before async submitHandler resolves", async () => {
  const opener = { messages: [], postMessage(msg, target) { this.messages.push({ msg, target }); } };
  let calls = 0;
  let releaseSubmit;
  const responder = createCompanyWriteWindowResponder({
    configuredDeskOrigin: "https://rightsmesh-desk.vercel.app",
    submitHandler: async () => {
      calls += 1;
      await new Promise(resolve => { releaseSubmit = resolve; });
      return { ok: true, data: { ticketId: "NS-DSAR-0099", dueDate: "2026-12-29", sha256Receipt: "a".repeat(64) } };
    }
  });
  const nonce = "b".repeat(48);
  const accepted = responder.acceptContext({
    origin: "https://rightsmesh-desk.vercel.app",
    source: opener,
    data: { type: "rm.context", nonce, jurisdiction: "gdpr_eu", right: "access" }
  }, opener);
  assert.equal(accepted.ok, true);

  const firstPromise = responder.confirmAndSend({ localPiiProvided: true, confirmed: true });
  const secondResult = await responder.confirmAndSend({ localPiiProvided: true, confirmed: true });
  assert.equal(secondResult.ok, false);
  assert.match(secondResult.reason, /No verified Desk write-window context/i);
  assert.equal(calls, 1);

  releaseSubmit();
  const firstResult = await firstPromise;
  assert.equal(firstResult.ok, true);
  assert.equal(opener.messages.length, 1);
});

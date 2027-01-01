import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  buildLocalMailtoDraft,
  createRightsMeshDesk,
  DESK_TOOLS,
  registerDeskLocalActions
} from "../sites/desk/desk-core.mjs";
import { keepTraceMetadata } from "../sites/desk/site.js";
import {
  assertNoPii,
  validateBoundedPartnerData
} from "../kits/privacy-agent/privacy-guard.mjs";
import {
  createCompanyWriteWindowResponder,
  createDeskWriteWindowController
} from "../kits/privacy-agent/write-window.mjs";
import { createCompanyPrivacyPeer } from "../kits/privacy-agent/company-core.mjs";

const root = new URL("../", import.meta.url);
const read = rel => readFileSync(new URL(rel, root), "utf8");

test("Changing the Desk selection during draft generation prevents a stale draft from being locked", async () => {
  const desk = createRightsMeshDesk();
  const drafting = desk.draftDsarLetter({ jurisdiction: "gdpr_eu", right: "access", expectedVersion: 1 });
  const selection = desk.setJurisdictionAndRight({ jurisdiction: "gdpr_eu", right: "delete", expectedVersion: 1 });
  assert.equal(selection.ok, true);
  assert.match((await drafting).reason, /Version conflict/);
  assert.equal(desk.getDeskState().data.activeDraft, null);
  const draft = await desk.draftDsarLetter({ jurisdiction: "gdpr_eu", right: "delete", expectedVersion: 2 });
  assert.equal(draft.data.right, "delete");
});

test("Sprint 3 Desk: 4 contract actions enforce expectedVersion, confirmedPreviewHash, 3-field receipt, and zero-PII boundary", async () => {
  const desk = createRightsMeshDesk({
    nowIso: () => "2026-12-08T10:00:00Z"
  });

  // Read action does not mutate version
  const initial = await desk.callTool("get_desk_state", {});
  assert.equal(initial.ok, true);
  assert.equal(initial.data.version, 1);
  assert.equal(initial.data.vaultCount, 0);

  // Extra keys rejected without mutating state
  assert.equal((await desk.callTool("get_desk_state", { extra: true })).ok, false);
  assert.equal((await desk.callTool("set_jurisdiction_and_right", { jurisdiction: "gdpr_eu", right: "delete", expectedVersion: 1, extra: "x" })).ok, false);
  assert.equal(desk.getDeskState().data.version, 1);

  // Stale expectedVersion rejected without mutating state
  assert.equal((await desk.callTool("set_jurisdiction_and_right", { jurisdiction: "pdp_id", right: "access", expectedVersion: 99 })).ok, false);
  assert.equal(desk.getDeskState().data.version, 1);

  // Valid set_jurisdiction_and_right advances version
  const setRes = await desk.callTool("set_jurisdiction_and_right", {
    jurisdiction: "gdpr_eu",
    right: "delete",
    expectedVersion: 1
  });
  assert.equal(setRes.ok, true);
  assert.equal(setRes.data.version, 2);

  // Lock fails before draft exists
  assert.equal(
    (await desk.callTool("lock_escalation_receipt", { expectedVersion: 2, confirmedPreviewHash: "a".repeat(64) })).ok,
    false
  );

  // Draft DSAR letter produces zero-PII template + 64-hex previewHash
  const draftRes = await desk.callTool("draft_dsar_letter", {
    jurisdiction: "gdpr_eu",
    right: "delete",
    expectedVersion: 2
  });
  assert.equal(draftRes.ok, true);
  assert.equal(draftRes.data.version, 3);
  assert.match(draftRes.data.previewHash, /^[a-f0-9]{64}$/);
  assert.match(draftRes.data.templateBody, /\[YOUR FULL NAME\]/);

  // Local mailto helper fills personal details locally without polluting Desk state
  const mailto = buildLocalMailtoDraft({
    templateSubject: draftRes.data.templateSubject,
    templateBody: draftRes.data.templateBody,
    recipientEmail: "dpo@northstar.example",
    requesterName: "Budi Santoso",
    requesterEmail: "budi@example.com",
    requesterAccountRef: "ACC-9988"
  });
  assert.match(mailto.mailtoHref, /^mailto:dpo%40northstar\.example\?subject=/);
  assert.match(mailto.filledBody, /Budi Santoso/);
  assert.doesNotMatch(JSON.stringify(desk.getDeskState()), /Budi Santoso|budi@example\.com|ACC-9988/);

  // Lock rejects mismatched confirmedPreviewHash without mutating version
  const badHash = await desk.callTool("lock_escalation_receipt", {
    expectedVersion: 3,
    confirmedPreviewHash: "0".repeat(64)
  });
  assert.equal(badHash.ok, false);
  assert.equal(desk.getDeskState().data.version, 3);

  // Lock succeeds with exact expectedVersion and confirmedPreviewHash -> exact 3-field receipt
  const locked = await desk.callTool("lock_escalation_receipt", {
    expectedVersion: 3,
    confirmedPreviewHash: draftRes.data.previewHash
  });
  assert.equal(locked.ok, true);
  assert.deepEqual(Object.keys(locked.data).sort(), ["dueDate", "sha256Receipt", "ticketId"]);
  assert.equal(locked.data.ticketId, "RM-ESC-0001");
  assert.equal(locked.data.dueDate, null);
  assert.match(locked.data.sha256Receipt, /^[a-f0-9]{64}$/);

  // Local SHA-256 verification succeeds and vault export contains no PII
  const verified = await desk.verifyVaultEntry("RM-ESC-0001");
  assert.equal(verified.ok, true);
  assert.equal(verified.data.verified, true);
  const exported = desk.exportNonPiiVaultBundle();
  assert.equal(exported.personalDataIncluded, false);
  assert.equal(exported.entries.length, 1);
  assert.equal(assertNoPii(exported).ok, true);
});

test("Sprint 3 S2-1 fix: Desk write window rejects receipt when windowRef is null until attached", () => {
  const northstarOrigin = "https://iksanpolo.github.io";
  const desk = createDeskWriteWindowController({
    allowlistedOrigins: [northstarOrigin]
  });
  const started = desk.beginRequest({
    companyOrigin: northstarOrigin,
    jurisdiction: "gdpr_eu",
    right: "access"
  });
  assert.equal(started.ok, true);

  const fakeWin = { id: "northstar-win" };
  const payload = {
    type: "rm.receipt",
    nonce: started.data.nonce,
    ticketId: "NS-DSAR-0001",
    dueDate: "2026-12-22",
    sha256Receipt: "a".repeat(64)
  };

  // Must ignore when windowRef is still null
  assert.equal(
    desk.handleMessage({ origin: northstarOrigin, source: fakeWin, data: payload }).ignored,
    true
  );

  // Attach windowRef -> wrong source still ignored, exact source accepted
  assert.equal(desk.attachWindowRef(started.data.nonce, fakeWin), true);
  assert.equal(
    desk.handleMessage({ origin: northstarOrigin, source: { id: "spoof" }, data: payload }).ignored,
    true
  );
  const accepted = desk.handleMessage({ origin: northstarOrigin, source: fakeWin, data: payload });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.data.ticketId, "NS-DSAR-0001");
});

test("Sprint 3 S2-2 fix: Company responder enforces own TTL, blocks replay, and blocks overwriting active context", async () => {
  const deskOrigin = "https://rightsmesh-desk.vercel.app";
  const fakeOpener = { postMessage() {} };
  let currentTime = 1_765_000_000_000;

  const responder = createCompanyWriteWindowResponder({
    configuredDeskOrigin: deskOrigin,
    now: () => currentTime,
    submitHandler: async () => ({
      ok: true,
      data: { ticketId: "NS-DSAR-0001", dueDate: "2026-12-22", sha256Receipt: "b".repeat(64) }
    })
  });

  const nonce1 = "11".repeat(24);
  const nonce2 = "22".repeat(24);

  // Accept first context
  const first = responder.acceptContext(
    { origin: deskOrigin, source: fakeOpener, data: { type: "rm.context", nonce: nonce1, jurisdiction: "gdpr_eu", right: "delete" } },
    fakeOpener
  );
  assert.equal(first.ok, true);

  // Overwriting an active unexpired context is rejected
  const overwrite = responder.acceptContext(
    { origin: deskOrigin, source: fakeOpener, data: { type: "rm.context", nonce: nonce2, jurisdiction: "uk_gdpr", right: "access" } },
    fakeOpener
  );
  assert.equal(overwrite.ok, false);

  // Expire context after 6 minutes -> confirmAndSend fails
  currentTime += 6 * 60 * 1000;
  const expiredSend = await responder.confirmAndSend({ localPiiProvided: true, confirmed: true });
  assert.equal(expiredSend.ok, false);
  assert.match(expiredSend.reason, /expired/i);

  // Replaying expired/consumed nonce1 is rejected
  const replay = responder.acceptContext(
    { origin: deskOrigin, source: fakeOpener, data: { type: "rm.context", nonce: nonce1, jurisdiction: "gdpr_eu", right: "delete" } },
    fakeOpener
  );
  assert.equal(replay.ok, false);

  // Fresh nonce2 succeeds once, then replay of nonce2 is rejected
  assert.equal(
    responder.acceptContext(
      { origin: deskOrigin, source: fakeOpener, data: { type: "rm.context", nonce: nonce2, jurisdiction: "gdpr_eu", right: "access" } },
      fakeOpener
    ).ok,
    true
  );
  assert.equal((await responder.confirmAndSend({ localPiiProvided: true, confirmed: true })).ok, true);
  assert.equal(
    responder.acceptContext(
      { origin: deskOrigin, source: fakeOpener, data: { type: "rm.context", nonce: nonce2, jurisdiction: "gdpr_eu", right: "access" } },
      fakeOpener
    ).ok,
    false
  );
});

test("Sprint 3 S3-1 fix: privacy-guard rejects numeric NIK/phone values while allowing safe small integers", () => {
  assert.equal(assertNoPii({ expectedVersion: 1, servicePromiseDays: 14 }).ok, true);
  assert.equal(assertNoPii({ ref: 3271012345678901 }).ok, false);
  assert.equal(assertNoPii({ ref: 628123456789 }).ok, false);
  assert.equal(validateBoundedPartnerData({ ref: 628123456789 }).ok, false);
});

test("Sprint 3 S3-2 & idempotencyKey: concurrent submitLocalDsar blocked and idempotencyKey deduplicates safely", async () => {
  const peer = createCompanyPrivacyPeer({
    originId: "northstar_cloud",
    companyName: "Northstar Cloud",
    policyVersion: "2026-12-06.v1",
    ticketPrefix: "NS-DSAR",
    servicePromiseDays: 14,
    servicePromiseNote: "14-day promise",
    retentionSummary: "30 days",
    nowIso: () => "2026-12-08T10:00:00Z"
  });

  // Concurrent calls with same expectedVersion: exactly 1 succeeds, 1 rejected
  const [r1, r2] = await Promise.all([
    peer.submitLocalDsar({ jurisdiction: "gdpr_eu", right: "delete", expectedVersion: 1, idempotencyKey: "idem-key-0001" }),
    peer.submitLocalDsar({ jurisdiction: "gdpr_eu", right: "delete", expectedVersion: 1, idempotencyKey: "idem-key-0002" })
  ]);
  assert.equal([r1.ok, r2.ok].filter(Boolean).length, 1);
  assert.equal(peer.getState().receipts.length, 1);

  const succeededKey = r1.ok ? "idem-key-0001" : "idem-key-0002";
  const firstReceipt = r1.ok ? r1.data : r2.data;

  // Retrying with same idempotencyKey + same selection returns exact existing receipt without duplicate ticket
  const retrySame = await peer.submitLocalDsar({
    jurisdiction: "gdpr_eu",
    right: "delete",
    expectedVersion: 1,
    idempotencyKey: succeededKey
  });
  assert.equal(retrySame.ok, true);
  assert.deepEqual(retrySame.data, firstReceipt);
  assert.equal(peer.getState().receipts.length, 1);

  // Reusing same idempotencyKey with different selection is rejected
  const retryMismatch = await peer.submitLocalDsar({
    jurisdiction: "ccpa_ca",
    right: "access",
    expectedVersion: 1,
    idempotencyKey: succeededKey
  });
  assert.equal(retryMismatch.ok, false);
  assert.match(retryMismatch.reason, /different/i);
});

test("Sprint 3 Desk: actions registry, metadata-only trace, strict CSP, and CALL_BUDGET (< 16000 chars)", () => {
  const registered = [];
  registerDeskLocalActions({ register: item => registered.push(item) });
  assert.deepEqual(
    registered.map(t => t.name).sort(),
    ["draft_dsar_letter", "get_desk_state", "lock_escalation_receipt", "set_jurisdiction_and_right"]
  );
  assert.ok(registered.every(t => typeof t.execute === "function"));

  const recorded = [];
  const trace = {
    start: (id, fields) => recorded.push({ method: "start", id, fields }),
    update: (id, fields) => recorded.push({ method: "update", id, fields }),
    end: (id, fields) => recorded.push({ method: "end", id, fields }),
    note: (id, fields) => recorded.push({ method: "note", id, fields })
  };
  keepTraceMetadata(trace);
  trace.start("t1", {
    agent: "rightsmesh_desk_assistant",
    tool: "website_draft_dsar_letter",
    input: "secret@example.com",
    output: "Budi Santoso",
    status: "ok"
  });
  assert.deepEqual(recorded[0].fields, {
    status: "ok",
    agent: "rightsmesh_desk_assistant",
    tool: "website_draft_dsar_letter"
  });

  const vercel = JSON.parse(read("sites/desk/vercel.json"));
  const globalHeaders = vercel.headers.find(h => h.source === "/(.*)")?.headers || [];
  const byKey = Object.fromEntries(globalHeaders.map(h => [h.key, h.value]));
  assert.equal(byKey["X-Content-Type-Options"], "nosniff");
  assert.equal(byKey["Referrer-Policy"], "no-referrer");
  assert.match(byKey["Content-Security-Policy"], /frame-ancestors 'self'/);
  assert.doesNotMatch(byKey["Content-Security-Policy"], /frame-ancestors[^;]*\*/);

  const net = JSON.parse(read("sites/desk/rightsmesh_desk.network.json"));
  const frontInstructions = net.tools[0].instructions;
  const serializedTools = JSON.stringify(DESK_TOOLS);
  assert.ok(frontInstructions.length < 5000);
  assert.ok(frontInstructions.length + serializedTools.length < 16000);
});

test("Desk bridge isolates preview from the read-only public overview with wildcard callerOrigins and zero PII", async () => {
  const { registerActions: registerBridgeActions } = await import("../sites/desk/bridge/bridge-actions.js");
  const { assertNoPii } = await import("../sites/desk/kit/privacy-guard.mjs");
  const registered = [];
  registerBridgeActions({ register: action => registered.push(action) });
  assert.equal(registered.length, 2);
  assert.deepEqual(registered[1].callerOrigins, ["https://statuteclock-peer.vercel.app"]);
  assert.equal(registered[1].availability, "top-level");
  assert.equal(registered[1].name, "review_draft_template");
  assert.equal(registered[1].effect, "write");
  assert.equal(registered[0].name, "get_desk_state");
  assert.equal(registered[0].effect, "read");
  assert.equal(registered[0].availability, "bridge");
  assert.deepEqual(registered[0].callerOrigins, ["*"]);

  const res = registered[0].execute({});
  assert.equal(res.ok, true);
  assert.equal(res.data.mode, "public-bridge-readonly");
  assert.equal(res.data.vaultCount, 0);
  assert.equal(res.data.hasActiveDraft, false);
  assert.equal(res.data.publicRetentionComparison.length, 6);
  assert.ok(res.data.limitations.length >= 4);
  assert.equal(assertNoPii(res, "deskBridge").ok, true);

  const bridgeManifest = JSON.parse(read("sites/desk/bridge/agent-manifest.json"));
  assert.equal(bridgeManifest.actions.module, "./bridge-actions.js");
  const vercel = JSON.parse(read("sites/desk/vercel.json"));
  const bridgeHeaders = vercel.headers.find(h => h.source === "/bridge/action-bridge.html")?.headers || [];
  const bridgeCsp = Object.fromEntries(bridgeHeaders.map(h => [h.key, h.value]))["Content-Security-Policy"] || "";
  assert.match(bridgeCsp, /frame-ancestors https:/);
});

test("Desk independent SHA-256 receipt verifier confirms valid receipts and catches 1-character tampering", async () => {
  const { verifyReceiptJsonPayload } = await import("../sites/desk/desk-core.mjs");
  const desk = createRightsMeshDesk({ nowIso: () => "2026-12-14T08:00:00.000Z" });
  const draft = await desk.draftDsarLetter({ jurisdiction: "gdpr_eu", right: "access", expectedVersion: 1 });
  assert.equal(draft.ok, true);
  const locked = await desk.lockEscalationReceipt({ expectedVersion: 2, confirmedPreviewHash: draft.data.previewHash });
  assert.equal(locked.ok, true);

  const loaded = desk.getReceiptForVerification(locked.data.ticketId);
  assert.equal(loaded.ok, true);
  const json = JSON.stringify(loaded.data.canonicalRecord);

  const valid = await verifyReceiptJsonPayload(json, loaded.data.sha256Receipt);
  assert.equal(valid.ok, true);
  assert.equal(valid.data.valid, true);

  const tampered = await verifyReceiptJsonPayload(json.replace("RM-ESC-0001", "RM-MOD-0001"), loaded.data.sha256Receipt);
  assert.equal(tampered.ok, true);
  assert.equal(tampered.data.valid, false);

  const badHash = await verifyReceiptJsonPayload(json, "not-a-hash");
  assert.equal(badHash.ok, false);
});

test("Cross-industry Desk local draft adds sector checklists and legal-retention caveats without PII", async () => {
  const { buildLocalMailtoDraft } = await import("../sites/desk/desk-core.mjs");
  const { VALID_INDUSTRIES } = await import("../kits/privacy-agent/industry-presets.mjs");
  assert.deepEqual(VALID_INDUSTRIES, ["saas", "adtech", "ecommerce", "fintech", "healthcare"]);

  const fintechDraft = buildLocalMailtoDraft({
    templateSubject: "Privacy Rights Request",
    templateBody: "Body\nNote: This draft is prepared for self-help.",
    industrySector: "fintech"
  });
  assert.match(fintechDraft.filledBody, /Fintech & Payments/);
  assert.match(fintechDraft.filledBody, /anti-money-laundering/i);

  const healthDraft = buildLocalMailtoDraft({
    templateSubject: "Privacy Rights Request",
    templateBody: "Body\nNote: This draft is prepared for self-help.",
    industrySector: "healthcare"
  });
  assert.match(healthDraft.filledBody, /Healthcare & Telemedicine/);
  assert.match(healthDraft.filledBody, /medical-record law/i);
});

test("init-company-peer CLI generates spec-compliant cross-industry starter peers", async () => {
  const { mkdtempSync, rmSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { generateCompanyPeer } = await import("../scripts/init-company-peer.mjs");

  const tempDir = mkdtempSync(join(tmpdir(), "rightsmesh-peer-"));
  try {
    const out = generateCompanyPeer({ industry: "fintech", outDir: tempDir, companyName: "Demo Pay Co" });
    assert.equal(out.industry, "fintech");
    const bridge = readFileSync(join(tempDir, "bridge/bridge-actions.js"), "utf8");
    assert.match(bridge, /callerOrigins:\s*\["\*"\]/);
    const manifest = JSON.parse(readFileSync(join(tempDir, "agent-manifest.json"), "utf8"));
    assert.deepEqual(manifest.allowed_peers, ["https://statuteclock-peer.vercel.app"]);
    const hocon = JSON.parse(readFileSync(join(tempDir, `${out.networkName}.hocon`), "utf8"));
    assert.match(hocon.commondefs.replacement_strings.grounding_rules, /anti-money-laundering/i);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

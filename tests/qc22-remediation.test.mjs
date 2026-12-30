import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import { resolveCompanyStatusTarget } from "../sites/desk/desk-vault-ui.js";
import { createRightsMeshDesk } from "../sites/desk/desk-core.mjs";
import { createReceiptRecord, verifyReceiptHash } from "../kits/privacy-agent/receipt.mjs";
import { Engine as DeskEngine } from "../sites/desk/runtime/engine.js";
import { Engine as StatuteClockEngine } from "../sites/statuteclock/runtime/engine.js";
import { Engine as NorthstarEngine } from "../sites/northstar/runtime/engine.js";
import { Engine as VelogridEngine } from "../sites/velogrid/runtime/engine.js";
import { guardChatInput as guardNorthstarChat } from "../sites/northstar/site.js";
import { guardChatInput as guardVelogridChat } from "../sites/velogrid/site.js";
import { guardChatInput as guardStatuteClockChat } from "../sites/statuteclock/site.js";
import { guardPeerCalls } from "../sites/desk/peer-consent.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("QC22 S2-1: status lookup URLs omit ticketId and company pages do not read checkTicket from URL query", () => {
  const nsTarget = resolveCompanyStatusTarget({
    companyId: "northstar",
    companyOrigin: "https://northstar-cloud-lake.vercel.app",
    ticketId: "NS-2026-00042",
    sourceLabel: "Northstar Cloud"
  });
  assert.ok(nsTarget?.liveUrl);
  const nsUrl = new URL(nsTarget.liveUrl);
  assert.equal(nsUrl.origin, "https://northstar-cloud-lake.vercel.app");
  assert.equal(nsUrl.search, "");
  assert.equal(nsUrl.searchParams.has("checkTicket"), false);
  assert.equal(nsTarget.liveUrl.includes("NS-2026-00042"), false);

  const vgTarget = resolveCompanyStatusTarget({
    companyId: "velogrid",
    companyOrigin: "https://velogrid-privacy.vercel.app",
    ticketId: "VG-2026-00099",
    sourceLabel: "VeloGrid AdTech"
  });
  assert.ok(vgTarget?.liveUrl);
  const vgUrl = new URL(vgTarget.liveUrl);
  assert.equal(vgUrl.origin, "https://velogrid-privacy.vercel.app");
  assert.equal(vgUrl.search, "");
  assert.equal(vgUrl.searchParams.has("checkTicket"), false);
  assert.equal(vgTarget.liveUrl.includes("VG-2026-00099"), false);

  const deskVaultUi = fs.readFileSync(path.join(rootDir, "sites/desk/desk-vault-ui.js"), "utf8");
  const nsApp = fs.readFileSync(path.join(rootDir, "sites/northstar/app.js"), "utf8");
  const vgApp = fs.readFileSync(path.join(rootDir, "sites/velogrid/app.js"), "utf8");
  assert.doesNotMatch(deskVaultUi, /checkTicket/);
  assert.doesNotMatch(deskVaultUi, /ticket ID only, zero PII/i);
  assert.doesNotMatch(nsApp, /checkTicket/);
  assert.doesNotMatch(vgApp, /checkTicket/);
});

test("QC22 S2-2: pre-migration Northstar receipts mark legacy lookup unavailable while keeping local SHA-256 verification intact", async () => {
  const legacyCases = [
    { companyId: "northstar", companyOrigin: "https://iksanpolo.github.io", ticketId: "NS-2026-00001", sourceLabel: "Northstar Cloud" },
    { companyId: "northstar", companyOrigin: null, ticketId: "NS-2026-00002", sourceLabel: "Northstar Cloud" },
    { ticketId: "NS-2026-00003", sourceLabel: "Northstar Cloud" }
  ];
  for (const item of legacyCases) {
    const target = resolveCompanyStatusTarget(item);
    assert.equal(target?.legacyUnavailable, true);
    assert.equal(target?.liveUrl, undefined);
    assert.equal(target?.manualUrl, undefined);
    assert.match(target?.message ?? "", /unavailable on the new Vercel site/i);
  }

  const created = await createReceiptRecord({
    ticketId: "NS-0007",
    originId: "northstar_legacy_ghpages",
    jurisdiction: "gdpr_eu",
    right: "delete",
    receivedAt: "2026-12-15T10:00:00.000Z",
    dueDate: "2026-12-29",
    policyVersion: "2026-12-01"
  });
  const desk = createRightsMeshDesk();
  const imported = desk.importCompanyReceipt(created.agentReceipt, {
    sourceLabel: "Northstar Cloud",
    caseContext: {
      companyId: "northstar",
      companyOrigin: "https://iksanpolo.github.io",
      jurisdiction: "gdpr_eu",
      right: "delete"
    }
  });
  assert.equal(imported.ok, true, imported.reason);
  const [savedEntry] = desk.getVaultEntries();
  assert.equal(savedEntry.ticketId, "NS-0007");
  assert.equal(savedEntry.companyOrigin, undefined);
  assert.equal(resolveCompanyStatusTarget(savedEntry)?.legacyUnavailable, true);
  assert.equal(await verifyReceiptHash(created.record, savedEntry.sha256Receipt), true);
});

test("QC22 S2-3: all four BYOK sites block synthetic PII on both initial turns and active-turn steer follow-ups before provider calls", async () => {
  const sites = [
    ["desk", DeskEngine, engine => guardPeerCalls(engine)],
    ["statuteclock", StatuteClockEngine, guardStatuteClockChat],
    ["northstar", NorthstarEngine, guardNorthstarChat],
    ["velogrid", VelogridEngine, guardVelogridChat]
  ];

  for (const [name, EngineClass, attachGuard] of sites) {
    const providerPayloads = [];
    const engine = new EngineClass({ originUrl: "https://example.test/" });
    let releaseTurn;
    const turnInFlight = new Promise(resolve => { releaseTurn = resolve; });
    engine.runTurn = async (userText, { _turnControl } = {}) => {
      providerPayloads.push({ stage: "initial", text: userText });
      await turnInFlight;
      const queuedSteers = _turnControl ? _turnControl.drain() : [];
      for (const s of queuedSteers) {
        providerPayloads.push({ stage: "steer", text: s.text });
      }
      return { text: "ok", refused: false };
    };
    attachGuard(engine);

    for (const piiPrompt of [
      "Please delete data for alice@example.test",
      "Call me at +62 812-3456-7890 about this request",
      "My NIK is 3201010101990001",
      "My name is John Doe, check my deadline"
    ]) {
      const blocked = await engine.runTurn(piiPrompt);
      assert.equal(blocked.refused, true, `${name} should refuse initial: ${piiPrompt}`);
      assert.match(blocked.text, /Personal data/, `${name} refusal message`);
    }
    assert.equal(providerPayloads.length, 0, `${name} must not call provider on refused initial prompts`);

    // Start an active non-PII turn via streamTurn and test active-turn steer() gating
    const stream = engine.streamTurn("Compare GDPR deletion deadline rules");
    await new Promise(resolve => setTimeout(resolve, 0));

    assert.equal(stream.steer("Actually use alice@example.test"), false, `${name} steer must reject email PII`);
    assert.equal(stream.steer("My phone is +62 812-3456-7890"), false, `${name} steer must reject phone PII`);
    assert.equal(stream.steer("My name is John Doe"), false, `${name} steer must reject name PII`);
    assert.equal(stream.steer("Also include UK GDPR rules"), true, `${name} steer should accept non-PII follow-up`);

    releaseTurn();
    for await (const _event of stream) { /* drain stream */ }

    assert.equal(providerPayloads.length, 2, `${name} provider should receive only non-PII initial + non-PII steer`);
    const serialized = JSON.stringify(providerPayloads);
    assert.equal(serialized.includes("alice@example.test"), false, `${name} refused email must never reach provider payload`);
    assert.equal(serialized.includes("812-3456-7890"), false, `${name} refused phone must never reach provider payload`);
    assert.equal(serialized.includes("John Doe"), false, `${name} refused name must never reach provider payload`);
    assert.equal(serialized.includes("Also include UK GDPR rules"), true, `${name} non-PII steer should reach provider`);
  }
});

test("QC22 S3-2: privacy-guard.mjs, runtime/engine.js, and runtime/ui.js are byte-for-byte identical across all four sites", () => {
  const groups = [
    [
      "kits/privacy-agent/privacy-guard.mjs",
      "sites/desk/kit/privacy-guard.mjs",
      "sites/northstar/kit/privacy-guard.mjs",
      "sites/velogrid/kit/privacy-guard.mjs",
      "sites/statuteclock/privacy-guard.mjs"
    ],
    [
      "sites/desk/runtime/engine.js",
      "sites/northstar/runtime/engine.js",
      "sites/velogrid/runtime/engine.js",
      "sites/statuteclock/runtime/engine.js"
    ],
    [
      "sites/desk/runtime/ui.js",
      "sites/northstar/runtime/ui.js",
      "sites/velogrid/runtime/ui.js",
      "sites/statuteclock/runtime/ui.js"
    ]
  ];
  for (const files of groups) {
    const hashes = files.map(rel => {
      const buf = fs.readFileSync(path.join(rootDir, rel));
      return [rel, crypto.createHash("sha256").update(buf).digest("hex")];
    });
    const expected = hashes[0][1];
    for (const [rel, hash] of hashes) {
      assert.equal(hash, expected, `${rel} drifted from ${files[0]}`);
    }
  }
});

test("PR #293 fail-closed consent: all four origins treat unknown or empty consent decisions as decline", async () => {
  const sites = ["desk", "northstar", "velogrid", "statuteclock"];
  for (const name of sites) {
    const { Engine } = await import(new URL(`../sites/${name}/runtime/engine.js`, import.meta.url).href);
    for (const badDecision of [undefined, null, "", "maybe", "yes", 123]) {
      const engine = new Engine();
      engine.onConsent = async () => badDecision;
      const result = await engine.requestConsent({ peerOrigin: "https://partner.example" });
      assert.equal(result, "decline", `${name} must treat ${String(badDecision)} as decline`);
    }
    const headlessEngine = new Engine();
    assert.equal(await headlessEngine.requestConsent({ peerOrigin: "https://partner.example" }), "decline", `${name} must decline when no consent hook is installed`);
    const allowEngine = new Engine();
    allowEngine.onConsent = async () => "allow";
    assert.equal(await allowEngine.requestConsent({ peerOrigin: "https://partner.example" }), "allow");
    const alwaysEngine = new Engine();
    alwaysEngine.onConsent = async () => "always";
    assert.equal(await alwaysEngine.requestConsent({ peerOrigin: "https://partner.example" }), "allow");
    alwaysEngine.onConsent = async () => "decline";
    assert.equal(await alwaysEngine.requestConsent({ peerOrigin: "https://partner.example" }), "allow");
  }
});

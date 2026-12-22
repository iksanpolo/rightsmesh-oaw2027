import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import { resolveCompanyStatusTarget } from "../sites/desk/desk-vault-ui.js";
import { createRightsMeshDesk } from "../sites/desk/desk-core.mjs";
import { createReceiptRecord, verifyReceiptHash } from "../kits/privacy-agent/receipt.mjs";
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

test("QC22 S2-3: all four BYOK sites block synthetic PII before calling the underlying model provider", async () => {
  const sites = [
    ["desk", engine => guardPeerCalls(engine)],
    ["statuteclock", guardStatuteClockChat],
    ["northstar", guardNorthstarChat],
    ["velogrid", guardVelogridChat]
  ];

  for (const [name, attachGuard] of sites) {
    let providerCalls = 0;
    const engine = {
      async runTurn(text) {
        providerCalls += 1;
        return { text: `ok:${text}`, refused: false };
      },
      async requestConsent() { return "decline"; },
      async resolveRemote() { throw new Error("unused"); }
    };
    attachGuard(engine);

    for (const piiPrompt of [
      "Please delete data for alice@example.test",
      "Call me at +62 812-3456-7890 about this request",
      "My NIK is 3201010101990001",
      "My name is John Doe, check my deadline"
    ]) {
      const blocked = await engine.runTurn(piiPrompt);
      assert.equal(blocked.refused, true, `${name} should refuse: ${piiPrompt}`);
      assert.match(blocked.text, /Personal data/, `${name} refusal message`);
    }
    assert.equal(providerCalls, 0, `${name} must not call provider when PII is detected`);

    const allowed = await engine.runTurn("Compare GDPR deletion deadline rules");
    assert.equal(allowed.refused, false, `${name} should allow non-PII query`);
    assert.equal(providerCalls, 1, `${name} should call provider once for non-PII query`);
  }
});

test("QC22 S3-2: privacy-guard.mjs is byte-for-byte identical across kit and all four sites", () => {
  const files = [
    "kits/privacy-agent/privacy-guard.mjs",
    "sites/desk/kit/privacy-guard.mjs",
    "sites/northstar/kit/privacy-guard.mjs",
    "sites/velogrid/kit/privacy-guard.mjs",
    "sites/statuteclock/privacy-guard.mjs"
  ];
  const hashes = files.map(rel => {
    const buf = fs.readFileSync(path.join(rootDir, rel));
    return [rel, crypto.createHash("sha256").update(buf).digest("hex")];
  });
  const expected = hashes[0][1];
  for (const [rel, hash] of hashes) {
    assert.equal(hash, expected, `${rel} drifted from kits/privacy-agent/privacy-guard.mjs`);
  }
});

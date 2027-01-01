import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as statuteClock from "../sites/statuteclock/statute-clock.mjs";
import { handleMcpMessage } from "../sites/statuteclock/api/mcp.mjs";
import { registerActions as registerLocalActions } from "../sites/statuteclock/site-actions.js";
import { registerActions as registerBridgeActions } from "../sites/statuteclock/bridge/bridge-actions.js";

const audit = input => statuteClock.auditStatutoryExtension(input);
const euCase = { jurisdiction: "gdpr_eu", right: "access", submittedAt: "2025-01-31T10:00:00Z", euHolidayDates: ["2025-04-28"] };

test("StatuteClock EU audit adds two months from the base date and rolls supplied holidays", () => {
  const result = audit({ ...euCase, companyClaimedDueDate: "2025-04-29" });
  assert.equal(result.ok, true);
  assert.equal(result.data.baseDueDate, "2025-02-28");
  assert.equal(result.data.maxExtendedDueDate, "2025-04-29");
  assert.equal(result.data.verdict, "within_statutory_extension");
  assert.equal(result.data.extensionPermitted, true);
  assert.equal(result.data.daysBeyondBase, 60);
  assert.equal(result.data.daysBeyondMax, 0);
  assert.match(result.data.articleCitation, /Article 12\(3\).*eur-lex\.europa\.eu/);
  assert.match(result.data.summary, /notice.*eligibility/i);
});

test("StatuteClock UK audit uses the verified start and rolls the ceiling by region", () => {
  const input = { jurisdiction: "uk_gdpr", right: "correct", submittedAt: "2026-05-01T10:00:00Z", clockStartAt: "2026-05-03T10:00:00Z", companyClaimedDueDate: "2026-08-04" };
  for (const [ukRegion, max, verdict] of [
    ["scotland", "2026-08-04", "within_statutory_extension"],
    ["england-and-wales", "2026-08-03", "exceeds_statutory_limit"]
  ]) {
    const result = audit({ ...input, ukRegion });
    assert.equal(result.ok, true);
    assert.equal(result.data.baseDueDate, "2026-06-03");
    assert.equal(result.data.maxExtendedDueDate, max);
    assert.equal(result.data.verdict, verdict);
    assert.match(result.data.articleCitation, /Article 12A\(3\).*legislation\.gov\.uk/);
  }
  // ICO 3-month original-start rule: Jan 31 -> Apr 30 (not May 5); Oct 7 -> Jan 7 (not Jan 11).
  const jan31 = audit({ jurisdiction: "uk_gdpr", right: "access", submittedAt: "2026-01-31T10:00:00Z", clockStartAt: "2026-01-31T10:00:00Z", ukRegion: "england-and-wales", companyClaimedDueDate: "2026-05-01" });
  assert.equal(jan31.ok, true);
  assert.equal(jan31.data.maxExtendedDueDate, "2026-04-30");
  assert.equal(jan31.data.verdict, "exceeds_statutory_limit");
  assert.equal(jan31.data.daysBeyondMax, 1);

  const oct7 = audit({ jurisdiction: "uk_gdpr", right: "access", submittedAt: "2026-10-07T10:00:00Z", clockStartAt: "2026-10-07T10:00:00Z", ukRegion: "england-and-wales", companyClaimedDueDate: "2027-01-08" });
  assert.equal(oct7.ok, true);
  assert.equal(oct7.data.maxExtendedDueDate, "2027-01-07");
  assert.equal(oct7.data.verdict, "exceeds_statutory_limit");
  assert.equal(oct7.data.daysBeyondMax, 1);
});

test("StatuteClock California audit adds 45 calendar days without a weekend roll", () => {
  const result = audit({ jurisdiction: "ccpa_ca", right: "delete", submittedAt: "2024-11-08T01:00:00Z", businessTimeZone: "America/Los_Angeles", companyClaimedDueDate: "2025-02-05" });
  assert.equal(result.ok, true);
  assert.equal(result.data.baseDueDate, "2024-12-21");
  assert.equal(result.data.maxExtendedDueDate, "2025-02-04");
  assert.equal(result.data.verdict, "exceeds_statutory_limit");
  assert.equal(result.data.daysBeyondBase, 46);
  assert.equal(result.data.daysBeyondMax, 1);
  assert.match(result.data.articleCitation, /1798\.130\(a\)\(2\).*11 CCR § 7021\(b\)/);
  assert.match(result.data.articleCitation, /leginfo\.legislature\.ca\.gov/);
  assert.match(result.data.articleCitation, /cppa\.ca\.gov/);
  const weekend = audit({ jurisdiction: "ccpa_ca", right: "access", submittedAt: "2024-12-02T09:00:00-08:00", businessTimeZone: "America/Los_Angeles", companyClaimedDueDate: "2025-03-02" });
  assert.equal(weekend.data.maxExtendedDueDate, "2025-03-01");
  assert.equal(weekend.data.verdict, "exceeds_statutory_limit");
});

const idCase = { jurisdiction: "pdp_id", right: "access", submittedAt: "2026-12-30T20:15:00+07:00" };

test("StatuteClock Indonesia audit preserves the 72-hour base date and compares days only", () => {
  const result = audit({ ...idCase, companyClaimedDueDate: "2027-01-03" });
  assert.equal(result.ok, true);
  assert.equal(result.data.extensionPermitted, false);
  assert.equal(result.data.baseDueDate, "2027-01-02");
  assert.equal(result.data.maxExtendedDueDate, "2027-01-02");
  assert.equal(result.data.verdict, "extension_not_permitted");
  assert.equal(result.data.daysBeyondBase, 1);
  assert.equal(result.data.daysBeyondMax, 1);
  assert.match(result.data.articleCitation, /Article 32\(2\).*peraturan\.bpk\.go\.id/);
  for (const companyClaimedDueDate of ["2027-01-01", "2027-01-02"]) {
    const { data } = audit({ ...idCase, companyClaimedDueDate });
    assert.equal(data.verdict, companyClaimedDueDate === data.baseDueDate ? "time_required" : "within_base_deadline");
    assert.equal(data.baseDueAt, "2027-01-02T20:15:00+07:00");
    assert.equal(data.daysBeyondBase, 0);
    assert.equal(data.daysBeyondMax, 0);
  }
});

test("StatuteClock cannot infer a ceiling when the existing base is unverifiable", () => {
  for (const input of [{ ...idCase, right: "delete" }, { ...euCase, euHolidayDates: undefined },
    { ...idCase, submittedAt: undefined }, { ...idCase, jurisdiction: "ccpa_ca" },
    { jurisdiction: "uk_gdpr", right: "access", submittedAt: "2026-01-01T09:00:00Z", ukRegion: "scotland" }]) {
    const result = audit({ ...input, companyClaimedDueDate: "2027-02-01" });
    assert.equal(result.ok, true);
    assert.equal(result.data.verdict, "unverifiable_base_deadline");
    assert.equal(result.data.baseDueDate, null);
    assert.equal(result.data.maxExtendedDueDate, null);
    assert.equal(result.data.extensionPermitted, null);
    assert.equal(result.data.daysBeyondBase, null);
    assert.equal(result.data.daysBeyondMax, null);
    assert.ok(result.data.reason);
    assert.ok(result.data.summary.includes(result.data.reason));
  }
});

test("StatuteClock rejects non-calendar claim dates without normalizing them", () => {
  for (const companyClaimedDueDate of ["2025-02-29", "2025-04-31", "2025-4-09", "2025-04-09T00:00:00Z", "2025-04-09\n", "0000-01-01", null]) {
    assert.deepEqual(audit({ ...euCase, companyClaimedDueDate }), { ok: false, reason: "companyClaimedDueDate_must_be_valid_yyyy_mm_dd" });
  }
  assert.deepEqual(audit({ ...idCase, right: "delete", companyClaimedDueDate: "not a date" }), { ok: false, reason: "companyClaimedDueDate_must_be_valid_yyyy_mm_dd" });
});

test("StatuteClock does not guess beyond the published UK holiday calendar", () => {
  const submittedAt = "2029-10-01T09:00:00Z";
  const result = audit({ jurisdiction: "uk_gdpr", right: "access", submittedAt, clockStartAt: submittedAt, ukRegion: "scotland", companyClaimedDueDate: "2030-01-02" });
  assert.deepEqual(result, { ok: false, reason: "extension_limit_outside_supported_calendar" });
});

const auditTool = "audit_statutory_extension";
const auditArgs = { ...idCase, companyClaimedDueDate: "2027-01-03" };
const auditRpc = (method, params) => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params: {
  _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} }, ...params
} });

test("StatuteClock MCP advertises the audit fourth and returns calculator results or validation errors", () => {
  const tool = auditRpc("tools/list").body.result.tools[3];
  assert.equal(tool?.name, auditTool);
  assert.deepEqual(tool.inputSchema.required, ["jurisdiction", "right", "submittedAt", "companyClaimedDueDate"]);
  const run = args => auditRpc("tools/call", { name: auditTool, arguments: args }).body.result;
  assert.deepEqual(run(auditArgs).structuredContent, audit(auditArgs));
  assert.equal(run(auditArgs).isError, false);
  assert.equal(run({ ...auditArgs, companyClaimedDueDate: "2027-02-29" }).isError, true);
});

test("StatuteClock makes the audit available to its assistant and public read-only bridge", async () => {
  const local = [], remote = [];
  const { ActionRegistry } = await import("../sites/statuteclock/runtime/actions.js");
  const registry = new ActionRegistry();
  const scope = { base: "https://statuteclock.test", network: "statute_clock" };
  registerLocalActions({ register: action => { registry.register(scope, action); local.push(action); } });
  registerBridgeActions({ register: action => { registry.register({ ...scope, network: "bridge" }, action); remote.push(action); } });
  const manifest = JSON.parse(await readFile(new URL("../sites/statuteclock/agent-manifest.json", import.meta.url), "utf8"));
  assert.ok(manifest.actions.agentTools.includes(auditTool));
  for (const catalog of [local, remote]) {
    const entry = catalog.find(action => action.name === auditTool);
    assert.equal(entry?.effect, "read");
    assert.deepEqual(entry.execute(auditArgs), audit(auditArgs));
  }
  const bridge = remote.find(action => action.name === auditTool);
  assert.equal(bridge.availability, "bridge");
  assert.deepEqual(bridge.callerOrigins, ["*"]);
  const hocon = await readFile(new URL("../sites/statuteclock/statute_clock.hocon", import.meta.url), "utf8");
  assert.match(hocon, /website_audit_statutory_extension/);
  assert.ok(hocon.length < 16_000);
});

test("StatuteClock page provides a labeled extension audit control and live result", async () => {
  const html = await readFile(new URL("../sites/statuteclock/index.html", import.meta.url), "utf8");
  assert.match(html, /<h2[^>]*>Audit a Company Extension Claim<\/h2>/);
  assert.match(html, /<label for="companyClaimedDueDate">/);
  assert.match(html, /<button[^>]*>Audit Extension Claim<\/button>/);
  assert.match(html, /id="extension-audit-result"[^>]*aria-live="polite"/);
});

for (const name of ["northstar", "velogrid"]) {
  test(`${name} tracks ticket status without changing the three-field receipt`, async () => {
    const peerModule = await import(`../sites/${name}/${name}-peer.mjs`);
    const peer = peerModule[`${name}Peer`];
    const args = { jurisdiction: "gdpr_eu", right: "access", expectedVersion: 1, idempotencyKey: "test-submission" };
    const { data: receipt } = await peer.submitLocalDsar(args);
    assert.deepEqual(Object.keys(receipt).sort(), ["dueDate", "sha256Receipt", "ticketId"]);
    const { ticketId, sha256Receipt } = receipt;
    const initial = peer.getDsarStatus({ ticketId });
    assert.deepEqual(initial, {
      ok: true, found: true, ticketId, companyId: name, jurisdiction: "gdpr_eu", right: "access",
      status: "received", submittedAt: peer.getState().receipts[0].record.receivedAt,
      updatedAt: initial.submittedAt, companyTargetDate: receipt.dueDate,
      extensionClaimed: false, extensionReason: null, sha256Receipt
    });
    assert.equal(receipt.dueDate === null, name === "velogrid");
    for (const status of ["verifying", "extension_claimed", "overdue", "fulfilled"]) {
      const extension = status === "extension_claimed" ? { extensionClaimed: true, extensionReason: "Complex request", companyTargetDate: "2027-03-01" } : {};
      assert.equal(peer.updateTicketStatus({ ticketId, status, ...extension }).ok, true);
      const current = peer.getDsarStatus({ ticketId });
      assert.equal(current.status, status);
      assert.equal(current.sha256Receipt, sha256Receipt);
      assert.ok(current.updatedAt >= current.submittedAt);
    }
    const final = peer.getDsarStatus({ ticketId });
    assert.equal(final.extensionClaimed, true);
    assert.equal(final.extensionReason, "Complex request");
    assert.equal(final.companyTargetDate, "2027-03-01");
    for (const input of [{ status: "other" }, { status: "verifying", extensionClaimed: "true" }, { status: "verifying", extensionReason: "person@example.com" }, { status: "verifying", companyTargetDate: "2027-02-29" }]) {
      assert.equal(peer.updateTicketStatus({ ticketId, ...input }).ok, false);
    }
    assert.deepEqual(peer.getDsarStatus({ ticketId }), final);
    assert.deepEqual((await peer.submitLocalDsar(args)).data, receipt);

    const local = [], bridge = [];
    const { ActionRegistry } = await import(`../sites/${name}/runtime/actions.js`);
    const registry = new ActionRegistry();
    const register = (network, catalog) => ({ register: action => {
      registry.register({ base: `https://${name}.test`, network }, action);
      catalog.push(action);
    } });
    (await import(`../sites/${name}/site-actions.js`)).registerActions(register("local", local));
    (await import(`../sites/${name}/bridge/bridge-actions.js`)).registerActions(register("bridge", bridge));
    for (const catalog of [local, bridge]) {
      const action = catalog.find(item => item.name === "get_dsar_status");
      assert.equal(action?.effect, "read");
      assert.deepEqual(await action.execute({ ticketId }), final);
      assert.ok(!catalog.some(item => item.name === "update_ticket_status"));
    }
    const statusBridge = bridge.find(item => item.name === "get_dsar_status");
    assert.deepEqual(statusBridge.callerOrigins, ["https://rightsmesh-desk.vercel.app"]);
    assert.equal(statusBridge.availability, "top-level", "remote lookup must use the company's first-party storage");
    const manifest = JSON.parse(await readFile(new URL(`../sites/${name}/agent-manifest.json`, import.meta.url), "utf8"));
    assert.ok(manifest.actions.agentTools.includes("get_dsar_status"));
    const hocon = await readFile(new URL(`../sites/${name}/${name}_privacy.hocon`, import.meta.url), "utf8");
    assert.match(hocon, /website_get_dsar_status/);
    assert.ok(hocon.length < 16_000);
  });

  test(`${name} refuses malformed and PII IDs and does not invent unknown tickets`, async () => {
    const { [`${name}Peer`]: peer, [`${name.toUpperCase()}_CONFIG`]: config } = await import(`../sites/${name}/${name}-peer.mjs`);
    const ticketId = `${config.ticketPrefix}-9999`;
    assert.deepEqual(peer.getDsarStatus({ ticketId }), {
      ok: true, found: false, ticketId, status: "not_found", message: "Ticket ID not found in this company peer local ledger."
    });
    assert.equal(peer.updateTicketStatus({ ticketId, status: "fulfilled" }).found, false);
    for (const badId of ["", null, 123, "person@example.com", `${config.ticketPrefix}-123-45-6789`, `${config.ticketPrefix}-1234567890123456`, `${ticketId}\n`]) {
      const result = peer.getDsarStatus({ ticketId: badId });
      assert.equal(result.ok, false);
      assert.ok(!Object.hasOwn(result, "ticketId"));
    }
  });

  test(`${name} shares its zero-PII ledger across peer instances with the same storage`, async () => {
    const { createCompanyPrivacyPeer } = await import(`../sites/${name}/kit/company-core.mjs`);
    const { [`${name.toUpperCase()}_CONFIG`]: config } = await import(`../sites/${name}/${name}-peer.mjs`);
    const storage = new Map();
    const ticketStorage = { setItem: (key, value) => storage.set(key, value), getItem: key => storage.get(key) ?? null };
    const submitter = createCompanyPrivacyPeer({ ...config, ticketStorage });
    const reader = createCompanyPrivacyPeer({ ...config, ticketStorage, nowIso: () => "2099-05-01T00:00:00Z" });
    const args = { jurisdiction: "ccpa_ca", right: "delete", expectedVersion: 1 };
    const first = (await submitter.submitLocalDsar(args)).data;
    const second = (await reader.submitLocalDsar(args)).data;
    assert.notEqual(first.ticketId, second.ticketId);
    assert.equal(reader.getDsarStatus({ ticketId: first.ticketId }).found, true);
    reader.updateTicketStatus({ ticketId: first.ticketId, status: "fulfilled" });
    assert.equal(submitter.getDsarStatus({ ticketId: first.ticketId }).updatedAt, "2099-05-01T00:00:00Z");
    assert.equal(submitter.getDsarStatus({ ticketId: first.ticketId }).status, "fulfilled");
  });
}

for (const industry of ["saas", "adtech", "ecommerce", "fintech", "healthcare"])
test(`generated ${industry} peer returns the same ticket status locally and through the bridge`, async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const { generateCompanyPeer } = await import("../scripts/init-company-peer.mjs");
  const outDir = await mkdtemp(join(tmpdir(), "rightsmesh-status-"));
  try {
    const { networkName } = generateCompanyPeer({ industry, outDir });
    const manifest = JSON.parse(await readFile(join(outDir, "agent-manifest.json"), "utf8"));
    assert.ok(manifest.actions.agentTools.includes("get_dsar_status"));
    const { registerActions } = await import(pathToFileURL(join(outDir, "bridge/bridge-actions.js")));
    const { peerInstance } = await import(pathToFileURL(join(outDir, "peer-config.mjs")));
    const local = [], bridge = [];
    (await import(pathToFileURL(join(outDir, "site-actions.js")))).registerActions({ register: action => local.push(action) });
    registerActions({ register: action => bridge.push(action) });
    const receipt = (await peerInstance.submitLocalDsar({ jurisdiction: "ccpa_ca", right: "access", expectedVersion: 1 })).data;
    for (const catalog of [local, bridge]) {
      const action = catalog.find(item => item.name === "get_dsar_status");
      assert.equal(action?.effect, "read");
      assert.equal((await action.execute({ ticketId: receipt.ticketId })).status, "received");
    }
    const statusBridge = bridge.find(item => item.name === "get_dsar_status");
    assert.deepEqual(statusBridge.callerOrigins, ["https://rightsmesh-desk.vercel.app"]);
    assert.equal(statusBridge.availability, "top-level", "remote lookup must use the company's first-party storage");
    assert.match(await readFile(join(outDir, `${networkName}.hocon`), "utf8"), /website_get_dsar_status/);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

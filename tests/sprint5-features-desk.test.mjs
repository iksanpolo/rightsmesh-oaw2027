import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../sites/desk/desk-core.mjs";

const now = "2026-12-16T10:00:00.000Z";
const makeDesk = () => core.createRightsMeshDesk({ nowIso: () => now });
const receipt = {
  ticketId: "NS-DSAR-0042", sha256Receipt: "a".repeat(64), dueDate: "2026-12-17",
  jurisdiction: "gdpr_eu", right: "access"
};

async function lock(desk, jurisdiction = "gdpr_eu", right = "access") {
  const draft = await desk.draftDsarLetter({ jurisdiction, right, expectedVersion: desk.getDeskState().data.version });
  const result = await desk.lockEscalationReceipt({ expectedVersion: draft.data.version, confirmedPreviewHash: draft.data.previewHash });
  assert.equal(result.ok, true);
  return result.data;
}

test("dossier uses statutory dates independently of company dates and includes receipt evidence", () => {
  const args = { receipt, statutoryDueDate: "2026-12-14", todayDate: "2026-12-16", notes: "No response received." };
  const result = makeDesk().buildEscalationDossier(args);
  assert.equal(result.ok, true);
  assert.equal(result.generatedAt, now);
  assert.equal(result.complianceStatus, "overdue");
  assert.equal(result.daysOverdue, 2);
  assert.equal(result.verificationBlock.sha256Receipt, receipt.sha256Receipt);
  assert.match(result.markdownReport, /Company target date: 2026-12-17/);
  assert.match(result.markdownReport, /No response received/);
  assert.equal(new URL(result.mailtoUrl).searchParams.get("body"), result.markdownReport);
  const onDue = makeDesk().buildEscalationDossier({ ...args, todayDate: args.statutoryDueDate });
  assert.equal(onDue.complianceStatus, "within_window");
  assert.equal(onDue.daysOverdue, 0);
  assert.equal(makeDesk().buildEscalationDossier({ receipt, todayDate: args.todayDate }).complianceStatus, "statutory_deadline_unverified");
});

test("dossier rejects invalid receipts, impossible dates and PII without echoing it", () => {
  for (const change of [{ receipt: {} }, { receipt: { ...receipt, sha256Receipt: "invalid" } }, { statutoryDueDate: "2026-02-30" }, { notes: "Write to someone@example.test" }, { notes: { fullName: "Example Person" } }]) {
    const result = core.buildEscalationDossier({ receipt, ...change });
    assert.equal(result.ok, false);
    assert.doesNotMatch(result.reason, /someone@example/);
  }
});

test("dossier selects the official authority and baseline per supported jurisdiction", () => {
  for (const jurisdiction of ["gdpr_eu", "uk_gdpr", "ccpa_ca", "pdp_id"]) {
    const result = core.buildEscalationDossier({ receipt: { ...receipt, jurisdiction } });
    assert.equal(result.ok, true);
    assert.equal(result.jurisdiction, jurisdiction);
    assert.match(result.authority.website, /^https:\/\//);
    assert.ok(result.authority.legalBasis && result.authority.baseDeadline);
  }
});

test("ticket status snapshots are local, ordered, and do not modify receipt hashes or agent state", async () => {
  const desk = makeDesk();
  const { ticketId, sha256Receipt } = await lock(desk);
  const before = desk.getDeskState().data;
  const snapshot = { ticketId, status: "extension_claimed", updatedAt: now, extensionClaimed: true, extensionReason: "High request volume.", companyTargetDate: "2027-01-03" };
  assert.equal(desk.recordTicketStatusSnapshot(snapshot).ok, true);
  assert.deepEqual(desk.getDeskState().data, before);
  assert.deepEqual(desk.getVaultEntries()[0].statusSnapshot, snapshot);
  assert.equal(desk.getVaultEntries()[0].sha256Receipt, sha256Receipt);
  assert.equal((await desk.verifyVaultEntry(ticketId)).data.verified, true);
  const cases = [{ status: "unknown" }, { extensionReason: "Contact test@example.test" }, { email: "redacted" }, { ticketId: "NO-SUCH-TICKET" }, { updatedAt: "2026-12-15T12:00:00Z" }, { updatedAt: "2026-02-30T00:00:00Z" }, { companyTargetDate: "2027-02-29" }, { extensionClaimed: false }];
  for (const variation of cases) assert.equal(desk.recordTicketStatusSnapshot({ ...snapshot, ...variation }).ok, false);
  assert.deepEqual(desk.getVaultEntries()[0].statusSnapshot, snapshot);
});

test("compliance badges distinguish an extension claim, expiry, fulfillment and missing statutory dates", () => {
  const badge = (status, statutoryDueDate) => core.evaluateReceiptCompliance({
    receipt: { ...receipt, statusSnapshot: { status } }, statutoryDueDate, todayDate: "2026-12-16"
  }).badge;
  assert.equal(badge("verifying", "2026-12-16"), "On Track");
  assert.equal(badge("received", null), "Unverified Deadline");
  assert.equal(badge("extension_claimed", "2026-12-20"), "Extension Claimed");
  assert.equal(badge("extension_claimed", "2026-12-15"), "Overdue");
  assert.equal(badge("fulfilled", "2026-12-15"), "Fulfilled");
  assert.equal(badge("overdue", null), "Unverified Deadline");
});

test("sweep bundles local drafts, tracks submissions and locks only against saved evidence", async () => {
  const desk = makeDesk();
  assert.equal(desk.getActiveSweep(), null);
  const sweep = desk.createCompanySweep({ jurisdiction: "ccpa_ca", right: "opt_out", companies: ["northstar", "velogrid", { companyName: "Example Payments Ltd", sector: "fintech" }] });
  assert.equal(sweep.ok, true);
  assert.equal(sweep.totalCount, 3);
  assert.equal(sweep.completedCount, 0);
  assert.deepEqual(sweep.companies.map(company => company.status), ["pending", "pending", "pending"]);
  assert.match(sweep.companies[2].draft.body, /KYC/);
  assert.match(sweep.companies[1].draft.body, /opt out of the sale or sharing/i);
  const step = (status, ticketId) => desk.updateSweepCompanyStatus({ sweepId: sweep.sweepId, companyId: "northstar", status, ticketId });
  assert.equal(step("drafted").completedCount, 0);
  assert.equal(step("submitted").completedCount, 1);
  assert.equal(step("locked", "NS-DSAR-0042").ok, false);
  assert.equal(desk.importCompanyReceipt(receipt).ok, true);
  assert.equal(step("locked", receipt.ticketId).completedCount, 1);
  assert.equal(step("pending").ok, false);
  assert.equal(desk.getActiveSweep().companies[0].ticketId, receipt.ticketId);
});

test("sweep rejects invalid companies, PII, duplicate entries and stale sweep IDs", () => {
  const desk = makeDesk();
  const base = { jurisdiction: "gdpr_eu", right: "deletion" };
  const first = desk.createCompanySweep(base);
  assert.equal(first.totalCount, 2);
  for (const companies of [[], ["northstar", "northstar"], [{ companyName: "test@example.test", sector: "saas" }], [{ companyName: "Example Ltd", sector: "unknown" }]]) {
    assert.equal(desk.createCompanySweep({ ...base, companies }).ok, false);
  }
  assert.equal(desk.getActiveSweep().sweepId, first.sweepId);
  assert.notEqual(desk.createCompanySweep(base).sweepId, first.sweepId);
  assert.equal(desk.updateSweepCompanyStatus({ sweepId: first.sweepId, companyId: "northstar", status: "drafted" }).ok, false);
});

test("retention highlights depend on the selected right and expose the longest stated period", () => {
  const results = ["deletion", "opt_out", "access", "rectification"].map(right => core.highlightRetentionRisks({ right }));
  assert.equal(new Set(results.map(result => result.highlighted.map(row => row.category).join("|"))).size, 4);
  for (const result of results) {
    assert.equal(result.longestRetention.days, 365);
    assert.ok(result.sensitiveCategories.some(row => row.category.includes("Audience Segments")));
  }
  assert.deepEqual(core.highlightRetentionRisks({ right: "delete" }), results[0]);
  assert.match(results[1].highlighted.find(row => row.category.includes("Preference Records")).reason, /proof/i);
});

test("vault export/import round-trips canonical receipts and snapshots, deduplicates by ticket, and avoids new ID collisions", async () => {
  const from = makeDesk();
  const original = await lock(from);
  from.recordTicketStatusSnapshot({ ticketId: original.ticketId, status: "received", updatedAt: now });
  const bundle = from.exportNonPiiVaultBundle({ includeEvidence: true });
  bundle.entries.push({ ...bundle.entries[0], sha256Receipt: "b".repeat(64) });
  const desk = makeDesk();
  assert.deepEqual(desk.importVaultJson(JSON.stringify(bundle)), { ok: true, importedCount: 1, skippedDuplicateCount: 1, totalCount: 1 });
  assert.deepEqual(desk.importVaultJson(JSON.stringify(bundle)), { ok: true, importedCount: 0, skippedDuplicateCount: 2, totalCount: 1 });
  assert.deepEqual(desk.getVaultEntries()[0].statusSnapshot, from.getVaultEntries()[0].statusSnapshot);
  assert.equal((await desk.verifyVaultEntry(original.ticketId)).data.verified, true);
  assert.equal((await lock(desk)).ticketId, "RM-ESC-0002");
});

test("legacy v1 bundles remain portable but cannot verify receipts without canonical JSON", async () => {
  const from = makeDesk();
  await lock(from);
  const desk = makeDesk();
  assert.equal(desk.importVaultJson(JSON.stringify(from.exportNonPiiVaultBundle())).ok, true);
  const result = await desk.verifyAllVaultReceipts();
  assert.equal(result.unverifiableCount, 1);
  assert.equal(result.tamperedCount, 0);
});

test("saved StatuteClock dates affect only local deadline evidence, not receipt integrity", async () => {
  const desk = makeDesk();
  const locked = await lock(desk, "pdp_id", "delete");
  const due = "2026-12-15";
  assert.equal(desk.setReceiptStatutoryDueDate({ ...locked, statutoryDueDate: "2026-02-30" }).ok, false);
  assert.equal(desk.setReceiptStatutoryDueDate({ ...locked, statutoryDueDate: due }).ok, true);
  const saved = desk.getVaultEntries()[0];
  const dossier = desk.buildEscalationDossier({ receipt: saved, todayDate: "2026-12-16" });
  assert.equal(dossier.ok, true);
  assert.equal(dossier.daysOverdue, 1);
  assert.equal(dossier.jurisdiction, "pdp_id");
  assert.equal(dossier.right, "delete");
  assert.match(dossier.markdownReport, /not proof of submission to a company/);
  assert.equal(saved.dueDate, null);
  assert.equal((await desk.verifyVaultEntry(locked.ticketId)).data.verified, true);
});

test("vault import atomically rejects corrupt JSON, unsafe keys, PII and malformed receipts", async () => {
  const desk = makeDesk();
  const donor = makeDesk();
  await lock(donor);
  const clean = donor.exportNonPiiVaultBundle({ includeEvidence: true });
  const [entry] = clean.entries;
  for (const raw of ["{broken", "{}", "[]", JSON.stringify({ ...clean, personalDataIncluded: true }), ...[
    { dueDate: "2026-02-30" }, { sha256Receipt: "bad" }, { sourceLabel: "test@example.test" },
    { customer_email: "redacted" }, { record: { ...entry.record, fullName: "Someone" } },
    JSON.parse('{"__proto__":{"polluted":true}}')
  ].map(change => JSON.stringify({ ...clean, entries: [entry, { ...entry, ...change }] }))]) {
    assert.equal(desk.importVaultJson(raw).ok, false);
    assert.equal(desk.getVaultEntries().length, 0);
  }
});

test("batch audit detects one-character canonical tampering and does not mislabel opaque receipts", async () => {
  const donor = makeDesk();
  await lock(donor);
  const tampered = await lock(donor);
  assert.equal(donor.importCompanyReceipt(receipt).ok, true);
  const bundle = donor.exportNonPiiVaultBundle({ includeEvidence: true });
  const edited = bundle.entries.find(item => item.ticketId === tampered.ticketId);
  edited.record.policyVersion = edited.record.policyVersion.replace(/1$/, "2");
  const desk = makeDesk();
  assert.equal(desk.importVaultJson(JSON.stringify(bundle)).ok, true);
  const audit = await desk.verifyAllVaultReceipts();
  assert.deepEqual([audit.ok, audit.total, audit.verifiedCount, audit.tamperedCount, audit.unverifiableCount], [true, 3, 1, 1, 1]);
  assert.equal(audit.results.find(item => item.ticketId === tampered.ticketId).verified, false);
  assert.equal(audit.results.find(item => item.ticketId === receipt.ticketId).verified, null);
});

test("zero-PII guard rejects personal names across dossier notes, sweep, extensionReason, and vault import without echoing", async () => {
  const desk = makeDesk();
  const locked = await lock(desk, "gdpr_eu", "access");
  const syntheticName = "Budi Santoso";

  const dossier = desk.buildEscalationDossier({ receipt: locked, notes: `Submitted by ${syntheticName}` });
  assert.equal(dossier.ok, false);
  assert.doesNotMatch(dossier.reason, /Budi Santoso/);

  const sweep = desk.createCompanySweep({ jurisdiction: "gdpr_eu", right: "access", companies: [{ label: syntheticName, industry: "saas" }] });
  assert.equal(sweep.ok, false);
  assert.doesNotMatch(sweep.reason, /Budi Santoso/);

  const statusRes = desk.recordTicketStatusSnapshot({
    ticketId: locked.ticketId, status: "extension_claimed", updatedAt: now,
    extensionClaimed: true, extensionReason: `Assigned to ${syntheticName}`
  });
  assert.equal(statusRes.ok, false);
  assert.doesNotMatch(statusRes.reason, /Budi Santoso/);

  const exported = desk.exportNonPiiVaultBundle({ includeEvidence: true });
  exported.entries[0].sourceLabel = `Receipt for ${syntheticName}`;
  const imported = makeDesk().importVaultJson(JSON.stringify(exported));
  assert.equal(imported.ok, false);
  assert.doesNotMatch(imported.reason, /Budi Santoso/);
});

test("zero-PII guard rejects lowercase, accented, and Indonesian personal names and blocks not_found from overwriting fulfilled status", async () => {
  const desk = makeDesk();
  const locked = await lock(desk, "gdpr_eu", "access");

  for (const sample of ["budi santoso", "nama saya budi santoso", "josé garcía", "Renée Müller"]) {
    const dossier = desk.buildEscalationDossier({ receipt: locked, notes: sample });
    assert.equal(dossier.ok, false, `dossier should reject: ${sample}`);
    assert.doesNotMatch(dossier.reason, /budi|garc|mull/i);
  }

  assert.equal(desk.recordTicketStatusSnapshot({
    ticketId: locked.ticketId, status: "fulfilled", updatedAt: "2026-12-16T10:05:00.000Z"
  }).ok, true);
  const miss = desk.recordTicketStatusSnapshot({
    ticketId: locked.ticketId, status: "not_found", updatedAt: "2026-12-16T10:10:00.000Z"
  });
  assert.equal(miss.ok, false);
  assert.equal(desk.getVaultEntries()[0].statusSnapshot.status, "fulfilled");
});

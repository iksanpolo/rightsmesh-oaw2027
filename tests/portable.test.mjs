import test from "node:test";
import assert from "node:assert/strict";
import {createRightsMeshDesk} from "../sites/desk/desk-core.mjs";
import {encryptVault, readVault, receiptCounts, MAX_PORTABLE_BYTES} from "../sites/desk/portable.mjs";

const password = "sample vault test only";
const desk = createRightsMeshDesk();
const draft = await desk.draftDsarLetter({jurisdiction:"gdpr_eu", right:"access", expectedVersion:desk.getDeskState().data.version});
const receipt = await desk.lockEscalationReceipt({expectedVersion:draft.data.version, confirmedPreviewHash:draft.data.previewHash});
assert.ok(receipt.ok);
const bundle = desk.exportNonPiiVaultBundle({includeEvidence:true});
const encrypted = await encryptVault(bundle,password);

test("encrypted portable file conceals ticket details and restores verifiable records", async () => {
  assert.doesNotMatch(encrypted,/RM-ESC|gdpr_eu|ticketId|personalDataIncluded|sample vault/);
  assert.notEqual(encrypted, await encryptVault(bundle,password));
  const output = await readVault(encrypted,password);
  assert.deepEqual(JSON.parse(output),bundle);
  const restored = createRightsMeshDesk();
  assert.ok(restored.importVaultJson(output).ok);
  assert.equal((await restored.verifyVaultEntry(receipt.data.ticketId)).data.verified,true);
});
test("wrong password, changed ciphertext, invalid version and oversized inputs are rejected", async () => {
  await assert.rejects(encryptVault(bundle,"short"));
  await assert.rejects(readVault(encrypted,password+"x"));
  const changed = JSON.parse(encrypted);
  const data = changed.encrypted[3];
  changed.encrypted[3] = (data[0] === "A" ? "B" : "A") + data.slice(1);
  await assert.rejects(readVault(JSON.stringify(changed),password));
  changed.schema = "unknown";
  await assert.rejects(readVault(JSON.stringify(changed),password,()=>true));
  await assert.rejects(readVault(" ".repeat(MAX_PORTABLE_BYTES+1),password));
});
test("older plain files require approval and counts include no metadata", async () => {
  const raw = JSON.stringify(bundle);
  assert.equal(await readVault(raw,""),null);
  assert.equal(await readVault(raw,"",()=>true),raw);
  assert.deepEqual(receiptCounts(bundle.entries),{receipts:1,withRecord:1,withStatus:0});
  await assert.rejects(readVault('{"receipts":1}',"",()=>true));
});

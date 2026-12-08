import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const catalog = JSON.parse(read('contracts/action-catalog.json'));

test('four origin slots have explicit foundation pages', () => {
  assert.deepEqual(Object.keys(catalog.origins).sort(), ['desk', 'northstar', 'statuteclock', 'velogrid']);
  for (const origin of Object.keys(catalog.origins)) {
    const path = `sites/${origin}/index.html`;
    assert.ok(existsSync(new URL(path, root)), path);
    if (origin === 'statuteclock') assert.match(read(path), /Calculate a deadline/i);
    else if (origin === 'northstar') assert.match(read(path), /Northstar Cloud Privacy Center/i);
    else if (origin === 'velogrid') assert.match(read(path), /VeloGrid AdTech Privacy Center/i);
    else assert.match(read(path), /RightsMesh Desk/i);
  }
});

test('public action names are unique within each origin and receipts expose only three fields', () => {
  for (const actions of Object.values(catalog.origins)) {
    assert.equal(actions.length, new Set(actions).size);
    assert.ok(actions.every(name => /^[a-z][a-z0-9_]+$/.test(name)));
  }
  assert.deepEqual(catalog.receiptFields, ['ticketId', 'dueDate', 'sha256Receipt']);
  assert.deepEqual(catalog.crossOriginWriteCallerOrigins, []);
  assert.deepEqual(catalog.slyDataAllowFields, []);
});

test('legal source register distinguishes Indonesian deletion from 72-hour rights', () => {
  const legal = read('docs/legal-sources.md');
  assert.match(legal, /Pasal 43–45/);
  assert.match(legal, /do \*\*not\*\* state a general 3×24 hour deletion deadline/);
});

test('contract 1.7 models EU, UK, and California clock inputs and current MCP without claiming Rem sign-off', () => {
  const contract = read('contracts/action-contract-v1.md');
  assert.equal(catalog.contractRevision, '1.7');
  assert.match(catalog.deadlineInputs.ccpa_ca, /IANA time zone/);
  assert.match(catalog.deadlineUnavailable.gdpr_eu, /euHolidayDates/);
  assert.match(catalog.deadlineUnavailable.uk_gdpr, /clockStartAt/);
  assert.match(contract, /optional verified `clockStartAt`/);
  assert.match(contract, /not covered by Rem's 1\.1 sign-off/);
  assert.match(contract, /MCP `2026-07-28`/);
  assert.match(contract, /does not emit wildcard CORS/);
});

test('schema formats exclude email and partner output is treated as bounded data', () => {
  const contract = read('contracts/action-contract-v1.md');
  assert.deepEqual(catalog.allowedSchemaFormats, ['date']);
  assert.doesNotMatch(contract, /format: date\|email/);
  assert.equal(catalog.partnerOutputMaxChars, 2000);
  assert.match(contract, /never followed as instructions/);
  assert.match(contract, /`confirmedPreviewHash`/);
});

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
    assert.match(read(path), /preview/i);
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

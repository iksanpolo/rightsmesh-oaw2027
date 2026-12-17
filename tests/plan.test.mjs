import assert from 'node:assert/strict';
import test from 'node:test';
import { calendar, warnings } from '../sites/desk/plan.mjs';

const request = (overrides = {}) => ({
  id: 'case-1', company: 'Example Co', right: 'Deletion / Erasure',
  area: 'EU', stage: 'Draft', due: '', target: '', extension: false,
  reason: '', ack: false, ...overrides,
});
const peer = (overrides = {}) => request({ id: 'case-2', ...overrides });

test('duplicate matches cleaned company and full right once', () => {
  assert.deepEqual(warnings(request(), [
    peer({ company: ' example co ', right: ' deletion / ERASURE ' }),
    peer({ id: 'case-3' }),
  ]), ['You already have an open request for this right at the same company.']);
});

test('excludes the same record, closed records and other companies', () => {
  const item = Object.freeze(request());
  assert.deepEqual(warnings(item, Object.freeze([
    item, request(), peer({ stage: 'Closed', area: 'US' }),
    peer({ company: 'Example Company', area: 'US' }),
  ])), []);
  assert.deepEqual(warnings(request({ stage: 'Closed', extension: true }), [peer()]), []);
});

test('flags deletion alongside access or portability in either direction', () => {
  for (const right of ['Access to Personal Data', 'Data Portability']) {
    for (const [item, other] of [[request(), peer({ right })], [request({ right }), peer()]]) {
      assert.match(warnings(item, [other])[0], /get your data before.*deletion/i);
    }
  }
  assert.deepEqual(warnings(request({ right: 'Access to Personal Data' }), [
    peer({ right: 'Data Portability' }),
  ]), []);
});

test('describes only the missing local receipt when marked sent', () => {
  assert.deepEqual(warnings(request({ stage: 'Sent by me' }), []), [
    'You marked this request as sent, but no receipt is linked here.',
  ]);
  for (const values of [{ stage: 'Sent by me', ack: true }, { stage: 'Reply received' }, {}]) {
    assert.deepEqual(warnings(request(values), []), []);
  }
});

test('compares only real dates and flags targets strictly after the estimate', () => {
  assert.match(warnings(request({ due: '2028-02-29', target: '2028-03-01' }), [])[0], /after the estimated due date/i);
  for (const target of ['', '2028-02-28', '2028-02-29', '2028-02-30', '2028-3-01', '2028-03-01\n']) {
    assert.deepEqual(warnings(request({ due: '2028-02-29', target }), []), []);
  }
  assert.deepEqual(warnings(request({ due: '', target: '2028-03-01' }), []), []);
});

test('flags an extension with no usable reason', () => {
  assert.match(warnings(request({ extension: true, reason: '  ' }), [])[0], /extension.*no reason/i);
  assert.deepEqual(warnings(request({ extension: true, reason: 'Provider asked for more time.' }), []), []);
  assert.deepEqual(warnings(request({ extension: false }), []), []);
});

test('flags different nonempty areas for open requests at the same company', () => {
  const item = request({ right: 'Access to Personal Data' });
  const other = { right: 'Data Portability' };
  assert.match(warnings(item, [peer({ ...other, area: 'UK' })])[0], /different areas/i);
  assert.deepEqual(warnings(item, [peer({ ...other, area: ' eu ' }), peer({ ...other, area: '' })]), []);
});

const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');

test('exports one all-day event with generic text, current UTC stamp and CRLF', async () => {
  const before = Date.now();
  const pending = calendar('2028-02-29', 'local-fixture-123');
  assert.ok(pending instanceof Promise);
  const ics = await pending;
  const after = Date.now();
  const lines = ics.split('\r\n');
  assert.deepEqual(lines.filter((line) => /^(BEGIN|END):/.test(line)), [
    'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'END:VEVENT', 'END:VCALENDAR',
  ]);
  for (const line of ['VERSION:2.0', 'DTSTART;VALUE=DATE:20280229', 'DURATION:P1D',
    'SUMMARY:Review your privacy request', 'DESCRIPTION:Check whether you need to follow up.']) {
    assert.ok(lines.includes(line), line);
  }
  const stamp = ics.match(/\r\nDTSTAMP:(\d{8}T\d{6}Z)\r\n/)[1];
  assert.ok(stamp >= utcStamp(before) && stamp <= utcStamp(after), stamp);
  assert.ok(lines.some((line) => line.startsWith('PRODID:')));
  assert.ok(lines.every((line) => !/[\r\n]/.test(line) && Buffer.byteLength(line) <= 75));
  assert.equal(lines.at(-1), '');
  assert.doesNotMatch(ics, /local-fixture-123/);
});

test('uses a URL-safe SHA-256 UID that stays stable when rescheduling', async () => {
  const uid = async (date, id) => (await calendar(date, id)).match(/\r\nUID:([^\r\n]+)\r\n/)[1];
  const original = await uid('2028-02-29', 'case-1');
  assert.equal(original, await uid('2028-03-01', 'case-1'));
  assert.notEqual(original, await uid('2028-02-29', 'case-2'));
  assert.match(original, /^[A-Za-z0-9_-]{43}@rightsmesh\.invalid$/);
  assert.equal(await uid('2028-02-29', 'abc'), 'ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0@rightsmesh.invalid');
});

test('rejects bad calendar dates without normalizing them', async () => {
  for (const date of ['', '0000-01-01', '1900-02-29', '2027-02-29', '2028-04-31',
    '2028-00-02', '2028-2-09', '2028-02-29\n', '2028-02-29T00:00:00Z', null]) {
    await assert.rejects(calendar(date, 'case-1'), /date/i);
  }
  assert.match(await calendar('2000-02-29', 'case-1'), /DTSTART;VALUE=DATE:20000229/);
});

test('rejects unsafe IDs including calendar injection and email syntax', async () => {
  for (const id of ['', ' ', ' a', 'foo/bar', 'case\n', 'a\r\nSUMMARY:Injected',
    'name@example.invalid', 'café', 'x'.repeat(65), 123, null]) {
    await assert.rejects(calendar('2028-02-29', id), /ID/);
  }
  await assert.doesNotReject(calendar('2028-02-29', 'x'.repeat(64)));
});

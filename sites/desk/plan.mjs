const clean = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const deletion = 'deletion / erasure';
const isCopyRight = (right) => right === 'access to personal data' || right === 'data portability';

function validDate(value) {
  return typeof value === 'string' && value.length === 10 &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') &&
    new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value;
}

export function warnings(item, all) {
  if (item.stage === 'Closed') return [];
  const company = clean(item.company);
  const right = clean(item.right);
  const area = clean(item.area);
  const peers = all.filter((other) => other !== item && other.id !== item.id &&
    other.stage !== 'Closed' && company && clean(other.company) === company);
  const result = [];

  if (right && peers.some((other) => clean(other.right) === right)) {
    result.push('You already have an open request for this right at the same company.');
  }
  if (peers.some((other) => {
    const otherRight = clean(other.right);
    return (right === deletion && isCopyRight(otherRight)) ||
      (otherRight === deletion && isCopyRight(right));
  })) {
    result.push('Ask to get your data before deletion. You have both requests open at this company.');
  }
  if (item.stage === 'Sent by me' && !item.ack && !item.proof) {
    result.push('You marked this request as sent, but no receipt is linked here.');
  }
  if (validDate(item.target) && validDate(item.due) && item.target > item.due) {
    result.push('The company’s target date is after the estimated due date.');
  }
  const hasExtension = typeof item.extension === 'string' ? clean(item.extension) : item.extension;
  if (hasExtension && !clean(item.reason)) {
    result.push('You recorded an extension but gave no reason.');
  }
  if (area && peers.some((other) => clean(other.area) && clean(other.area) !== area)) {
    result.push('Open requests at this company list different areas. Check which law applies to each request.');
  }
  return result;
}

export async function calendar(date, id) {
  if (!validDate(date)) throw new RangeError('Use a valid date in YYYY-MM-DD format.');
  if (typeof id !== 'string' || id.length < 1 || id.length > 64 || /[^A-Za-z0-9_-]/.test(id)) {
    throw new TypeError('Use an opaque local ID with 1 to 64 ASCII letters, digits, underscores, or hyphens.');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  const uid = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RightsMesh//Request Reminder//EN',
    'BEGIN:VEVENT',
    `UID:${uid}@rightsmesh.invalid`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${date.replaceAll('-', '')}`,
    'DURATION:P1D',
    'SUMMARY:Review your privacy request',
    'DESCRIPTION:Check whether you need to follow up.',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

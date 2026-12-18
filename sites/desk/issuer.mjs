// Only reviewed bindings belong here. Never load trust from a receipt, manifest,
// form or snapshot. Remove retired keys and mark compromised ones revoked.
const approvedKeys = Object.freeze([]);

export function matchesIssuer(item, keys, now = Date.now()) {
  const proof = item.proof;
  if (!proof || item.demo || !item.policyOrigin || !item.origin ||
      proof.data.requestId !== item.id || proof.data.issuer !== item.origin ||
      !/^[A-Za-z0-9+/]{43}=$/.test(proof.fingerprint)) return false;
  const received = Date.parse(proof.data.received);
  return keys.some(k => k.revoked === false && k.company === item.company &&
    k.policyOrigin === item.policyOrigin && k.issuer === item.origin &&
    k.fingerprint === proof.fingerprint && Date.parse(k.from) <= received &&
    received <= now && now < Date.parse(k.until));
}

// Called only after signature verification on link or snapshot restore.
export function receiptState(item) {
  const ack = matchesIssuer(item, approvedKeys);
  return {...item, ack, issuerNote: ack
    ? "Signature matches a reviewed issuer key. This confirms receipt only."
    : "Signature matches the supplied key. Company identity is unconfirmed."};
}

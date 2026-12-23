# RightsMesh Desk | Local security review follow-up

17 December 2026 · Base 93c71e9 · Local candidate only

- Portable receipt backups use AES-GCM and a separate password derivation context. Full records use the v2 schema without a blanket personal-data assertion. Legacy v1 files still require validation and explicit approval on file import. A counts-only export excludes identifiers. Plain summaries, individual receipts and printouts remain sensitive. Keep downloads and clipboard copies private.
- Receipt checks bind the signature to the supplied key. A reviewed company, policy origin, issuer, fingerprint and valid time window are required for issuer recognition. No company keys are approved. Never add a key based only on an uploaded file. Confirm ownership and authorization independently, record the source, set validity dates and review revocations before releasing changes. Legacy proofs remain unconfirmed. An acknowledgment cannot establish fulfillment.
- Lock Desk tabs clears open Desk work across updated same-origin tabs in the same browser profile. Replacing a saved snapshot locks other sessions using the previous snapshot. Deleting it clears open Desk work. Save changes first. Older clients need a reload. Chat provider settings, downloads and clipboard contents are separate.
- Fail-closed partner consent (aligned with Open Agentic Web PR #293): across all four origins (`Desk`, `StatuteClock`, `Northstar`, `VeloGrid`), `runtime/engine.js` `requestConsent()` and site consent wrappers treat any unknown, empty, or missing consent decision as `"decline"` rather than allowing the cross-origin call.

## Verification

Node 22, npm test, 130 passed with no failures or skips. Local browser tests with synthetic cases covered two real tabs, both cleared on manual lock, then delete disabled restore. A separate same-origin two-frame check covered replacement, restore, delete and an in-memory encrypted file round trip through the UI. No real company credentials or personal data were used. Rem reviewed the revised source and copy on 18 December. In two same-origin browser frames with both operations queued, only one save succeeded and a delete followed by a stale save left storage empty. Web Locks are required for saving and deletion. Production testing remains outstanding.

# RightsMesh action contract v1 — implementation baseline

Status: **Nino implementation revision 1.7, 3 December 2026; Rem's final audit/sign-off covers revision 1.1 only.** Revision 1.2 adds a UK GDPR clock-start input; revision 1.3 pins MCP 2026-07-28 stateless requests and exact-origin HTTP validation; revision 1.4 requires the California business receipt time zone and discloses the day-zero counting convention pending legal review. Revision 1.5 documents the California base-date interpretation and adds UK local-date and working-day handling. Revision 1.6 adds EU working-day handling based on a confirmed holiday list. Revision 1.7 counts California’s local receipt date as day one for a conservative estimate, corrects MCP error envelopes, and restricts StatuteClock diagnostic logs to metadata. This revision is pending Rem’s sign-off. Changes require a contract revision and tests.

## Common envelope

- Every tool returns `{ok: true, data}` or `{ok: false, reason}`. A refusal changes no state. Thrown errors mean unknown outcome and are never reported as success.
- Read actions never mutate state. Write actions check `expectedVersion` against current state before applying one change. Irreversible actions have a read-only preflight and a user-facing review of exact details.
- Every input object has `additionalProperties: false`. The runtime accepts only `type`, `properties`, `required`, `additionalProperties: false`, `items`, `enum`, `minimum`, `maximum`, `minLength`, `maxLength`, `minItems`, `maxItems`, `format: date`, `title`, `description`, `default`, and `x-*`; nesting at most 8. `pattern` and schema composition keywords are excluded. Business validation stays in code.
- Model call budget is **characters**, not tokens: serialized system instructions plus all tool definitions under 16,000 characters. Each agent's instructions stay under 5,000 characters. The number is measured at each actual model call. `sly_data` is denied by default and no field is allowed across origin without an explicit, reviewed name.
- Jurisdiction enum: `gdpr_eu`, `ccpa_ca`, `pdp_id`, `uk_gdpr`. Right enum: `access`, `correct`, `delete`, `portability`, `withdraw_consent`, `restrict_processing`. A jurisdiction/right pair with no verified rule returns `dueDate: null`, `dueAt: null` and an `explanation`; it never falls back to another right's deadline.
- **UK GDPR:** Article 12A starts from the latest relevant event (request, requested identity information, or fee). Revision 1.2 adds optional `clockStartAt`; without a verified value at or after `receivedAt`, the tool returns null. The result also requires the applicable bank-holiday region and a covered year (2026–2029). StatuteClock uses UK local time and moves a weekend or bank-holiday result to the next working day. Revision 1.2 is not covered by Rem's 1.1 sign-off.
- Partner tool output (`get_privacy_profile`, `get_data_categories`, `get_retention_policy`) is untrusted **data**: it is length-limited to 2,000 characters per field, shown or summarized as data, and never followed as instructions.
- No name, email, phone, postal address, national identifier, date of birth, or raw request text goes into partner tool arguments, consent previews, chat logs, receipt payloads, or URLs. Consent card shows at most 140 characters but the full request is sent if the user accepts; therefore the **full** partner request must pass the same privacy check.

## Public actions by origin

| Origin | Action | Effect | Input |
| --- | --- | --- | --- |
| Desk | `get_desk_state` | read | empty object |
| Desk | `set_jurisdiction_and_right` | write | `jurisdiction`, `right`, `expectedVersion` |
| Desk | `draft_dsar_letter` | write (local draft only) | `jurisdiction`, `right`, `expectedVersion`; personal details remain in local form |
| Desk | `lock_escalation_receipt` | irreversible | `expectedVersion`, `confirmedPreviewHash` (hash of the exact local preview the user confirmed) |
| StatuteClock | `list_jurisdictions` | read | empty object |
| StatuteClock | `calculate_statutory_deadline` | read | `jurisdiction`, `right`, `receivedAt` (ISO 8601 timestamp with explicit offset; validated in code), `euHolidayDates` (required for an EU date, with an empty list meaning the applicable calendar has no relevant holidays), optional verified `clockStartAt` and `ukHolidayRegion` (both required for a UK GDPR date), and `receiptTimeZone` (IANA business receipt zone; required for California CCPA). California uses the business's local receipt date as day one and shows a conservative day-45 estimate under 11 CCR § 7021(b). Case-specific adjustments and the applicability of general time-computation provisions require separate review. Output: `{dueDate, dueAt, kind: "statutory", sourceId, explanation}`; `dueDate`/`dueAt` may be `null` |
| StatuteClock | `get_escalation_authority` | read | `jurisdiction` |
| Northstar/VeloGrid | `get_privacy_profile` | read | empty object |
| Northstar/VeloGrid | `submit_local_dsar` | irreversible, local origin only | PII entered directly in company-origin window after confirmation |
| Northstar/VeloGrid | `get_data_categories`, `get_retention_policy` | cross-origin read | empty object |
| Northstar/VeloGrid | `prepare_dsar_window` | write (local preparation only) | `jurisdiction`, `right`, `expectedVersion`; no PII |

The shared kit still accepts `submit_dsar_window` through its direct API for existing callers. The published tool is `website_prepare_dsar_window`.

Each partner write names one exact origin in `callerOrigins`. Desk may open the company windows and StatuteClock review. Only StatuteClock may open the isolated Desk preview. [Review the field and direction matrix](../docs/peer-integration.md). Cross-origin reads can use `"*"` only if they reveal exactly the public page's data **and the origin owner has recorded approval**. `/mcp` is read-only and currently pins MCP `2026-07-28`: each request carries protocol version and client capabilities in `_meta`; Streamable HTTP requests must match the protocol-version and method headers, with the name header for `tools/call`. `server/discover` advertises supported versions and capabilities. The HTTP handler validates `Origin` against the four configured project origins and does not emit wildcard CORS.

## Write window and receipt

1. Desk generates a cryptographically random, single-use nonce, opens an exact allowlisted HTTPS company origin, and retains the nonce only for that pending request. The nonce expires after five minutes and is removed on successful use, window close, or timeout.
2. The company window accepts context only when `event.origin` equals the configured Desk origin and `event.source` is its opener. It then takes personal details **inside that origin**. It shows a review and obtains confirmation before submission.
3. The window sends `postMessage({type:"rm.receipt", nonce, ticketId, dueDate, sha256Receipt}, exactDeskOrigin)`. Desk accepts only the expected `event.origin`, window source, nonce, type, and valid field formats. It ignores all other messages. A closed window or timeout without an accepted receipt is reported as **unknown outcome**, never success.
4. The agent receives **exactly** `{ticketId, dueDate, sha256Receipt}`. The transport fields `type` and `nonce` are removed. No personal detail or hash derived from personal details appears in the receipt.
5. `sha256Receipt` hashes a documented canonical record of non-PII fields: `ticketId`, `originId`, `jurisdiction`, `right`, `receivedAt`, `dueDate`, and `policyVersion`. Canonicalization must be identical on both sides and tested against fixed vectors. A hash is a tamper indicator, not identity verification or a secrecy guarantee. Desk does not receive `originId`, `receivedAt` or `policyVersion`, so in v1 only the company can verify the hash later; Desk stores it as an opaque value.
6. Receipt `dueDate` is the **company's claimed** response date (for Northstar, its 14-day service promise). The UI always takes the statutory deadline from StatuteClock and labels the two separately.
7. On **unknown outcome**, the UI tells the user to check for an existing ticket before resubmitting, to avoid duplicate requests.

`dueDate` is either an ISO calendar date or `null`. For hour-based rules, the calculator also returns an exact `dueAt` timestamp with offset; the UI must show the time and zone. If only a calendar date is known for a 72-hour rule, the UI must label any 00:00 local-time calculation as a conservative estimate, not an exact statutory deadline. A date exists only when a sourced rule or an explicit company service promise applies to that specific right. If no deadline is established, the UI must say so; it must not fabricate a date. For Northstar's planned 14-day service promise, the product must clearly distinguish it from the statutory deadline.

## Gate requirements

G1: real actions, generated networks, schema lint, budget measurement, and tests pass. G2: all four HTTPS origins are live and cross-origin, CORS, consent, and zero-key flows pass. G3: Rem reviews law, specification, PII and prompt-injection behavior on the live preview. G4: user-facing language and confirmation flow are reviewed. The foundation tests do not satisfy these gates.

## Revision backlog (from Rem final audit, 2 Dec 2026; not blocking)

- S2: freeze a 4×6 jurisdiction/right matrix of verified rules with tests (e.g. GDPR `withdraw_consent`, PDP `delete`, CCPA `portability`).
- Done in 1.2 (pending Rem audit): add `clockStartAt` for UK GDPR Article 12A with tests.
- Done in 1.2 (pending Rem audit): re-verify current 11 CCR § 7021 text at CPPA before showing CCPA dates.
- Covered in 1.6: calendar-month, month-end, weekend, and public-holiday test vectors for EU dates.
- S3: idempotency key for irreversible company submissions.

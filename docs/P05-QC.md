# RightsMesh Desk | P0.5 local review

17 December 2026 · English interface · Node 22.23.5 · Local build only

Run `npm test` from the project root. For a preview run `python3 -m http.server 8175 --bind 127.0.0.1 --directory sites/desk` and visit http://127.0.0.1:8175/. Use made-up details for practice.

## What changed

The starting page now says “Write a request, keep the reply and plan your next step. You decide what to send.” The former technical introduction is gone. The activity log uses short descriptions and omits letter contents. Its last 40 entries stay in the tab. It covers instrumented Desk actions and partner lookups, not every browser network request.

## Checks

The full local suite passed 120 of 120 checks. No skipped tests. The package includes the Node test output. Browser checks used a desktop viewport and mobile emulation, not physical devices.

| Feature | Evidence |
|---|---|
| Guided practice | Stepped through the two-company scenario, checked a sample signature and changed a ticket number. The changed ticket failed verification. The other two scenarios are guided examples. |
| Case passport | Copied two companies from a sweep. Downloaded the text summary and checked both practice labels. The file is plain text. |
| Conflict checks | Opened access and deletion requests for one company. Saw the warning before sending. Tested an extension without a reason. Automated tests cover duplicate requests, mismatched regions, late targets and missing receipts. |
| Calendar | Downloaded an all-day event for 1 January 2027. Checked the UTC creation time and absence of raw case details. No automatic alerts. Calendar app imports remain untested. |
| Signed receipts | Used a synthetic public key and ticket. Linked a matching signature, saved and reopened an encrypted snapshot. Tested mismatched keys, altered fields and wrong IDs. |
| Activity | Checked local and external action descriptions. Automated test checks that partner messages stay out of the log. |
| Discovery | Read public service lists from Northstar, VeloGrid and StatuteClock. Tested rejection of malformed and oversized responses. |
| Manual connection | Added VeloGrid by HTTPS URL, checked for changes, confirmed the entry and selected it in the guide. New sites can supply public descriptions and links only. No code execution, automated submission or new chat permissions. |

## Retest results

An old tab could unlock a snapshot replaced or deleted elsewhere. Desk now compares storage before decryption and before loading records. Both two-tab tests returned zero records. Already unlocked tabs keep their working copy until closed or reloaded.

Linking a receipt used to change the status. After the fix, linking a matching ticket left Draft selected. The downloaded summary distinguishes a user-entered status from a signature check. Both changes had a second source review.

## For providers

Use an independently published public P-256 JWK and a separate JSON receipt containing exactly issuer, requestId, ticket, received and signature. The issuer must match the expected HTTPS origin. The request ID comes from Check a signed receipt. Use an opaque ticket of 1 to 80 letters, digits, underscores or hyphens. Use an ISO UTC timestamp with milliseconds. Sign the UTF-8 JSON array ["RightsMesh-v1",issuer,requestId,ticket,received] using ECDSA P-256 with SHA-256. Encode the raw 64-byte signature as standard Base64. See sites/desk/passport.mjs and tests/passport.test.mjs.

The issuer must support this format. A match verifies only the signed fields against the supplied key. Confirm the key independently. No real company issued a receipt during testing. The directory does not certify ownership. No production deployment, external case submission or third-party security audit was performed.

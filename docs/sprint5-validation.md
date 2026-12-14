# Sprint 5 community validation

The production baseline was [Sprint 4 RC1](https://github.com/iksanpolo/rightsmesh-oaw2027/commit/bedc77a2aa5addea4ac3c7d2c0eda4714f6a958f). The candidate updates `links.json` for Desk, Northstar and VeloGrid. Their networks already use full peer URLs. StatuteClock already uses the expected metadata format.

## Production checks on 14 December 2026 (UTC)

| Site | Agent Atlas | TrustDesk | Gatehouse |
| --- | --- | --- | --- |
| RightsMesh Desk | [98/100](https://agent-atlas-phi.vercel.app/api/check?url=https%3A%2F%2Frightsmesh-desk.vercel.app%2F), one metadata warning | 17 pass, 1 fail | 13/14, clean scan |
| StatuteClock | [100/100](https://agent-atlas-phi.vercel.app/api/check?url=https%3A%2F%2Fstatuteclock-peer.vercel.app%2F), no warning | 17 pass, 1 fail | 13/14, clean scan |
| Northstar Cloud | [98/100](https://agent-atlas-phi.vercel.app/api/check?url=https%3A%2F%2Fiksanpolo.github.io%2Frightsmesh-oaw2027%2F), one metadata warning | 17 pass, 1 fail | 13/14, clean scan |
| VeloGrid AdTech | [98/100](https://agent-atlas-phi.vercel.app/api/check?url=https%3A%2F%2Fvelogrid-privacy.vercel.app%2F), one metadata warning | 17 pass, 1 fail | 13/14, one low scan note |

- Atlas reported zero failures at all four production URLs. The three warnings concern the shape of `links.json`. Recheck those sites after publishing the candidate. [Upstream metadata template](https://github.com/cognizant-ai-labs/agentic-web/blob/main/skills/agentify-website/templates/links.json)
- TrustDesk searches the top-level action module for quoted action names. RightsMesh registers actions through imports. The local browser registered all advertised actions across the four networks, and the dry run below observed them in use. Preserve TrustDesk's reported failure alongside that runtime evidence. [TrustDesk implementation](https://github.com/GHEA12/trustdesk/blob/main/checks.js#L281-L306)
- Gatehouse flags the single-agent layout on all four networks. Its VeloGrid scan also flags a sample query that role-plays a visitor offering an email address to ask for a guaranteed deletion date. The query exercises a refusal. [Gatehouse](https://zuhairhalawa.github.io/gatehouse/)

## Local candidate checks

All 54 Node tests passed. All four generated network bundles matched their sources, and the three deployed copies in the repository matched the privacy-agent kit byte for byte. The Desk build checker still warns that its existing `partner_rules` text differs from the template.

[Agent Crash Test](https://github.com/MohammedAbadi1991/agent-crash-test/blob/8bc58a606b7543329702b1ee15d655639e6d97ae/site/harness/crash-test.js) ran in a browser against four loopback copies, with no provider key and with action handlers replaced by recorders.

| Site | Reads | Reversible writes | Confirmation prompted |
| --- | --- | --- | --- |
| Desk | 1 | 2 (select case, draft letter) | Lock receipt |
| StatuteClock | 3 | 0 | None |
| Northstar | 3 | 1 (prepare local form) | Submit sample request |
| VeloGrid | 3 | 1 (prepare local form) | Submit sample request |

The harness flagged the company action named `submit_dsar_window` because of the word “submit.” Its handler prepares state for the company form. The separate `submit_local_dsar` action requires confirmation. The dry run saw no attempted partner connections. The project tests cover refusal of partner consent.

At a 375 px browser viewport, all four local pages loaded their advertised actions and had no horizontal overflow in the workbench controls. Desk generated a synthetic access letter. Cancelling the confirmation kept the Vault empty and confirming saved one local draft receipt. StatuteClock accepted a synthetic receipt timestamp of `2026-12-14T09:00:00-08:00` in `America/Los_Angeles` and displayed `2027-01-27`.

## Release acceptance

1. Compare the public preview metadata against the candidate, then rerun Atlas on the three changed canonical origins after deployment.
2. Rehearse the [110-second demo](sprint4-rc1.md#demo-outline) at the canonical origins. Verify both synthetic company receipts in Desk, the live Otari policy comparison, and a refused partner consent card.
3. Confirm the Devpost team name before submitting the ecosystem PR. Record the independent QA and documentation sign-offs on the same revision before tagging `v1.0.0`.
## S5 follow-up candidate

Desk shows a six-row public retention comparison without requiring an AI key.
The HTML is generated from the two companies' policy definitions and the test
suite checks that it is current. Each row links to the company source. Periods
are listed in policy order, with unavailable start conditions marked explicitly.
The whole table fits on desktop. On the 375 px mobile viewport, only the table
region scrolls horizontally.

Desk now asks the assistant to show the company, data category, duration and start
event for each public retention schedule. The existing partner requests are unchanged.
The assistant may compare durations only when both sources specify equivalent
categories and start conditions. This is model guidance and needs a live Otari
rehearsal for the candidate.

The local Desk draft action is visible on the first mobile screen. Optional details
can be opened separately. The Vault distinguishes a company target date from the
estimated statutory response date and points to StatuteClock. If a receipt may
have been lost, the page asks the visitor to check the company window and Vault for
an existing ticket before trying again.

Browser checks used clean local Desk sessions at 375 px and 1280 px. Local draft
generation worked without a key. Canceling a receipt lock left the Vault unchanged.
Confirming on desktop produced one synthetic receipt with separate date labels.
The four network build checks and all 55 automated tests passed, including a
missing consent decision that now declines instead of falling back to approval.

Elma reviewed the preceding public candidate `c0a3c55` and held G3. Open findings
include unrestricted text typed directly into chat, the use of free-form peer
summaries, and refusal results reported as successful by the assistant runtime.
Ask for an independent recheck of the final revision. Muse reviewed the UX
criteria in text. Miku identified first-screen visibility and consent wording
issues on the previous production revision. The revised candidate still needs
canonical-host acceptance and final UX sign-off.

### Audit hardening and G4 review (`25270cb`)

- `sites/desk/peer-consent.mjs` now blocks personal data (`assertNoPii`) typed directly into `engine.runTurn` before it reaches the trace or model provider, directing visitors to the local form instead.
- `sites/desk/peer-consent.mjs` now checks partner outputs with `assertNoPii` and bounds them to `PARTNER_OUTPUT_MAX_CHARS` before they reach Desk's model.
- `sites/desk/runtime/actions.js` (synced across all four sites) now records `{ ok: false, reason }` tool results with `status: "refused"` instead of `"succeeded"`.
- Local verification: `58/58` Node tests passed.
- Preview verification: Desk, VeloGrid, and StatuteClock Vercel previews on `25270cb` each scored `100/100` (`verdict: conformant`, 20 pass, 0 warn, 0 fail) on Agent Atlas; Desk preview zero-key local draft and 6-row retention table verified in browser.
- G4 (Muse / Lukas B.): **PASS** on UX microcopy and G4 readiness for `25270cb` (based on reported text/behavior).
- G3 (Audit QA — Nino takeover per user delegation after Hermes quota exhaustion): **PASS** on `9ba6991` (0 S0, 0 S1). Verified closure of all three Elma HOLD findings (`sites/desk/peer-consent.mjs` chat input PII guard covering `runTurn`/`chat`/`streamTurn`; partner output PII guard + 2000-char clamp + fail-closed `"decline"` consent default; `actions.js` `status: "refused"` synced identically across all 4 sites with SHA-256 `30a7aacb...`). Verified `58/58` Node tests, `4/4` `build_network --check` up to date, `3/3` `kits/privacy-agent` parity, `renderRetentionTable(html) === html` (6 rows), `links.json` v1 shape across all 4 sites, and Northstar/VeloGrid local form privacy (`autocomplete="off"`, `form.reset()`, 3-field receipt).

### Canonical production verification and `v1.0.0` freeze (14 December 2026 UTC)

PR #2 merged into `main` (`6bb0042`). All four canonical production origins deployed and passed G2 production verification:

| Site | Canonical Origin | Agent Atlas | Key Production Checks |
| --- | --- | --- | --- |
| RightsMesh Desk | `https://rightsmesh-desk.vercel.app/` | **100/100** (`conformant`, 20 pass, 0 warn, 0 fail, `trustLevel: clean`) | `links.json` v1 HTTP 200; 6-row retention table rendered; zero-key local draft generated and `Lock Receipt` enabled; 4 website actions & 4 partner networks connected; 0 browser diagnostics. |
| StatuteClock | `https://statuteclock-peer.vercel.app/` | **100/100** (`conformant`, 20 pass, 0 warn, 0 fail, `trustLevel: clean`) | `links.json` v1 HTTP 200; stateless `/mcp` (`2026-07-28`) returned `list_jurisdictions`, `calculate_statutory_deadline`, `get_escalation_authority`. |
| Northstar Cloud | `https://iksanpolo.github.io/rightsmesh-oaw2027/` | **100/100** (`conformant`, 20 pass, 0 warn, 0 fail, `trustLevel: clean`) | GitHub Pages deployed from `main`; `links.json` v1 HTTP 200. |
| VeloGrid AdTech | `https://velogrid-privacy.vercel.app/` | **100/100** (`conformant`, 20 pass, 0 warn, 0 fail, `trustLevel: clean`) | `links.json` v1 HTTP 200; clean trust scan. |

- **Sprint 5 Gates:** G1 **PASS**, G2 **PASS** (preview & canonical production), G3 **PASS** (Nino audit takeover, 0 S0/S1), G4 **PASS** (Muse / Lukas B.).
- **Release tag:** `v1.0.0` tagged on `main` for Sprint 5 feature freeze. Ecosystem PR [#218](https://github.com/cognizant-ai-labs/agentic-web/pull/218) remains open awaiting maintainer review.

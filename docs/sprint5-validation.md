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

# Does closing an account erase everything?

A person who closed a workspace still sees ads. They need to decide what to ask for next. A closed account, a consent setting and a response date answer different questions. RightsMesh Desk brings all three into one review while keeping the personal draft separate.

## Try it without a key

1. Open [Desk Practice Lab](https://rightsmesh-desk.vercel.app/#investigation). Choose **The Ghost Account**, **Original**, then **Compare all three sources**. The initial results are local examples. No remote result is counted yet.
2. In the evidence trail, use each **Check** button. Inspect the destination and the fictional inputs before approving. Declining a check keeps that example local. A remote site sees ordinary browser connection information.
3. Read the review and download the practice report. Change **Evidence branch** to **Account was only paused**. Check counts reset because previous comparisons no longer describe this branch.

| Source | Original example | What the requester learns |
| --- | --- | --- |
| [Northstar Cloud](https://northstar-cloud-lake.vercel.app/#investigation) | 45 days after closure, the 30-day profile window has elapsed. | Ask for a deletion record by category. Security logs have a separate schedule. |
| [VeloGrid AdTech](https://velogrid-privacy.vercel.app/#investigation) | All four optional flows are off. | An ad alone cannot establish that a profile remains active. |
| [StatuteClock](https://statuteclock-peer.vercel.app/#investigation) | The proposed date fits the sample calendar. | Check the notice and grounds separately. The calendar does not establish deletion. |
| [RightsMesh Desk](https://rightsmesh-desk.vercel.app/) | Erasure unproven | When closure becomes a pause, first confirm whether closure occurred before counting days. |

## What we measured

In a local browser run on 20 December 2026, Desk obtained three matching responses from three separate simulator origins. The first twelve SHA-256 characters were `6937a418ab9e` (Northstar), `9b10f6f3eeb0` (VeloGrid) and `c0bc7ce859c1` (StatuteClock). Changing the branch reset the count to zero. Matching checksums show consistency with the fictional model. They cannot prove issuer identity, actual erasure or legal compliance.

The [scenario tests](../tests/investigation.test.mjs) compare five cases across two branches each, changing one input at a time. These tests measure repeatability. We have no measured user time savings or adoption figures.

## Reuse the tools

The [privacy agent kit](../kits/privacy-agent/README.md) includes a starter generator, receipt handling and a read-only status bridge. From the repository root with Node.js 22 or later, choose a fresh output directory.

```sh
npm run init-peer -- --list
npm run init-peer -- --industry fintech --out ./example-fintech --name "Example Finance"
node --test tests/investigation.test.mjs tests/sprint5-features-peer-statute.test.mjs
```

The [generator tests](../tests/sprint5-features-peer-statute.test.mjs) build SaaS, adtech, ecommerce, fintech and healthcare starters in temporary directories. Each issues a fictional local ticket and checks that both the local action and the bridge return the received status. This tests a reusable component. A starter still needs its own site, reviewed policies, runtime and deployment.

## Optional agent path

In Desk, open AI settings and use your own provider. Ask **“Compare Northstar and VeloGrid retention policies.”** Review each proposed lookup. Chat uses the selected provider and can incur charges. Never paste personal data. The no-key comparison above calls deterministic simulators and is separate from model-driven chat.

New AI profiles live in page memory. Reloading discards them. Desk lock also clears the current Desk session. Remove older browser settings separately if the removal button appears. Browsers without the required module mapping cannot start the optional assistant.

## Hosted replay on 1 January 2027

A Chromium replay on production version 0570a65 exercised all five stories, each with its original and alternate branch. Across 10 runs all 30 approved calls matched the corresponding local simulations. A declined check made no responder request. Each change of branch reset the previous count. The browser downloaded both Ghost Account reports. No model key was used.

| Case | Original finding | After changing one fact |
|---|---|---|
| The Ghost Account | Erasure unproven | Closure not established |
| The Invisible Tracker | Ad alone is inconclusive | Profiling still enabled |
| The Silent Company | Notice missing | Check grounds and delivery |
| The Broken Promise | Proposed date exceeds service target | Beyond calendar ceiling |
| The Missing Receipt | Clock unverified | Base date available |

All four sites belong to this project. Matches establish repeatable results across the four deployed simulators. They cannot establish that an outside company acted on a request.

To check the published files from a separate origin, run the [public reader](../kits/public-reader/README.md). Select a source, expand **Check the network with TrustDesk**, then review and approve the external check. In a separate trial, the browser called TrustDesk's public read action against each of the four network URLs. Each returned 14 passing file checks. This action does not run the separate claim cross-check, test chat, or demonstrate adoption by the verifier's maintainer.

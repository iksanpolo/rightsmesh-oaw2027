# RightsMesh

Open Agentic Web Challenge 2027 project. This public monorepo contains four web origins and a reusable privacy agent kit.

[Try the public policy reader](kits/public-reader/README.md) to show retention, sharing or jurisdiction data on your own site. Each lookup asks permission and needs no AI key.

## Try a four-site investigation

[Open Practice Lab](https://rightsmesh-desk.vercel.app/#investigation) and choose **Compare all three sources**. Review one fictional case across three services, check each simulation with consent, and change one fact to see why the recommendation changes. No AI key is required for this path.

[Product Requirements Document (PRD)](docs/PRD.md) · [Walkthrough, measured results and limits](docs/four-site-walkthrough.md) · [Reusable privacy agent kit](kits/privacy-agent/README.md)

| Origin | Folder | Public site |
| --- | --- | --- |
| RightsMesh Desk | `sites/desk/` | [RightsMesh Desk](https://rightsmesh-desk.vercel.app/) |
| StatuteClock | `sites/statuteclock/` | [StatuteClock](https://statuteclock-peer.vercel.app/) |
| Northstar Cloud | `sites/northstar/` | [Northstar Cloud](https://northstar-cloud-lake.vercel.app/) |
| VeloGrid AdTech | `sites/velogrid/` | [VeloGrid AdTech](https://velogrid-privacy.vercel.app/) |

`kits/privacy-agent/` holds the reusable package. `contracts/action-contract-v1.md` defines the interface. `docs/legal-sources.md` records the primary law sources and when a deadline must remain unspecified. Desk and StatuteClock work without an AI key. Chat uses the visitor's selected provider and sends chat messages to that provider.

Otari defaults to Qwen 4 35B A3B across the four sites and generated starters. In **AI model settings**, choose a model and select **Save and start**. Check the rate in Otari before switching, especially for Qwen 4 Max. The page keeps keys in memory until reload. Use fictional examples in chat. To recover a ticket number, consult the receipt you saved locally.

## Desk partner lookups

The [Desk network](https://rightsmesh-desk.vercel.app/rightsmesh_desk.network.json) calls each partner after consent.

- The [StatuteClock network](https://statuteclock-peer.vercel.app/statute_clock) lists supported rules. Visitors enter case dates on the calculator page.
- Desk shows a public retention comparison without a key, with a source link and a start condition for each schedule. Regenerate it after changing a company policy with `node scripts/build-retention-table.mjs`. The [Northstar](https://northstar-cloud-lake.vercel.app/northstar_privacy) and [VeloGrid](https://velogrid-privacy.vercel.app/velogrid_privacy) networks also return public policy facts after a visitor approves the lookup in Desk chat.

The consent card shows the entire predefined public request. Allowing a host for the page session skips subsequent cards for that host. The request check runs on every call. Partner networks run on the visitor's model and key and can cost more than the card estimate. Desk accepts up to 2,000 characters of reply text and discards partner forms and proposed actions.

After consent, Desk gives the lookup 20 seconds for discovery and response. It can continue with the results already available. A lookup that has already started can still finish in the background.

Without an AI key, **Open Company Form** starts a fictional request on Northstar or VeloGrid. Only the selected jurisdiction, right and short-lived verification context cross to the company window. Enter a made-up identifier and confirm there. Desk saves the ticket, company target date when available, and verification hash. StatuteClock provides the separate statutory estimate. Check for an existing ticket if the window closes or expires before the receipt arrives.

## Check a deadline without sharing a case

[Follow the anonymous cross-site walkthrough](docs/peer-integration.md) to compare two public service targets, preview a letter, save a local deadline or connect a new reader. Both directions require confirmation. The optional chat is separate from this path.

## Verification

Run `npm test` with Node.js 22 or later. Use the `agentify-website` skill's `build_network.mjs --check` for the four networks and `check_partner.mjs` with the public Desk origin for partner discovery. StatuteClock's public `/mcp` exposes read-only tools. Use synthetic cases for browser acceptance checks and keep personal data and API keys out of the repository.

See the [Sprint 4 release checks and demo outline](docs/sprint4-rc1.md).
See the [Sprint 5 community validation and release checks](docs/sprint5-validation.md).

## License

MIT, see [LICENSE](LICENSE).

## Practice studio

[Run the four-site investigation lab and build the offline demo](docs/investigation.md).

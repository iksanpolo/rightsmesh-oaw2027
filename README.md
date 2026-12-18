# RightsMesh

Open Agentic Web Challenge 2027 project. This public monorepo contains four web origins and a reusable privacy agent kit.

## Current stage

Sprint 4 shipped Desk's public partner lookups and policy comparisons. The Sprint 5 candidate updates public discovery metadata and records community checks ahead of the `v1.0.0` release.

| Origin | Folder | Public site |
| --- | --- | --- |
| RightsMesh Desk | `sites/desk/` | [RightsMesh Desk](https://rightsmesh-desk.vercel.app/) |
| StatuteClock | `sites/statuteclock/` | [StatuteClock](https://statuteclock-peer.vercel.app/) |
| Northstar Cloud | `sites/northstar/` | [Northstar Cloud](https://iksanpolo.github.io/rightsmesh-oaw2027/) |
| VeloGrid AdTech | `sites/velogrid/` | [VeloGrid AdTech](https://velogrid-privacy.vercel.app/) |

`kits/privacy-agent/` holds the reusable package. `contracts/action-contract-v1.md` defines the interface. `docs/legal-sources.md` records the primary law sources and when a deadline must remain unspecified. Desk and StatuteClock work without an AI key. Chat uses the visitor's selected provider and sends chat messages to that provider.

## Desk partner lookups

The [Desk network](https://rightsmesh-desk.vercel.app/rightsmesh_desk.network.json) calls each partner after consent.

- The [StatuteClock network](https://statuteclock-peer.vercel.app/statute_clock) lists supported rules. Visitors enter case dates on the calculator page.
- Desk shows a public retention comparison without a key, with a source link and a start condition for each schedule. Regenerate it after changing a company policy with `node scripts/build-retention-table.mjs`. The [Northstar](https://iksanpolo.github.io/rightsmesh-oaw2027/northstar_privacy) and [VeloGrid](https://velogrid-privacy.vercel.app/velogrid_privacy) networks also return public policy facts after a visitor approves the lookup in Desk chat.
- The [Agent Atlas network](https://agent-atlas-phi.vercel.app/agent_atlas) can check the public Desk deployment through its own read-only MCP service.

The consent card shows the entire predefined public request. Allowing a host for the page session skips subsequent cards for that host. The request check runs on every call. Partner networks run on the visitor's model and key and can cost more than the card estimate. Desk accepts up to 2,000 characters of reply text and discards partner forms and proposed actions.

After consent, Desk gives the lookup 20 seconds for discovery and response. It can continue with the results already available. A lookup that has already started can still finish in the background.

Without an AI key, **Open Company Form** starts a fictional request on Northstar or VeloGrid. Only the selected jurisdiction, right and short-lived verification context cross to the company window. Enter a made-up identifier and confirm there. Desk saves the ticket, company target date when available, and verification hash. StatuteClock provides the separate statutory estimate. Check for an existing ticket if the window closes or expires before the receipt arrives.

## Verification

Run `npm test` with Node.js 22 or later. Use the `agentify-website` skill's `build_network.mjs --check` for the four networks and `check_partner.mjs` with the public Desk origin for partner discovery. StatuteClock's public `/mcp` exposes read-only tools. Use synthetic cases for browser acceptance checks and keep personal data and API keys out of the repository.

See the [Sprint 4 release checks and demo outline](docs/sprint4-rc1.md).
See the [Sprint 5 community validation and release checks](docs/sprint5-validation.md).

## License

MIT, see [LICENSE](LICENSE).

## Practice studio

[Run the four-site investigation lab and build the offline demo](docs/investigation.md).

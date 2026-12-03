# RightsMesh

Open Agentic Web Challenge 2027 project. This public monorepo holds four planned web origins and a reusable privacy agent kit.

## Current stage

Sprint 0 foundation passed its user review on 3 December 2026. Sprint 1 (StatuteClock, planned 5–9 December) was started early by user instruction on 3 December. Origin 2 now has a local deterministic deadline calculator, browser UI, generated read-only agent network, exact-origin read bridge, and a read-only MCP endpoint implementation. These are **local implementation artifacts**; the `/mcp` route and production preview have not yet been verified on the hosted origin. Contract revision 1.6 is pending Rem's independent audit; Rem's prior sign-off covers v1.1 only. California dates require an explicit business receipt time zone and use the +45 base-date interpretation of 11 CCR § 7021(b). UK dates require an applicable bank-holiday region and use the bundled 2026–2029 calendar. EU dates require the applicable public holidays to be confirmed, even if that holiday list is empty.

| Origin | Folder | Intended host |
| --- | --- | --- |
| RightsMesh Desk | `sites/desk/` | Vercel |
| StatuteClock | `sites/statuteclock/` | Vercel |
| Northstar Cloud | `sites/northstar/` | GitHub Pages |
| VeloGrid AdTech | `sites/velogrid/` | Vercel |

`kits/privacy-agent/` holds the planned reusable package. `contracts/action-contract-v1.md` defines the interface. `docs/legal-sources.md` records primary law sources and where a deadline must remain unspecified. The StatuteClock UI works without an AI key; chat is optional and sends visitor-entered messages to their selected model provider.

## Check the foundation

Requires Node.js 22 or later. Run `npm test` for structural and contract tests. This does not validate the future agent network or any live deployment. The `agentify-website` build and partner checks will be added as each origin gains real actions.

## Hosting

Origin 2's existing Vercel preview remains the intended deployment. The local Vercel function rewrites `/mcp` to `/api/mcp`; deploy and live CORS/CSP verification are still pending. No personal data or API keys belong in this repository. The deadline calculator works without a model key.

## License

MIT, see [LICENSE](LICENSE).

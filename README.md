# RightsMesh

Open Agentic Web Challenge 2027 project. This public monorepo holds four planned web origins and a reusable privacy agent kit.

## Current stage

Sprint 0 foundation. The four folders contain static, marked preview skeletons. They are **not** deployed agentic websites. No legal deadline engine, write bridge, live partner integration, or validated network is claimed yet.

| Origin | Folder | Intended host |
| --- | --- | --- |
| RightsMesh Desk | `sites/desk/` | Vercel |
| StatuteClock | `sites/statuteclock/` | Vercel |
| Northstar Cloud | `sites/northstar/` | GitHub Pages |
| VeloGrid AdTech | `sites/velogrid/` | Vercel |

`kits/privacy-agent/` holds the planned reusable package. `contracts/action-contract-v1.md` defines the interface to implement. `docs/legal-sources.md` records primary law sources and where a deadline must remain unspecified.

## Check the foundation

Requires Node.js 22 or later. Run `npm test` for structural and contract tests. This does not validate the future agent network or any live deployment. The `agentify-website` build and partner checks will be added as each origin gains real actions.

## Hosting

The deploy projects and their URLs are pending. No personal data or API keys belong in this repository. The finished browser runtime must use each visitor's own model key, with a working path that needs no key.

## License

MIT, see [LICENSE](LICENSE).

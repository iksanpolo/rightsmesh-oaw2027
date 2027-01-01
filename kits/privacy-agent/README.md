# RightsMesh Drop-In `privacy-agent` Kit

Reusable zero-dependency ES module kit that turns any static company website into a **RightsMesh privacy peer** in under 5 minutes, following `contracts/action-contract-v1.md` and the Worldwide Agentic Web MVP spec.

## What is included

| File | Purpose |
| --- | --- |
| `company-core.mjs` | Implements the 5 contract actions (`get_privacy_profile`, `get_data_categories`, `get_retention_policy`, `prepare_dsar_window`, `submit_local_dsar`), optimistic `expectedVersion` checks, and strict schemas. |
| `receipt.mjs` | Deterministic canonical non-PII SHA-256 receipt builder and verifier (`{ticketId, dueDate, sha256Receipt}`). |
| `privacy-guard.mjs` | Rejects PII fields/patterns in partner arguments and receipts, and enforces the 2,000-character partner output bound. |
| `write-window.mjs` | Exact-origin `postMessage` handshake with single-use 5-minute nonce, `event.source` verification, and `unknown_outcome` handling. |
| `industry-presets.mjs` | Five fictional cross-industry starter presets (`saas`, `adtech`, `ecommerce`, `fintech`, `healthcare`) with start-event retention schedules and legal-retention exception notes. |

## Bootstrap a peer for any industry (1 command)

```bash
npm run init-peer -- --list
npm run init-peer -- --industry fintech --out ./my-fintech-peer --name "My Fintech Demo"
```

Use an empty output directory. The generator includes an HTML policy viewer, optional chat, runtime, page keys, configuration, matching HOCON and network JSON files, both manifests, action bridge, static hosting headers and kit modules. [Test a reader and all five presets](../../docs/peer-integration.md).

## Quick start (< 5 minutes)

1. **Copy the kit files** (`company-core.mjs`, `receipt.mjs`, `privacy-guard.mjs`, `write-window.mjs`) and the `agentify-website` browser `runtime/` folder into your static site directory.
2. **Define your company profile** in a small config module and call `createCompanyPrivacyPeer(config)`:
   - Set `originId`, `companyName`, `policyVersion`, `ticketPrefix`, `servicePromiseDays` (`null` if you defer to statutory deadlines), `dataCategories`, and `retentionSchedules`.
3. **Wire local actions and read-only bridge**:
   - `site-actions.js`: registers all 6 tools from `COMPANY_TOOLS` (`submit_local_dsar` as `irreversible`).
   - `bridge/bridge-actions.js`: registers the three public read tools (`get_privacy_profile`, `get_data_categories`, `get_retention_policy`) with public access. The separate ticket-status read is restricted to Desk in a top-level company window. Review this permission before hosting.
4. **Build and verify the agent network**:
   ```bash
   node <agentify-skill>/scripts/build_network.mjs <site>/<network>.hocon --manifest <site>/agent-manifest.json
   node <agentify-skill>/scripts/build_network.mjs <site>/<network>.hocon --manifest <site>/agent-manifest.json --check
   ```
5. **Set static security headers** (e.g. `vercel.json`):
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: no-referrer`
   - Strict `Content-Security-Policy` with exact `frame-ancestors` allowlist
   - `Access-Control-Allow-Origin: *` only on public manifest/network/bridge assets if needed for cross-origin discovery.

## Privacy & security guarantees

- **Zero-PII agent boundary:** personal details (name, email, phone, address, ID) are entered strictly inside the company origin window and are never passed to partner tools, consent cards, developer traces, or receipts.
- **3-field agent receipt:** agents receive strictly `{ticketId, dueDate, sha256Receipt}`. Transport fields (`type`, `nonce`) are stripped.
- **Explicit deadline separation:** company service promises (e.g., 14 days) are labeled separately from statutory deadlines calculated by StatuteClock.

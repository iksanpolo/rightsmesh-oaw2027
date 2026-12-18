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

This generates `peer-config.mjs`, literal public read-only `bridge/bridge-actions.js` (`callerOrigins: ["*"]`), `*.hocon` linked to StatuteClock with honest limitations, `agent-manifest.json`, `links.json` (v1), `vercel.json`, and copies the `kit/` modules.

## Quick start (< 5 minutes)

1. **Copy the kit files** (`company-core.mjs`, `receipt.mjs`, `privacy-guard.mjs`, `write-window.mjs`) and the `agentify-website` browser `runtime/` folder into your static site directory.
2. **Define your company profile** in a small config module and call `createCompanyPrivacyPeer(config)`:
   - Set `originId`, `companyName`, `policyVersion`, `ticketPrefix`, `servicePromiseDays` (`null` if you defer to statutory deadlines), `dataCategories`, and `retentionSchedules`.
3. **Wire local actions and read-only bridge**:
   - `site-actions.js`: registers all 5 tools from `COMPANY_TOOLS` (`submit_local_dsar` as `irreversible`).
   - `bridge/bridge-actions.js`: registers **only** the 3 read tools (`get_privacy_profile`, `get_data_categories`, `get_retention_policy`) with an exact HTTPS `callerOrigins` allowlist (never `"*"` for writes).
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

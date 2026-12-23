# Product Requirements Document (PRD): RightsMesh

**Version:** 1.1 (Updated 23 Dec 2026)  
**Product:** RightsMesh — Local-First Privacy Rights Mesh Across Four Open Agentic Websites  
**License:** MIT  
**Canonical Live Origins:**
- **RightsMesh Desk (Origin 1):** `https://rightsmesh-desk.vercel.app/`
- **StatuteClock (Origin 2 + `/mcp`):** `https://statuteclock-peer.vercel.app/`
- **Northstar Cloud (Origin 3A — Demo Peer):** `https://northstar-cloud-lake.vercel.app/`
- **VeloGrid AdTech (Origin 3B — Demo Peer):** `https://velogrid-privacy.vercel.app/`

---

## 1. Executive Summary & Problem Statement

Exercising statutory data-privacy rights (access, deletion, correction, portability) across multiple companies is fragmented and risky:
1. **Fragmented rules & deadlines:** People struggle to separate a company's self-reported service target from actual statutory response deadlines across jurisdictions.
2. **Centralized PII exposure:** Traditional privacy-request brokers require users to hand over personal identifiers (name, email, account IDs) to a third-party server or chatbot.
3. **Opaque evidence:** After requesting deletion or access, users rarely have tamper-evident proof of what they asked for, when they asked, or what policy applied.

**RightsMesh** solves this by coordinating privacy-rights workflows across **four independent Open Agentic Web origins** while keeping personal data strictly local in the user's browser and requiring explicit human consent before any cross-origin partner check. Unlike single-origin consumer-rights Q&A or consultation assistants, RightsMesh combines active pre-provider and active-turn steer zero-PII guards across all four origins, fail-closed partner consent, deterministic multi-jurisdiction statutory deadline & extension auditing (`StatuteClock` + `/mcp`), exact-origin write-window handshakes, and a local tamper-evident SHA-256 Evidence Vault.

---

## 2. Target Users & Personas

| Persona | Primary Goal | Entry Mode |
| --- | --- | --- |
| **Privacy Requester** (everyday user) | Understand rights, compare company retention policies, draft a tailored privacy request, submit safely on a company's own site, and store verifiable proof. | **Zero-Key** (no API key or account required) |
| **Developer & AI Integrator** | Inspect manifests, consent-gated cross-origin calls, anti-prompt-injection boundaries, MCP endpoints, and scaffold a compliant privacy peer for their own site. | **Developer & AI** role toggle + `kits/privacy-agent` CLI |
| **Evaluator / Auditor** | Verify end-to-end cross-origin orchestration, consent/decline handling, What-If reasoning, and zero-PII guarantees quickly in a live browser. | **Practice Lab** (*The Ghost Account*) + BYOK / Otari |

---

## 3. Core Product Principles

1. **Zero-Key First:** Every core workflow (Practice Lab, local drafting, retention comparison, statutory deadline calculation, demo write-window submission, and SHA-256 Vault locking) must work without an AI API key.
2. **Local-First Data Minimization:** Personal identifiers belong strictly in local browser forms and company write windows—never in cross-origin partner lookups, Vault receipts, or status-lookup URLs. All four BYOK chats also enforce a client-side pre-provider pattern guard (`detectPiiInString`) before sending text to an LLM provider (a defense-in-depth heuristic, not an absolute privacy guarantee for arbitrary free-form chat).
3. **Explicit Human Consent (Fail-Closed):** Cross-origin partner lookups require explicit approval showing the target host and exact payload; declining keeps execution local. Aligned with Open Agentic Web spec PR #293, any unknown, empty, or missing consent answer fails closed to `"decline"` across all four origins' runtime engines and site wrappers.
4. **Honest Grounding & Clear Synthetic Labels:** Company targets are strictly separated from statutory deadlines; demo peers and Practice Lab scenarios are explicitly labeled as synthetic/unverified.

---

## 4. Functional Requirements

### 4.1 RightsMesh Desk (`sites/desk/`)
- **FR-1 — Practice Lab (*The Ghost Account*):** Interactive four-site investigation allowing visitors to compare public simulations across Northstar Cloud, VeloGrid AdTech, and StatuteClock, approve or decline each partner check, and toggle a single fact (*Closed* vs. *Paused*) to observe deterministic verdict updates (*Erasure unproven* vs. *Closure not established*).
- **FR-2 — Two-Role Persona Switch:** Allow switching between **Requester** (plain-language privacy workflow) and **Developer & AI** (manifests, security guarantees, consent policy, and BYOK controls).
- **FR-3 — Zero-PII Local DSAR Drafting:** Generate a tailored privacy request letter locally in the browser by selecting jurisdiction, right type, and optional industry sector (`General`, `SaaS`, `AdTech`, `E-commerce`, `Fintech`, `Healthcare`) with sector-specific checklists and legal-retention notes.
- **FR-4 — Public Retention Comparison Table:** Render a generated 6-row public retention table (`scripts/build-retention-table.mjs`) showing category, period, start event, and direct policy links without requiring an AI key.
- **FR-5 — Verified Cross-Origin Write Window:** Open the selected company peer's own origin to submit a demo request (`submit_company_dsar`). Only jurisdiction, right type, and short-lived verification context cross origins; personal identifiers stay on the company origin.
- **FR-6 — Local SHA-256 Evidence Vault & Tamper Check:** Store 3-field non-PII receipts (`ticketId`, `dueDate`, `sha256Receipt`) locally with optimistic concurrency (`expectedVersion`), plus an offline SHA-256 integrity verifier.
- **FR-7 — Optional BYOK Assistant:** Support direct browser-to-provider calls via **Connect with Otari** (regional OAuth gateways) or OpenAI-compatible API keys, with client-side pre-provider PII pattern blocking across all four origins (blocking emails, phone-like digits, SSN, 16-digit IDs, and common name patterns before model calls) and structured comparison output. Heuristic chat filtering is defense-in-depth; visitors should keep all personal details in local forms.

### 4.2 StatuteClock (`sites/statuteclock/`)
- **FR-8 — Deterministic Statutory Calculator:** Compute statutory deadlines and escalation authorities for **EU GDPR**, **UK GDPR**, **California CCPA/CPRA**, and **Indonesia PDP Law**, explicitly marking unspecified deadlines when statutory start conditions are missing.
- **FR-9 — Browser-Local Deadline Watchlist:** Allow saving, reviewing, and clearing verified deadline calculations locally with zero PII.
- **FR-10 — Stateless Read-Only MCP Endpoint (`/mcp`):** Expose read-only statutory lookup tools conforming to MCP `2026-07-28` headers and error handling.

### 4.3 Demo Company Peers (`sites/northstar/`, `sites/velogrid/`)
- **FR-11 — Public Policy & Simulation Endpoints:** Publish machine-readable data categories, retention schedules, and public retention/ad-flow simulators using the shared `privacy-agent` kit.
- **FR-12 — Exact-Origin Write-Window Submission:** Accept DSAR demo submissions only from exact allowlisted Desk origins with single-use nonces, TTLs, and fail-closed form markup (`method="dialog"`, disabled before JS hydration).

### 4.4 Reusable Community Kit (`kits/privacy-agent/`)
- **FR-13 — Drop-In Privacy Agent Package & CLI:** Provide reusable SHA-256 receipt generation, PII guards, write-window handshake helpers, and a 1-command generator (`npm run init-peer -- --name "Acme Cloud" --industry saas`) supporting 5 industry templates.

---

## 5. Non-Functional & Security Requirements

| Category | Requirement | Verification |
| --- | --- | --- |
| **PII Isolation & URL Hygiene** | Unified `privacy-guard.mjs` blocks common PII patterns (emails, phone-like digits, SSN, 16-digit IDs, and personal-name patterns) before LLM provider calls across all four BYOK origins and in partner replies without false positives on ordinary go-ahead instructions. Status checks never place `ticketId` in URLs; heuristic chat guards are explicitly documented as defense-in-depth rather than an absolute guarantee for free-form chat. | Automated tests (`npm test`) |
| **Prompt-Injection Defense** | Cross-origin partner replies are bounded (`<= 2000` chars), treated strictly as untrusted data, and stripped of partner forms/proposed actions. | `privacy-guard.mjs` + tests |
| **Origin & Action Boundaries** | Public read-only bridge actions use `callerOrigins: ["*"]`; write windows strictly enforce exact origins (never `"*"`) and single-use nonces. | `write-window.mjs` + tests |
| **BYOK Key Hygiene** | User/judge API keys stay in browser memory and go directly to the selected provider/Otari gateway—never proxied through a custom server or stored in repo/HTML. | `otari-connect.js` + `page-keys.js` |
| **Spec Conformance** | All 4 origins serve valid `agent-manifest.json`, `*.network.json`, `links.json`, `.well-known/nsdeploy.json`, and `site-actions.js` over HTTPS. | `build_network.mjs --check` & `check_partner.mjs` |
| **Automated Quality Bar** | 100% pass rate on Node.js 22+ automated test suite (currently **169/169 passing**). | `npm test` |

---

## 6. Architecture Overview

```mermaid
flowchart LR
    Visitor["Visitor Browser (Zero-Key or BYOK/Otari)"] --> Desk["RightsMesh Desk (Origin 1)"]
    Desk --> Lab["Practice Lab & Local Zero-PII Draft"]
    Desk -->|"Exact-Origin Write Window (No PII via LLM)"| Peers["Northstar Cloud (3A) & VeloGrid AdTech (3B)"]
    Peers -->|"3-Field SHA-256 Receipt"| Vault["Local Evidence Vault & Tamper Check"]
    Visitor --> Clock["StatuteClock (Origin 2) + /mcp"]
    Desk -->|"Consent-Gated Public Lookup (<=2000 chars)"| Partners["StatuteClock, Northstar, VeloGrid"]
```

---

## 7. Non-Goals (Explicitly Out of Scope)

- **Not legal advice:** Statutory calculations and draft letters are informational self-help tools, not legal representation.
- **No server-side email or SMTP sending:** RightsMesh does not transmit emails or real legal notices on the user's behalf.
- **No cloud PII storage or user accounts:** Receipts, drafts, and watchlists stay strictly in the visitor's browser.
- **No real-world company verification:** Demo peers simulate fictional companies; matching simulations are labeled as unverified rather than independent proof of company compliance.

---

## 8. Success Metrics & Release Readiness

- **4/4 canonical production origins live** on Vercel (`HTTP 200`, zero duplicate manifests; retired GitHub Pages mirror redirects cleanly to Northstar Vercel).
- **169/169 automated tests passing** (`npm test`).
- **Ecosystem directory integration:** Listed via `cognizant-ai-labs/agentic-web` PR #218 (merged).
- **Judge-ready walkthrough & media:** Interactive Practice Lab live without API key, 60s *DAY 45* intro live on Desk homepage, and 110s demo video with English subtitles ready for submission.

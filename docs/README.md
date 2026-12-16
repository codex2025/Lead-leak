# LeadLeak — master planning documentation

> **Start at [../AGENTS.md](../AGENTS.md).** For what is true today read [status.md](status.md),
> [memory.md](memory.md) and [system.md](system.md). The numbered files below are the original plan and
> much of it was not built.

Status of this plan: **mostly superseded** (noted 2026-12-16). T01 is done; a simpler plain-JavaScript
form of T17, T18 and T21 exists. The rest is not started.
Owner of these documents: Planner (Claude Opus). Sonnet implements from them; Supervisor Opus reviews against them.

## The one objective

> Help businesses see how well their website competes, find what stops it generating leads,
> and learn exactly what to improve to beat their competitors.

Every feature in these documents exists to serve that sentence. If a proposed feature does not, it is out of scope.

## Documents

| # | File | Contents (deliverable numbers from the brief) |
|---|---|---|
| 1 | [01-audit.md](01-audit.md) | Existing project audit, including a **critical security defect** (1) |
| 2 | [02-product.md](02-product.md) | Vision, scope and modules, user journeys, functional and non-functional requirements, commercial direction (2–6) |
| 3 | [03-architecture.md](03-architecture.md) | Feasibility, system, database, API and integrations, AI, security, deployment, cost (7–10, 14, 16, 18, 19) |
| 4 | [04-methodology.md](04-methodology.md) | Competitor discovery, website analysis (check catalogue), competitive scoring (11–13) |
| 5 | [05-ux.md](05-ux.md) | UI/UX structure, screen specifications, language rules (15) |
| 6 | [06-testing.md](06-testing.md) | Testing strategy (17) |
| 7 | [07-roadmap-and-tasks.md](07-roadmap-and-tasks.md) | Phased roadmap and Sonnet-ready tasks T01–T30 (20, 21) |
| 8 | [08-supervisor.md](08-supervisor.md) | Supervisor Opus review protocol and approval criteria (22) |

## Decisions that need the owner's answer

Recommendations are marked. Nothing past Phase 0 should start until D1–D4 are confirmed; D5–D10 can be confirmed before the phase that needs them.

| ID | Decision | Recommendation | Needed before |
|---|---|---|---|
| D1 | Frontend: keep plain HTML/JS, or move to a framework | **Move to Next.js (App Router) + TypeScript**, keeping today's strict CSP and text-only rendering rules. Saved reports, accounts, comparison pages and share links need routing and server rendering. | Phase 1 |
| D2 | Database and sign-in | **Supabase** (Postgres, Auth, Storage) in the Mumbai region: one vendor for three needs | Phase 1 |
| D3 | Browser rendering | **Cloudflare Browser Run REST API** behind a `Renderer` interface. No Chromium of our own in v1: the browser runs on Cloudflare's network, never ours. | Phase 2 |
| D4 | Background jobs | **Upstash QStash** push queue calling signed Vercel endpoints, one message per site | Phase 2 |
| D5 | Search and SEO data | **Serper** for Google results (discovery); **DataForSEO Labs** for traffic and keyword *estimates* (optional, labelled); Google Places only for local businesses | Phase 3 |
| D6 | AI models in the product | **Claude Opus 5.5** for recommendations and summaries. Optionally **Claude Haiku 5.5** for bulk competitor classification, which cuts that step about 40×. This is a cost decision for the owner (see 03-architecture §9). | Phase 3 |
| D7 | What is free and anonymous | **Single-site scan: free, no sign-in. Comparison: free once a month after email (magic link) sign-in, up to 3 competitors.** | Phase 1 |
| D8 | Hosting plan | **Vercel Pro**: Vercel's Hobby plan is for non-commercial use only, so a paid product cannot stay on it | Before charging money |
| D9 | Payments | Razorpay (India-first) or Stripe (global). Decide when billing starts. | Phase 4 |
| D10 | Default market | **India first, market-configurable**: WhatsApp weight, phone formats and currency come from a market profile, not code | Phase 2 |

## How the three roles work with these documents

1. **Planner (Opus)** owns `docs/`. Any change to scope, a check, a weight or a schema is made here first, with a dated line in the change log below.
2. **Sonnet** takes one task at a time from `07-roadmap-and-tasks.md`, in dependency order:
   - branch `task/Txx-short-name` from `main`;
   - implement only the task's scope; anything else found goes in the completion note under "Out of scope, noticed";
   - finish with a **completion note** appended to `docs/progress/Txx.md` (template in 08-supervisor.md §3): what changed, how each acceptance criterion was met, the exact commands run and their output;
   - never mark its own work approved.
3. **Supervisor Opus** reviews each completed task independently using `08-supervisor.md`. It reruns the tests itself, checks every acceptance criterion against evidence, and writes a verdict (`APPROVED` or `CHANGES REQUESTED`) into the same progress file. Merging to `main` happens only after `APPROVED` **and** the owner's go-ahead.

### Rules for everyone

- **No AI attribution** anywhere: no `Co-Authored-By` trailers, no "Generated with" lines in PRs, READMEs or the site. Commits use the owner's identity (`codex2025`).
- **Ask the owner before**: committing to `main`, deploying to production, creating paid accounts or API keys, or adding a paid service.
- **Never fabricate data.** Every number shown to a user must trace to an observation, a named third-party source, or the user's own input (04-methodology §1).
- Each task names the skills worth loading (for example `agent-skills:security-and-hardening`, `agent-skills:test-driven-development`, `agent-skills:frontend-ui-engineering`, `claude-api`). Load only those.

## Change log

- 2026-12-15 — Initial blueprint (Planner). Audit found an SSRF bypass in production (01-audit §4.1); fix is task T01.

# 07 — Phased roadmap and Sonnet-ready tasks

## 1. Roadmap

| Phase | Goal | Tasks | Exit criteria (Supervisor checks at phase end) |
|---|---|---|---|
| **0 Hardening** (days) | Make the live product safe and set a regression baseline | T01–T02 | SSRF suite green and deployed (with owner approval); CI runs on every push; golden snapshots of today's engine stored |
| **1 Foundation** | New app shell, ported engine, scoring v2, database, sign-in, saved reports, abuse and cost controls | T03–T09 | The quick check works on the new stack with saved share links; parity tests pass; RLS tests pass; rate limits enforced durably |
| **2 Competitive engine** | Multi-site analysis with rendering, Core Web Vitals, new checks, profiles, comparative scoring, manual competitors | T10–T18 | A user can enter their site plus up to 5 competitor URLs and get a full deterministic comparison report (template text) within NFR-1; accuracy set ≥ 95 % per check |
| **3 Discovery and AI** | Automatic competitors, AI recommendations and summary, complete report | T19–T24 | J2 works end to end with discovery; AI evals pass; usability test ≥ 4/5 owners succeed; unit cost within NFR-7 |
| **4 Retention and revenue** | Accounts, history, monitoring, billing | T25–T27 | Weekly monitoring emails work; plan limits enforced; payments in test mode pass |
| **5 Agency** | White-label, bulk prospecting, report Q&A | T28–T30 | Agency workflow demo; Q&A eval passes |

Critical path: T01 → T02 → T03 → T04 → T05 → T06 → T10 → T11/T12/T13 → T14/T15 → T17 → T18 → T19 → T21 → T23 → T24.
Parallel-safe groups (different files): {T07, T08} after T06; {T12, T13} after T10; {T14, T15, T16} after T11; {T20, T22} after T19.

## 2. Conventions for every task

- Branch `task/Txx-slug`; small commits; **no AI attribution lines**; ask the owner before pushing to `main` or deploying to production.
- TypeScript strict mode; ESLint clean; no new `any` without a comment explaining why.
- Every external call goes through `lib/providers/*` with a fake.
- User-facing text follows 05-ux §4.
- Finish by writing `docs/progress/Txx.md` (template in 08-supervisor §3) and listing commands run with output.
- If the task reveals a flaw in these docs, stop and record it under "Questions for Planner" instead of improvising a different design.

## 3. Tasks

---

### T01 — Fix the SSRF bypass (IPv6-mapped and special addresses) · Phase 0 · Size S · Critical

**Skills:** `agent-skills:security-and-hardening`, `agent-skills:test-driven-development`
**Depends on:** none. Works on the **current** codebase (`lib/safeFetch.js`, `api/scan.js`).

**Objective:** Close the bypass in 01-audit §4.1 so no private, loopback, link-local, metadata or translated address can be fetched, in any spelling or via DNS.

**Scope:** in: `isPrivateAddress` replacement, lookup check, client IP source, tests. Out: any other refactor.

**Files:** `lib/safeFetch.js`, `api/scan.js`, `test/analyze.test.mjs` (or new `test/ssrf.test.mjs`), `package.json`, `README.md` (security section only).

**Technical requirements:**
1. Add dependency `ipaddr.js`. New `isPublicAddress(ip)`: `ipaddr.isValid` → `ipaddr.process(ip)` (turns IPv4-mapped into IPv4) → allow only when `.range() === 'unicast'`. For IPv6 also reject ranges `ipv4Mapped`, `rfc6145`, `rfc6052`, `6to4`, `teredo`, `uniqueLocal`, `linkLocal`, `multicast`, `loopback`, `unspecified`, `reserved` (they are non-`unicast`, but assert them in tests). Keep `isPrivateAddress = (ip) => !isPublicAddress(ip)` for compatibility.
2. Use it in `safeLookup` (all returned addresses) and for IP-literal hosts in `requestOnce`.
3. `api/scan.js`: take the client IP from `x-real-ip` (set by Vercel), falling back to `req.socket.remoteAddress`; stop using the first `X-Forwarded-For` value.
4. Do not change scan behaviour for public sites.

**Expected behaviour:** All inputs in 06-testing §5 SSRF list return `ScanError` code `blocked`; public sites scan exactly as before.

**Acceptance criteria:**
- AC-1 `isPrivateAddress` returns true for: `::ffff:7f00:1`, `::ffff:a9fe:a9fe`, `::ffff:a00:1`, `::7f00:1`, `2002:7f00:1::`, `2001::1`, `64:ff9b::7f00:1`, `fe80::1`, `fc00::1`, `ff02::1`, `::`, `::1`, `0.0.0.0`, `127.0.0.1`, `10.0.0.1`, `172.16.0.1`, `192.168.0.1`, `169.254.169.254`, `100.64.0.1`, `198.18.0.1`, `224.0.0.1`, `255.255.255.255`.
- AC-2 It returns false for `8.8.8.8`, `1.1.1.1`, `2606:4700:4700::1111`, `2001:4860:4860::8888`.
- AC-3 `safeFetch` rejects with code `blocked` for `http://[::ffff:127.0.0.1]/`, `http://[::ffff:169.254.169.254]/`, `http://[::127.0.0.1]/`, `http://[2002:7f00:1::]/`, and all previously tested URLs, **without opening a socket** (test asserts no connection attempt, for example by checking the error arrives in < 50 ms and is `blocked`, not `unreachable`/`timeout`).
- AC-4 A unit test injects a fake DNS answer of `::ffff:7f00:1` for a hostname and gets `blocked`.
- AC-5 All 9 existing tests still pass.
- AC-6 The rate limiter keys on the Vercel-provided IP.

**Testing:** `npm test`; also run the scratch reproduction from 01-audit §4.1 and paste its new output (all `blocked`). Deployment to production is a **separate step that needs the owner's yes**.

---

### T02 — CI and golden baseline for the current engine · Phase 0 · Size S

**Skills:** `agent-skills:ci-cd-and-automation`
**Depends on:** T01

**Objective:** Every push runs tests; today's engine outputs are frozen as golden files so the TypeScript port can prove parity.

**Files:** `.github/workflows/ci.yml`, `test/fixtures/sites/*` (first 6 fixtures from 06-testing §3: good-local-business, neglected-business, spa-js-only, ecommerce-store, coaching-institute, form-get), `test/golden/v1/*.json`, `scripts/make-golden-v1.mjs`.

**Technical requirements:** GitHub Actions on push and PR: Node 22 and 24 matrix, `npm ci`, `npm test`. The golden script runs `analyzeSite()` on each fixture with fixed `now` and fixed `page` timings, then writes JSON with sorted keys.

**Acceptance criteria:**
- AC-1 CI passes on the branch and shows in the PR.
- AC-2 6 fixtures and 6 golden files exist; rerunning the script produces no diff.
- AC-3 A test compares current output with golden files (fails on any difference).

**Testing:** Push the branch, link the green CI run in the progress note.

---

### T03 — Next.js app shell with the existing quick check · Phase 1 · Size M

**Skills:** `agent-skills:frontend-ui-engineering`, `agent-skills:incremental-implementation`
**Depends on:** T02. Needs decision D1 confirmed.

**Objective:** Move the app to Next.js (App Router, TypeScript strict) with today's home page and single-site report working identically, served from the same Vercel project.

**Scope:** in: scaffolding, the home and report UI ported to React components, `/api/scan` route handler wrapping the **existing JS engine** (imported as is), CSP and security headers, ESLint/Prettier, vitest. Out: engine port (T04), database (T06).

**Files:** `package.json`, `next.config.ts`, `tsconfig.json`, `app/layout.tsx`, `app/page.tsx`, `app/api/scan/route.ts`, `components/report/*`, `app/globals.css` (from `public/style.css`), `middleware.ts` (CSP nonce), `.eslintrc`, move `public/og.png`, `public/favicon.svg`; delete `public/app.js`, `public/index.html`, `dev-server.mjs`, `api/scan.js` only after parity is shown; `vercel.json` (remove static output config).

**Technical requirements:**
1. Render scanned data only as React text; add ESLint rule `react/no-danger` as error.
2. CSP with per-request nonce: `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'unsafe-inline'` (Next.js needs inline styles; document why); `img-src 'self' data:`; `connect-src 'self'`; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`. Keep the other headers from `vercel.json`.
3. Keep the `?url=` deep link behaviour for now (T09 replaces it).
4. Keep the calculator, WhatsApp text, fix list copy and print behaviour.

**Expected behaviour:** A user cannot tell the difference except faster navigation.

**Acceptance criteria:**
- AC-1 `GET /api/scan?url=` returns JSON identical in shape to today's for the fixture server (integration test).
- AC-2 Playwright: scanning a fixture shows the score, top fixes, categories and all checks; copy-fix-list text equals today's format.
- AC-3 Response headers on `/` include the CSP with a nonce, HSTS, nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy.
- AC-4 Home route JS ≤ 90 KB compressed (report in progress note from `next build` output).
- AC-5 axe: no serious/critical violations on home and report.
- AC-6 CI runs lint, typecheck, unit tests, build.

**Testing:** `npm run lint && npm run typecheck && npm test && npm run build`; Playwright against `next start`.

---

### T04 — Port the engine to TypeScript with parity · Phase 1 · Size M

**Skills:** `agent-skills:test-driven-development`, `agent-skills:code-simplification`
**Depends on:** T03

**Objective:** Move `lib/safeFetch.js` and `lib/analyze.js` into `lib/engine/` as typed modules (structure in 03-architecture §5) with **identical outputs** to the golden v1 files.

**Files:** `lib/engine/fetch/{safeFetch,ip}.ts`, `lib/engine/crawl/discover.ts`, `lib/engine/checks/**` (one file per check, same ids), `lib/engine/checks/registry.ts`, `lib/engine/scoring/v1.ts`, `lib/engine/analyzeSite.ts`, tests under `test/unit/engine/**`; remove old `lib/*.js` at the end.

**Technical requirements:**
1. Implement the `CheckDef` contract (04-methodology §4.4) while keeping v1 statuses (no `unknown` yet: T05 does that).
2. Pure functions; `now` injected.
3. Note behaviour you consider wrong (for example the Firebase form detection) in the progress note, but **keep parity**; fixes come in T05/T15.
4. Port all 9 original tests plus the T01 SSRF tests.

**Acceptance criteria:**
- AC-1 Golden v1 comparison passes for all fixtures (byte-identical JSON after key sorting).
- AC-2 `/api/scan` uses the TS engine; old JS files deleted.
- AC-3 ≥ 90 % line coverage on `lib/engine/**`.
- AC-4 No `any` in engine types.

**Testing:** `npm test -- --coverage`; paste the coverage summary.

---

### T05 — Scoring v2: unknown/na statuses, 6 categories, evidence metadata · Phase 1 · Size M

**Skills:** `agent-skills:test-driven-development`
**Depends on:** T04

**Objective:** Implement 04-methodology §1, §4.2, §5.1–5.2 for the existing checks: five statuses, source type and confidence, six categories, coverage, and v2 single-site scoring. Re-categorise `image_alt` to `find`; `email_exposed` becomes info-only.

**Files:** `lib/engine/checks/types.ts`, all existing check files, `lib/engine/scoring/site.ts`, `lib/engine/analyzeSite.ts`, `test/golden/v2/*`, report components (status "Unknown" grey style and label, badges "Seen on the site"/"Google data").

**Technical requirements:**
1. JavaScript-built pages: content checks return `unknown` with reason instead of downgraded `warn` (replace the post-processing block from v1).
2. Category list and weights from 04-methodology §4.2 in one config module.
3. Output adds `scoringVersion: '2.0.0'`, `catalogueVersion`, per-category `coverage`, per-finding `sourceType`, `confidence`, `checkVersion`.
4. Legacy `/api/scan` response keeps old field names; adds the new ones.
5. Priority for the quick check uses the §5.7 bands (single-site version: P0 rule, then gain/effort).

**Acceptance criteria:**
- AC-1 Property tests 1–3 and 8 from 06-testing §4 pass.
- AC-2 spa-js-only fixture: no content check is `fail`; those checks are `unknown`; score excludes them; coverage < 1.
- AC-3 good-local-business still ≥ 90; neglected-business < 50.
- AC-4 v2 golden files created and reviewed (diff summary vs v1 in the progress note, explaining each change).
- AC-5 UI shows Unknown with grey styling and the text label "Couldn't check", plus source badges.
- AC-6 The security-headers fix no longer outranks weight-3 issues on a fixture reproducing the v6-solutions case (01-audit §4.2).

**Testing:** unit, property, golden; Playwright snapshot of a report with unknowns.

---

### T06 — Supabase schema, RLS and data access · Phase 1 · Size M

**Skills:** `agent-skills:api-and-interface-design`, `agent-skills:security-and-hardening`
**Depends on:** T05. Needs D2 confirmed and a Supabase project created **by the owner** (ask; do not create accounts).

**Objective:** Create the database from 03-architecture §7 with RLS and typed queries; local development with the Supabase CLI.

**Files:** `supabase/config.toml`, `supabase/migrations/0001_init.sql`, `0002_rls.sql`, `lib/db/{client.server.ts,client.service.ts,types.gen.ts}`, `lib/db/queries/*.ts`, `test/integration/db/*.test.ts`, `.env.example`.

**Technical requirements:**
1. All tables, enums-as-check-constraints, indexes: `sites(host)`, `findings(site_scan_id)`, `site_scans(site_id, finished_at desc)`, `reports(share_token)`, `rate_limits(bucket, window_start)`.
2. RLS: owners via `projects.owner_id = auth.uid()` joins; anonymous analyses readable only through a `security definer` function taking a share token; service role for jobs.
3. Generated types (`supabase gen types typescript`) committed.
4. Storage buckets `pages` (private) and `reports` (private), lifecycle note for 30-day HTML retention (scheduled cleanup function if lifecycle rules are unavailable).

**Acceptance criteria:**
- AC-1 `supabase db reset` applies migrations cleanly.
- AC-2 RLS test (06-testing §5) passes for every table.
- AC-3 Share-token function returns exactly one report; wrong token returns nothing; timing does not depend on prefix (use equality on a hashed token column).
- AC-4 No service-role usage outside `lib/db/client.service.ts` and job handlers (lint rule or grep test).

**Testing:** `supabase start`; `npm run test:integration`.

---

### T07 — Sign-in (magic link) and Turnstile · Phase 1 · Size S

**Skills:** `agent-skills:security-and-hardening`, `agent-skills:frontend-ui-engineering`
**Depends on:** T06

**Objective:** Email magic-link sign-in with `@supabase/ssr` cookies; the S8 sign-in sheet; Turnstile on anonymous scan start.

**Files:** `app/sign-in/*`, `components/auth/SignInSheet.tsx`, `lib/auth/*`, `middleware.ts`, `lib/security/turnstile.ts`, `app/api/scan/route.ts` (token check), tests.

**Acceptance criteria:**
- AC-1 Sign-in, sign-out and session refresh work locally (Supabase Inbucket) and in preview.
- AC-2 Interrupted flow resumes: entering a URL, signing in from the sheet, and returning lands on the same step with values kept.
- AC-3 Anonymous scan without a valid Turnstile token returns 403 `bot_check_failed` (server verifies with the secret, idempotency key respected); signed-in users skip Turnstile.
- AC-4 Cookies are httpOnly, Secure, SameSite=Lax.

**Testing:** Playwright with Turnstile test keys (always-pass and always-fail keys documented by Cloudflare).

---

### T08 — Durable rate limits, cost ledger and spend circuit breaker · Phase 1 · Size S

**Skills:** `agent-skills:security-and-hardening`, `agent-skills:observability-and-instrumentation`
**Depends on:** T06

**Objective:** Implement 03-architecture §10.4 and §10.6.

**Files:** `lib/security/{rateLimit,spend}.ts`, `lib/providers/withLedger.ts`, `config/limits.ts`, `supabase/migrations/0003_ops.sql` (atomic increment function), tests.

**Technical requirements:** an atomic `increment_rate_limit(bucket, window_seconds, max)` SQL function returning allowed/remaining; a `withLedger(provider, op, fn, estimateCost)` wrapper that checks the daily cap before the call and records a `provider_calls` row after; caps from config; an 80 % alert hook (log + email to the owner address from env).

**Acceptance criteria:**
- AC-1 Concurrent test: 20 parallel requests with limit 5 → exactly 5 allowed.
- AC-2 With the cap reached for a provider, calls throw `ProviderDisabled` and callers degrade (unit-tested with a fake provider).
- AC-3 Ledger rows record provider, op, units, cost, latency, cache_hit.
- AC-4 Limits from 03-architecture §10.4 are enforced in `/api/scan` and project endpoints.

**Testing:** integration tests against local Supabase.

---

### T09 — Saved single-site reports and share links · Phase 1 · Size M

**Skills:** `agent-skills:frontend-ui-engineering`, `agent-skills:api-and-interface-design`
**Depends on:** T07, T08

**Objective:** Quick checks are stored as analyses; reports open at `/scan/[id]` and `/r/[token]` without re-scanning; privacy copy updated.

**Files:** `app/api/v1/scans/route.ts`, `app/scan/[id]/page.tsx`, `app/r/[token]/page.tsx`, `lib/db/queries/reports.ts`, `app/privacy/page.tsx`, `app/terms/page.tsx`, `app/bot/page.tsx`, footer copy, tests.

**Technical requirements:**
1. Anonymous scans: an `anon_key` cookie (random, hashed in DB) links the scan to the browser for 90 days.
2. Share token = 32 random bytes base64url; store a SHA-256 hash; show the raw token only in the link.
3. Old `/?url=` links: show a "Check this site" pre-filled home instead of auto-scanning.
4. The 24-hour site cache (FR-12) for single-site scans: reuse a `site_scan` for the same host and catalogue version from the last 24 h unless `force` (rate limited 1/h).
5. Footer: replace "Scans are not stored" with the new privacy line (05-ux S1 #10); privacy policy page covers what is stored, retention (03-architecture §7) and deletion.
6. `/bot` page explains LeadLeakBot, robots.txt support and a contact for opt-out.

**Acceptance criteria:**
- AC-1 Opening a share link triggers zero fetches to the scanned site (integration test with fixture server request counter).
- AC-2 Share pages are server-rendered with `noindex`.
- AC-3 Second scan of the same host within 24 h returns instantly with "Checked {time} ago" and a "Check again" button.
- AC-4 Privacy, terms and bot pages exist and are linked in the footer.

**Testing:** integration plus Playwright.

---

### T10 — Job pipeline: QStash, state machines, reaper · Phase 2 · Size M

**Skills:** `agent-skills:api-and-interface-design`, `agent-skills:observability-and-instrumentation`
**Depends on:** T09. Needs D4 confirmed and a QStash account created **by the owner**.

**Objective:** Implement 03-architecture §6 (state machines, fan-out, completion detection, reaper) with QStash in production and an inline mode locally.

**Files:** `lib/jobs/{enqueue,stateMachine}.ts`, `lib/jobs/handlers/{scanSite,synthesise,discover}.ts` (discover/synthesise as stubs now), `app/api/jobs/*/route.ts`, `app/api/cron/reaper/route.ts`, `vercel.json` (cron), `jobs_log` writes, tests.

**Technical requirements:**
1. `enqueue(kind, body)`: QStash publish with retries 2 and deduplication id `kind:siteScanId:attempt`; `JOBS_MODE=inline` calls the handler directly (local and tests).
2. Handlers verify signatures (current and next keys), are idempotent and enforce a 120 s budget with `AbortController`.
3. Completion detection in one SQL transaction (`select … for update` on the analysis row).
4. Reaper: every 10 minutes, re-enqueue site scans stuck > 5 min (max 2 attempts), then fail them; finish analyses as `partial` per §6.2.
5. The single-site scan moves onto the pipeline (one site job) with the same UI.

**Acceptance criteria:**
- AC-1 State transitions match the diagrams; illegal transitions throw (unit tests).
- AC-2 Duplicate delivery of the same message does not duplicate findings.
- AC-3 Killing a handler mid-run (test: throw after half the work) results in a retry and a correct final state.
- AC-4 An analysis with one blocked competitor completes as `partial`.
- AC-5 Unsigned requests to job endpoints return 401.

**Testing:** integration with inline mode; one manual QStash run on preview, logged in the progress note.

---

### T11 — Crawler: robots.txt, sitemap, key pages, link sample, politeness · Phase 2 · Size M

**Skills:** `agent-skills:test-driven-development`, `agent-skills:performance-optimization`
**Depends on:** T10

**Objective:** Implement 04-methodology §4.1 steps 1, 2, 4, 5, 6 within the budgets.

**Files:** `lib/engine/fetch/{robots,politeness}.ts`, `lib/engine/crawl/{keyPages,sitemap,linkSample}.ts`, `lib/jobs/handlers/scanSite.ts`, fixtures `blocked-bot`, `no-sitemap-robots-block-all`, `enterprise-brand`, tests.

**Technical requirements:**
1. robots.txt parser supporting groups, `Allow`/`Disallow` longest-match, wildcards `*` and `$`, `Sitemap:` lines; cache per host per scan; a fetch failure or 4xx = allow all, 5xx = treat as disallow for extra pages (Google's convention).
2. Per-host limiter: ≤ 2 concurrent requests, ≥ 250 ms between starts; budget counters (40 requests, 15 MB).
3. Sitemap: handle index files (one level), gzip, cap 200 URLs sampled.
4. Key page selection scored by link text and URL keywords from the profile vocabulary (generic until T16), nav/footer location bonus; ≤ 10 pages.
5. Link sample: HEAD, then ranged GET fallback; ≤ 20.
6. Blocked detection: 403/429/503 with bot-challenge markers (e.g. Cloudflare challenge page signatures) → `blocked`, findings `unknown`.

**Acceptance criteria:**
- AC-1 robots.txt unit tests cover the cases in Google's robots.txt specification examples (longest match, Allow vs Disallow tie → Allow).
- AC-2 No request is ever made to a disallowed path (fixture server asserts).
- AC-3 Budgets hold on the `5,000 links` hostile fixture.
- AC-4 `enterprise-brand` fixture: model pages and booking page selected as key pages.
- AC-5 `blocked-bot` fixture: site scan status `blocked`, all content checks `unknown`.

---

### T12 — Renderer: Cloudflare Browser Run adapter · Phase 2 · Size S

**Skills:** `agent-skills:source-driven-development`, `agent-skills:security-and-hardening`
**Depends on:** T10. Needs D3 confirmed and Cloudflare credentials from the owner.

**Objective:** Rendered mobile home page HTML and above-fold screenshot through the `Renderer` interface; content checks use rendered HTML when raw looks JavaScript-built; `cta_above_fold`, `horizontal_scroll`, `intrusive_popup` get their inputs.

**Files:** `lib/providers/renderer.ts`, `lib/providers/browserRun.ts`, `lib/providers/renderer.fake.ts`, `lib/jobs/handlers/scanSite.ts`, `lib/engine/analyzeSite.ts` (rendered basis), tests with recorded responses.

**Technical requirements:**
1. Read the current Cloudflare Browser Run REST docs first and cite the endpoint URLs used in the progress note (the docs were renamed from "Browser Rendering" in 2026). Use quick actions for HTML content and screenshot (or a single call that can return both, if offered); viewport 390×844, `deviceScaleFactor` 2, user agent including `LeadLeakBot`, 30 s timeout, block media/fonts to save time where options allow.
2. For layout checks, obtain element boxes: if the REST API offers element/scrape output with bounding boxes, use it; otherwise use the screenshot plus rendered HTML heuristics and set confidence `medium`. Document the choice.
3. Validate the URL with our SSRF rules before sending.
4. Store the screenshot in Storage `pages/{siteScanId}/home-mobile.png`.
5. Ledger: browser seconds per call.

**Acceptance criteria:**
- AC-1 With the fake renderer, `spa-js-only` checks use the rendered basis and resolve from `unknown` to real statuses.
- AC-2 Renderer failure → checks needing it are `unknown`; the scan still completes.
- AC-3 Contract test parses a recorded real response.
- AC-4 No Cloudflare token in client bundles.

---

### T13 — PageSpeed Insights adapter and speed/experience metrics · Phase 2 · Size S

**Skills:** `agent-skills:web-performance-auditor` agent for review, `agent-skills:source-driven-development`
**Depends on:** T10

**Objective:** PSI v5 mobile and desktop for the home page; store CWV field data (URL, falling back to origin) and Lighthouse categories/audits as `metrics` with `google_data` source; implement `cwv_field`, `lab_performance`, `page_weight` (PSI), `image_optimisation`, `seo_lighthouse`, `a11y_lighthouse`, `tap_targets`, `font_legible`.

**Files:** `lib/providers/psi.ts`, `psi.fake.ts`, `lib/engine/checks/speed/*`, `lib/engine/checks/experience/*`, fixtures `test/fixtures/psi/*.json` (record 3 real responses: with field data, origin-only, none).

**Technical requirements:** `category=performance&category=accessibility&category=seo&category=best-practices`, `strategy=mobile|desktop`, key from env; timeout 60 s; one retry on 429/5xx with jitter; field thresholds per 04-methodology; lab results confidence `medium`; cache PSI per URL for 24 h. Audit IDs: verify current Lighthouse audit IDs from the recorded responses (for example `target-size`, `font-size`, `total-byte-weight`, `uses-optimized-images`, `modern-image-formats`, `uses-responsive-images`, `offscreen-images`) rather than assuming.

**Acceptance criteria:**
- AC-1 No field data → `cwv_field` is `unknown` (not fail) and the UI says "Google doesn't have enough visitor data for this site".
- AC-2 Each recorded fixture maps to expected statuses (unit tests).
- AC-3 PSI failure leaves PSI-based checks `unknown`, and `page_weight` falls back to the HTML heuristic with confidence `medium`.
- AC-4 Desktop results are stored as metrics but only mobile drives statuses (documented).

---

### T14 — New checks batch A: findability · Phase 2 · Size M

**Skills:** `agent-skills:test-driven-development`, `searchfit-seo:technical-seo` (reference only)
**Depends on:** T11

**Objective:** Implement ★ checks in the `find` table of 04-methodology §4.3: `robots_txt`, `sitemap`, `duplicate_titles`, `heading_structure`, `canonical`, `schema_valid`, `landing_page_coverage`, `internal_linking`.

**Files:** `lib/engine/checks/find/*.ts`, fixtures, tests.

**Acceptance criteria:**
- AC-1 Each check has unit tests for pass, warn, fail, unknown and (where applicable) na.
- AC-2 Templates (title/why/fix/compare/effort) written in plain language per 05-ux §4; Supervisor reads every string.
- AC-3 `landing_page_coverage` counts dedicated pages on `enterprise-brand` (≥ 3) and `neglected-business` (0) correctly, with matched URLs listed in evidence.
- AC-4 Golden files updated with a reviewed diff.

---

### T15 — New checks batch B: conversion and trust, market profiles · Phase 2 · Size M

**Skills:** `agent-skills:test-driven-development`
**Depends on:** T11, T12

**Objective:** Implement ★ checks in `reach` and `trust` (cta_above_fold, cta_in_nav, booking_path, live_chat, enquiry_depth, pricing_visible, address_visible, privacy_policy, about_page, social_proof) plus market profiles (`IN`, `US`, `GB`, `AE`, `generic`) with `libphonenumber-js`, and fix the Firebase/form-service over-detection (form-service evidence must come from the form element or a script whose endpoint the form uses).

**Files:** `lib/engine/checks/reach/*`, `lib/engine/checks/trust/*`, `lib/engine/profiles/markets/*.json`, `lib/engine/profiles/load.ts`, tests.

**Acceptance criteria:**
- AC-1 Each check: unit tests for all statuses including `unknown` when its inputs are missing.
- AC-2 Phone detection: valid Indian, US, UK and UAE numbers in common formats detected; dates and order numbers not detected (≥ 20 negative cases).
- AC-3 WhatsApp weight and applicability change with market (test IN vs US).
- AC-4 A page loading the Firebase SDK with a form that has no action is no longer reported as "handled by Firebase".
- AC-5 Live-chat signatures list kept in a data file with a source comment per entry.

---

### T16 — Industry profiles · Phase 2 · Size S

**Skills:** `agent-skills:api-and-interface-design`
**Depends on:** T14, T15

**Objective:** 04-methodology §3.1: profile schema (zod), 10 starter profiles, resolution (catalogue defaults ← profile overrides), profile selection UI (manual chip; detection arrives in T20).

**Files:** `lib/engine/profiles/industries/*.json`, `lib/engine/profiles/schema.ts`, `lib/engine/profiles/resolve.ts`, `components/compare/IndustryChip.tsx`, tests.

**Acceptance criteria:**
- AC-1 Every profile validates against the schema in CI.
- AC-2 Switching `generic` → `automotive` changes `booking_path` weight and vocabulary, and `map` becomes `na` (unit test).
- AC-3 No company or brand names appear in profiles or code (grep test for a list of example brands from the brief: Volkswagen, Hyundai, Maruti, Honda, Toyota, Kia, Tanishq).
- AC-4 `profile_version` stored on analyses.

---

### T17 — Comparative engine · Phase 2 · Size M

**Skills:** `agent-skills:test-driven-development`
**Depends on:** T16

**Objective:** Pure implementation of 04-methodology §5.3–5.7: common basis, comparison scores, ranks with ties, category ranks, gap breakdown, path to next rank and leader, feature matrix, priority bands and action plan buckets.

**Files:** `lib/engine/scoring/{compare,gaps,path,priority,features}.ts`, `test/unit/scoring/*` (including property tests).

**Acceptance criteria:**
- AC-1 All 8 properties in 06-testing §4 pass with fast-check (≥ 500 runs each).
- AC-2 The worked example in 04-methodology §5.8 is a unit test with the exact numbers.
- AC-3 "Provisional" flag and the limiting sites are computed when basis < 60 %.
- AC-4 Excluding a site recomputes ranks without re-scan (function-level test).
- AC-5 Priority bands follow §5.7 exactly, including the P0 list.

---

### T18 — Comparison flow and deterministic report (manual competitors) · Phase 2 · Size L

**Skills:** `agent-skills:frontend-ui-engineering`, `agent-skills:accessibility-engineering`, `dataviz`
**Depends on:** T17

**Objective:** Screens S1 (compare entry), S2 (manual-only version: add competitor URLs), S3 (progress), S4 (sections 1–11, 13–14 with template text), using the API in 03-architecture §8.1.

**Files:** `app/compare/**`, `components/compare/**` (RankLadder, HeatTable, GapCard, PathCard, FeatureMatrix, RecommendationCard, ActionPlan, SourceBadge, MethodPanel), `app/api/v1/projects/**`, `app/api/v1/analyses/**`, `lib/ai/templates.ts` (template recommendations from findings and gaps), tests.

**Technical requirements:**
1. Template recommendations: group findings by check across sites → one recommendation per failing client check where at least one competitor passes, using `compare` templates; priority from T17.
2. Charts are SVG components with text alternatives; no chart library.
3. Mobile layouts per 05-ux S4 (category picker for the heat table).
4. Report payload endpoint returns the §8.3 shape; the page renders from it (server component for share links).
5. Limits: competitors per plan (FR-3) enforced server-side.

**Acceptance criteria:**
- AC-1 E2E: enter client + 3 competitor fixtures → progress → report with every listed section present.
- AC-2 Gap card numbers sum to the score difference shown (within display rounding, with "smaller differences" line).
- AC-3 Every number on the page has a source badge or is a LeadLeak score (Supervisor visual check plus a test that renders badges for findings and metrics).
- AC-4 360 px screenshots: no horizontal scroll, tap targets ≥ 44 px (Playwright check).
- AC-5 axe: no serious/critical violations.
- AC-6 NFR-1 timing on preview with fakes ≤ 30 s; with real providers on 6 public sites ≤ 180 s (measured once, logged).
- AC-7 Report renders fully with AI disabled (it always is in this task).

---

### T19 — Claude client wrapper (`Llm` adapter) · Phase 3 · Size S

**Skills:** `claude-api` (load first; follow it exactly), `agent-skills:security-and-hardening`
**Depends on:** T18. Needs D6 confirmed and an Anthropic API key from the owner.

**Objective:** One adapter implementing 03-architecture §9.3: typed tasks with zod schemas → structured outputs, effort per task, refusal and stop-reason handling, server-side fallbacks, prompt caching, `ai_cache`, ledger, and a fake.

**Files:** `lib/providers/anthropic.ts`, `lib/providers/llm.fake.ts`, `lib/ai/{schemas,run}.ts`, `lib/ai/prompts/_system.md`, tests.

**Acceptance criteria:**
- AC-1 Model IDs come from config (`claude-opus-5-5`, optional `claude-haiku-5-5` for A2) with no date suffixes.
- AC-2 `refusal`, `max_tokens` and schema-invalid outputs produce typed errors handled by callers (unit tests with the fake).
- AC-3 Cache hit on identical input returns without an API call (ledger shows `cache_hit`).
- AC-4 Cost per call recorded from `usage` with the price table in config.
- AC-5 No API key reachable from client code.

---

### T20 — Business profile and industry detection (A1) · Phase 3 · Size S

**Skills:** `claude-api`
**Depends on:** T19

**Objective:** A1 per 03-architecture §9.2; prefill the S2 client card (industry chip, location, offerings) and choose the industry profile (≥ 0.6 confidence, else `generic`).

**Files:** `lib/ai/tasks/businessProfile.ts`, `lib/ai/prompts/businessProfile.md`, `lib/jobs/handlers/discover.ts` (first stage), tests with recorded fixtures.

**Acceptance criteria:**
- AC-1 On 20 labelled businesses, the industry profile is correct for ≥ 17 (eval script; real API run only with owner approval and cost printed).
- AC-2 User edits override detection (`industry_source = 'user'`).
- AC-3 Site text is passed in delimited data blocks; the hostile fixture doesn't change the output schema or follow instructions.

---

### T21 — Competitor discovery pipeline · Phase 3 · Size L

**Skills:** `claude-api`, `agent-skills:test-driven-development`
**Depends on:** T20. Needs Serper key (and optionally DataForSEO and Places keys) from the owner.

**Objective:** Implement 04-methodology §2.2 steps 2–8 and the full S2 screen.

**Files:** `lib/providers/{serper,places,dataforseo}.ts` + fakes, `lib/discovery/{queries,gather,filter,score,inspect,classify}.ts`, `lib/engine/profiles/markets/*` (templates, blocklists), `lib/ai/tasks/classifyCandidates.ts`, `app/compare/new/**`, tests.

**Acceptance criteria:**
- AC-1 With fakes: deterministic candidate list and scores for 3 recorded businesses (golden).
- AC-2 Blocklisted domains never appear as direct (unit and eval).
- AC-3 Discovery eval (06-testing §7): precision@5 ≥ 0.8 on the labelled set (owner approves the real-API run).
- AC-4 p90 discovery time ≤ 30 s on preview with real providers (10 runs logged).
- AC-5 Spend circuit breaker: with Serper disabled, S2 shows the manual-add state with an explanation.
- AC-6 Each card shows type, reason and "Found via" evidence.

---

### T22 — Third-party estimates panel (optional, flagged) · Phase 3 · Size S

**Skills:** `agent-skills:source-driven-development`
**Depends on:** T19 (and D5)

**Objective:** DataForSEO `domain_rank_overview`-style organic estimates per site, stored as `metrics` with `third_party_estimate` and shown only in report section 12 per 05-ux, behind `FEATURE_ESTIMATES`.

**Acceptance criteria:**
- AC-1 Estimates never enter any score (test: toggling estimates leaves rankings identical).
- AC-2 Every displayed value shows provider and date with "estimate" wording.
- AC-3 Cost recorded per call from the provider's response `cost` field.

---

### T23 — AI recommendations, summary, validator, fallback (A4, A5) · Phase 3 · Size L

**Skills:** `claude-api`, `agent-skills:doubt-driven-development`
**Depends on:** T21

**Objective:** 03-architecture §9.2 A4/A5, §9.4 validator, §9.5 fallback; synthesis job writes `recommendations` and report `summary`.

**Files:** `lib/ai/tasks/{recommendations,summary}.ts`, `lib/ai/prompts/{recommendations,summary}.md`, `lib/ai/validator.ts`, `lib/jobs/handlers/synthesise.ts`, `test/fixtures/ai/*`, `scripts/eval-ai.ts`, tests.

**Technical requirements:**
1. Input to A4: compact JSON of gap contributions, path, feature matrix, findings (id, check, site, status, evidence summary, template text), profile, market. No raw HTML.
2. Output: `Recommendation[]` per FR-19 with `findingIds`, `competitorSiteIds`, `priority` echoing the deterministic band.
3. Validator rules 1–6; on failure, one retry including the error list; then per-recommendation template fallback (mixed AI/template output allowed; each card labelled).
4. Prompt states: plain language rules (05-ux §4), no numbers except those given, no claims about competitors' traffic, leads or sales.

**Acceptance criteria:**
- AC-1 Validator tests from 06-testing §7 pass at 100 %.
- AC-2 A4/A5 eval on 20 recorded analyses meets the bar (owner-approved run, cost printed).
- AC-3 With the LLM disabled (circuit breaker), the report is complete with templates and says so.
- AC-4 Prompt-injection eval passes.
- AC-5 `generated_by`, `model`, `prompt_version` stored per recommendation.

---

### T24 — Report v2 completion and polish · Phase 3 · Size M

**Skills:** `agent-skills:frontend-ui-engineering`, `design:ux-copy`, `design:accessibility-review`
**Depends on:** T23 (T22 optional)

**Objective:** Finish S4 (summary with AI, strengths/weaknesses/opportunities from data, estimates panel when enabled, "Report a mistake" capture, print stylesheet, WhatsApp/fix-list exports for comparisons) and run the moderated usability test materials.

**Acceptance criteria:**
- AC-1 All 14 sections of 05-ux S4 render from real data; print preview shows all drawers expanded.
- AC-2 WhatsApp message for comparisons: rank, top 3 actions, share link; ≤ 700 characters.
- AC-3 "Report a mistake" stores check id, site, user note.
- AC-4 Lighthouse CI budgets pass on the report route.
- AC-5 Usability test script and consent text in `docs/research/usability-test.md`; results recorded after sessions (owner runs them).

---

### T25 — Account dashboard and history · Phase 4 · Size M
**Depends on:** T24 · **Skills:** `agent-skills:frontend-ui-engineering`
**Objective:** S7: projects list, project page (edit competitors, re-run, history with rank/score sparkline), delete project (FR-26, FR-27).
**Acceptance criteria:** AC-1 Re-run creates a new analysis and keeps old reports unchanged. AC-2 Delete removes DB rows and Storage objects (integration test). AC-3 History chart has a table alternative.

### T26 — Monitoring and alerts · Phase 4 · Size M
**Depends on:** T25 · **Skills:** `agent-skills:observability-and-instrumentation`
**Objective:** FR-28: Vercel cron enqueues due projects; change detection compares the latest two analyses (rank change, category change ≥ 5 points, any check pass→fail on client, new competitor features); email via Resend with plain-language summary and link; AI used only to phrase the summary when changes exist (template otherwise).
**Acceptance criteria:** AC-1 No email when nothing meaningful changed. AC-2 Unsubscribe link works. AC-3 Monitoring respects plan limits and spend caps.

### T27 — Plans, entitlements and billing · Phase 4 · Size M
**Depends on:** T25; needs D9 · **Skills:** `agent-skills:security-and-hardening`
**Objective:** FR-29: plan table, entitlement checks in one module, checkout and webhooks for the chosen gateway (test mode first), one-off report purchase.
**Acceptance criteria:** AC-1 Limits enforced server-side for every entry point. AC-2 Webhook signature verified; replay-safe. AC-3 Downgrade keeps data, blocks over-limit actions with a clear message. AC-4 No card data touches our servers.

### T28 — Agency white-label PDF and workspace · Phase 5 · Size M
**Depends on:** T27
**Objective:** FR-30: agency branding (name, logo upload validated as PNG/SVG-sanitised, contact), server-generated PDF (Browser Run PDF quick action or print route) of the report with agency branding and without LeadLeak branding on agency plans.
**Acceptance criteria:** AC-1 Uploaded SVGs are sanitised (no scripts). AC-2 PDF matches the web report content. AC-3 Branding appears only for agency-plan workspaces.

### T29 — Bulk prospect scans · Phase 5 · Size M
**Depends on:** T28
**Objective:** FR-31: upload a CSV (≤ 200 domains), queue single-site scans at a controlled rate, results table sortable by score and "biggest P0/P1 count", per-row WhatsApp message.
**Acceptance criteria:** AC-1 CSV validated; invalid rows reported. AC-2 Per-host politeness and global rate respected (no more than 20 concurrent site jobs per account). AC-3 Counts against plan quota.

### T30 — Report Q&A (A6) · Phase 5 · Size M
**Depends on:** T23 · **Skills:** `claude-api`
**Objective:** FR-32 / S9 with grounding: answers cite finding IDs; questions outside the report get `outOfScope`; validator rules 1–4 apply; per-user daily question limit.
**Acceptance criteria:** AC-1 Eval of 30 questions (20 answerable, 10 not): ≥ 90 % correct grounding, 100 % refusals on out-of-scope fabrication prompts. AC-2 Answers render as text only.

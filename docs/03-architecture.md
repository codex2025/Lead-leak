# 03 — Architecture

## 1. Technical feasibility

| Capability | Feasible? | How | Main limitation |
|---|---|---|---|
| Analyse public pages (HTML) | Yes, proven | Existing SSRF-safe fetcher | Some sites block bots (→ `unknown`) |
| JavaScript-rendered content and screenshots | Yes | Cloudflare Browser Run REST API | Cost per browser-second; some sites block datacentre browsers |
| Core Web Vitals | Yes | PageSpeed Insights API: real-user Chrome data (CrUX) when Google has enough traffic for the site, otherwise Lighthouse lab results | Small sites usually have no field data, so lab only, which varies run to run |
| Accessibility and mobile usability | Mostly | Lighthouse accessibility audits from PSI, plus our own DOM checks | Automated checks catch roughly a third of real accessibility problems; say so |
| Competitor discovery | Yes, with review | Google results via Serper + AI classification + optional DataForSEO and Google Places | Never perfect; the user review step is mandatory |
| Competitor traffic | **Only as estimates** | DataForSEO Labs organic traffic estimates | Estimates, often far off for small sites. Never shown as fact; never scored. |
| Competitor leads and conversion rates | **No** | Not observable from outside. Only the user's own numbers in the calculator. | — |
| Industry independence | Yes | Industry profiles as data (04-methodology §3) | Profile quality improves with use |
| AI recommendations without fabrication | Yes, with guardrails | Structured outputs + evidence IDs + validator + template fallback | Validator must be strict; some good prose will be rejected |
| Concurrent scans at scale | Yes | Queue with one job per site; serverless fan-out | Provider rate limits (PSI 25k/day, about 240/min) |

## 2. Architectural principles

1. **Facts, then interpretation.** `engine` (deterministic, pure, versioned) produces findings, metrics and scores. `ai` only reads those and writes text. AI output never changes a score.
2. **Ports and adapters.** Every external service sits behind an interface in `lib/providers/` with a real adapter and a fake. Tests never hit the network unless explicitly marked live.
3. **One job per site.** A comparison fans out into independent site jobs; one slow or blocked site never blocks the report.
4. **Cache by site, not by user.** A site scanned in the last 24 hours is reused across all analyses. This cuts cost and load on competitors' servers.
5. **Start serverless, keep an exit.** Everything runs on Vercel functions plus managed services. If rendering or crawling outgrows that, the `Renderer` and job handlers move to a container worker without touching the engine.

## 3. System overview

```
                         ┌──────────────────────────── Vercel (Next.js, region bom1) ────────────────────────────┐
 Browser ──HTTPS──▶      │  App routes (React)        Public API /api/v1/*        Job handlers /api/jobs/*      │
 (mobile-first UI)       │  - home, report, account   - projects, competitors     - discover                    │
                         │  - share /r/[token]        - analyses, report          - scan-site                   │
                         │                            - legacy /api/scan          - synthesise                  │
                         └──────┬───────────────────────────┬─────────────────────────────▲───────────────────────┘
                                │ Supabase JS (RLS)         │ enqueue                      │ signed HTTP push
                                ▼                           ▼                              │
                     ┌────────────────────┐        ┌─────────────────┐                     │
                     │ Supabase (Mumbai)  │        │ Upstash QStash  │─────────────────────┘
                     │ Postgres + Auth +  │        │ retries, delays │
                     │ Storage (HTML,     │        └─────────────────┘
                     │ screenshots, PDFs) │
                     └────────────────────┘
       Outbound from job handlers (all behind lib/providers/*):
         safeFetch ──▶ analysed websites (SSRF-safe, robots.txt-aware)
         Browser Run ──▶ Cloudflare-hosted Chromium (rendered HTML, screenshot)
         PSI API ──▶ Google (Core Web Vitals, Lighthouse)
         Serper ──▶ Google search results            DataForSEO ──▶ estimates, SEO competitors
         Places API ──▶ local businesses (optional)  Anthropic API ──▶ classification, recommendations
         Resend ──▶ email (magic link via Supabase; alerts in Phase 4)    Sentry ──▶ errors
```

## 4. Technology choices

| Layer | Choice | Why | Rejected alternatives |
|---|---|---|---|
| Frontend | **Next.js (App Router) + TypeScript + plain CSS modules** (D1) | Routing, server-rendered share pages, auth integration, same Vercel deploy. Plain CSS keeps the current light design and the strict CSP; no UI kit needed. | Keep vanilla JS: fine for one page, painful for accounts, report routes and comparisons. SPA plus separate API: two deploys for no gain. |
| Charts | Hand-written SVG components (bars, rank ladder, heat table) | Few, simple charts; no 100 KB chart library; CSP-friendly | Chart.js / Recharts (bundle size) |
| Backend | Next.js route handlers on Vercel Fluid compute (Node 22+) | Up to 300 s on Hobby and 800 s on Pro per invocation; one site job takes 20–60 s | Separate Express server (extra hosting) |
| Database / auth / files | **Supabase** Postgres + Auth (magic link) + Storage (D2) | One vendor; row-level security; Mumbai region; generous free tier | Neon + Auth.js + S3 (three vendors) |
| Queue | **Upstash QStash** (D4) | HTTP push into serverless with retries, delays, signatures; pay per message | pg-boss / graphile-worker (need an always-on worker); Inngest (more concepts than needed) |
| Rendering | **Cloudflare Browser Run REST** (D3) | No Chromium on our servers, so browser-based SSRF cannot reach our network; 10 browser-hours/month included on Workers Paid, then US$0.09/hour | Self-hosted Playwright (needs a container and an egress proxy, e.g. Stripe's Smokescreen); keep as the scale-up path |
| Performance | **Google PageSpeed Insights API v5** | Free (about 25,000 requests/day per project); includes CrUX field data and Lighthouse | Running Lighthouse ourselves (heavy) |
| Search results | **Serper** (D5) | About US$1 per 1,000 searches at entry, falling to about US$0.30; 2,500 free | SerpAPI (about 10× the price); DataForSEO SERP (cheaper in queue mode but slower) |
| SEO estimates | **DataForSEO Labs** (optional, D5) | Pay-as-you-go estimates (about US$0.012 per task + per item; Labs prices rose 20 % in 2026) | Similarweb / Semrush APIs (enterprise contracts) |
| Local businesses | Google Places API (New) Text Search, optional | Best local coverage; 5,000 free Pro calls/month, then about US$32 per 1,000 | — |
| AI | **Anthropic Claude API**, official `@anthropic-ai/sdk` (D6) | Structured outputs, prompt caching, server-side refusal fallbacks | — |
| Email | Resend (Supabase SMTP for magic links; alerts in Phase 4) | Simple API, free tier | — |
| Bot protection | Cloudflare Turnstile on anonymous scans | Free, privacy-friendly | reCAPTCHA |
| Errors | Sentry (free tier) | Standard | — |
| CI | GitHub Actions + Vercel preview deploys | Already on GitHub and Vercel | — |
| Testing | `vitest` (unit/integration), Playwright Test (e2e), `@axe-core/playwright` | Fast, TypeScript-native | — |

**Library rules:** new runtime dependencies need a reason in the task's completion note. Preferred: `ipaddr.js` (IP classification), `tldts` (registrable domain), `libphonenumber-js` (phones), `node-html-parser` (keep; fast) or `parse5` where spec-correct parsing matters, `zod` (validation), `@upstash/qstash`, `@supabase/supabase-js`, `@anthropic-ai/sdk`.

## 5. Repository structure (target)

Single Next.js app in the existing repo; the old `api/`, `lib/`, `public/` are migrated, then removed (T03–T04).

```
app/
  (marketing)/page.tsx            home: one input
  scan/[id]/page.tsx              single-site report (saved)
  compare/new/page.tsx            competitor review
  compare/[id]/page.tsx           progress → comparison report
  r/[token]/page.tsx              public share view (read-only, no re-scan)
  account/…                       projects, history (Phase 4)
  api/scan/route.ts               legacy GET /api/scan?url= (kept, same JSON contract)
  api/v1/…                        public API (§8)
  api/jobs/{discover,scan-site,synthesise}/route.ts   QStash-signed handlers
lib/
  engine/
    fetch/      safeFetch.ts, ip.ts (ipaddr.js), robots.ts, politeness.ts
    crawl/      discover.ts, keyPages.ts, sitemap.ts
    checks/     registry.ts, types.ts, reach/*.ts, trust/*.ts, find/*.ts, experience/*.ts, speed/*.ts, measure/*.ts
    profiles/   industries/*.json, markets/*.json, load.ts
    scoring/    site.ts, compare.ts, gaps.ts, path.ts, priority.ts, features.ts
    analyzeSite.ts                pure: SiteInputs → SiteResult
  providers/    renderer.ts (+browserRun.ts, fake), psi.ts, serper.ts, dataforseo.ts, places.ts, anthropic.ts, email.ts — each with a *.fake.ts
  ai/           prompts/*.md, schemas.ts, tasks/*.ts, validator.ts, templates.ts
  jobs/         enqueue.ts, stateMachine.ts, handlers/*.ts
  db/           client.ts (server/service), queries/*.ts, types.gen.ts
  security/     rateLimit.ts, turnstile.ts, spend.ts
supabase/migrations/*.sql
test/ unit/ integration/ e2e/ fixtures/{sites,psi,serper,…}/ golden/
docs/
```

## 6. Analysis pipeline

### 6.1 State machines

```
analysis:  draft → discovering → awaiting_review → queued → scanning → scoring → synthesising → ready
                                                                 ↘ partial (≥ client + 1 competitor done) ↗
                                 any state → failed (with reason) ; cancelled
site_scan: queued → fetching → rendering → measuring → analysing → done | blocked | failed
```

### 6.2 Flow of a comparison

1. `POST /api/v1/projects` creates the project and the client site; enqueues `discover`.
2. `discover` job: business profile (AI task A1) → candidate search → filter → classify (A2) → store `competitor_candidates`; the analysis goes to `awaiting_review`.
3. The user confirms competitors → `POST /api/v1/projects/:id/analyses` → one `scan-site` message per site (cache hit = mark done immediately).
4. Each `scan-site` job (≤ 120 s budget, idempotent by `site_scan.id`):
   robots.txt → home (safeFetch) → key pages and sitemap → link sample (HEAD) → render home on mobile (Browser Run) → PSI mobile + desktop (in parallel with the above) → `analyzeSite()` → write findings, metrics and category scores → mark done.
5. When the last site job finishes (checked in a transaction: `count(done|blocked|failed) = total`), enqueue `synthesise`.
6. `synthesise`: comparative scoring (pure) → AI recommendations and summary (A4, A5) → validator → template fallback if needed → `ready`. Email the user if they left.
7. A **reaper** (Vercel cron every 10 minutes on Pro) re-queues site jobs stuck over 5 minutes (max 2 retries), then marks them `failed`. If the client and at least one competitor are done, the analysis completes as `partial` with a clear note.

### 6.3 Progress to the browser
The comparison page polls `GET /api/v1/analyses/:id` every 2 s (back-off to 5 s) and shows each site's state. Polling is simple and works everywhere; realtime subscriptions can come later.

## 7. Database architecture (Postgres / Supabase)

All tables have `id uuid primary key default gen_random_uuid()`, `created_at timestamptz default now()`. RLS is on for every table. Users reach only rows whose `project.owner_id = auth.uid()`; job handlers use the service role.

```sql
-- people and plans
profiles(id uuid pk references auth.users, display_name text, plan text default 'free',
         market text default 'IN', created_at)

-- what is being analysed
sites(id, host text unique,             -- normalised registrable host, e.g. 'tanishq.co.in'
      home_url text, first_seen_at, last_scanned_at)

projects(id, owner_id uuid references profiles, name text, client_site_id uuid references sites,
         business_name text, offering text, location text, market text,
         industry_profile text, industry_confidence real, industry_source text check (industry_source in ('detected','user')),
         monitoring text default 'off' check (monitoring in ('off','weekly','monthly')),
         deleted_at timestamptz)

project_sites(id, project_id, site_id, role text check (role in ('client','competitor')),
              competitor_type text check (competitor_type in ('direct','indirect')),
              source text check (source in ('discovered','user')), active boolean default true,
              unique(project_id, site_id))

competitor_candidates(id, project_id, site_id, rank int, type text, -- direct|indirect|marketplace|not_competitor
                      reason text, evidence jsonb,                 -- queries matched, snippets, provider hits
                      sources text[], score real, model text, prompt_version text, accepted boolean)

-- runs
analyses(id, project_id, kind text check (kind in ('single','comparison')),
         status text, status_detail text, scoring_version text, profile_version text,
         requested_by uuid, started_at, finished_at, error text)

site_scans(id, site_id, status text, check_catalogue_version text,
           started_at, finished_at, duration_ms int, coverage real, -- known weight / applicable weight
           blocked_reason text, error text, cache_key text,       -- host + catalogue version + day
           pages_fetched int, bytes_fetched int)

analysis_sites(analysis_id, site_scan_id, site_id, role text, primary key(analysis_id, site_id))

pages(id, site_scan_id, url text, kind text,   -- home|contact|key|sample|robots|sitemap
      status int, final_url text, rendered boolean, ttfb_ms int, bytes int,
      html_path text,                          -- Storage path; raw HTML kept 30 days
      screenshot_path text, content_hash text)

findings(id, site_scan_id, check_id text, check_version int, category text,
         status text check (status in ('pass','warn','fail','unknown','na')),
         weight real, evidence jsonb,            -- {summary, items[], page_urls[]}
         source_type text check (source_type in ('observed','google_data','third_party_estimate','ai_assessment')),
         provider text, confidence text check (confidence in ('high','medium','low')),
         title text, why text, fix text, effort_minutes int)

metrics(id, site_scan_id, key text, value numeric, unit text, -- e.g. lcp_p75_ms, cls_p75, organic_traffic_est
        source_type text, provider text, confidence text, observed_at timestamptz, raw jsonb)

category_scores(site_scan_id, category text, score real, coverage real, primary key(site_scan_id, category))

-- comparison outputs (written by synthesise; immutable once ready)
rankings(analysis_id, site_id, overall_score real, overall_rank int, tie_group int,
         category_ranks jsonb, basis_check_ids text[], primary key(analysis_id, site_id))
gaps(analysis_id, site_id_above, check_id, points real)          -- the gap breakdown
recommendations(id, analysis_id, ordinal int, priority text check (priority in ('P0','P1','P2','P3')),
                problem text, evidence_text text, business_impact text, competitor_comparison text,
                action text, effort_minutes int, expected_benefit text, benefit_is_estimate boolean,
                finding_ids uuid[], competitor_site_ids uuid[],
                generated_by text check (generated_by in ('ai','template')), model text, prompt_version text)
reports(id, analysis_id unique, share_token text unique,          -- 32 bytes, base64url
        visibility text default 'link', summary jsonb, pdf_path text, created_at)

-- operations
jobs_log(id, analysis_id, site_scan_id, kind text, attempt int, status text, duration_ms int, error text)
provider_calls(id, provider text, operation text, units numeric, cost_usd numeric,
               analysis_id uuid, site_scan_id uuid, cache_hit boolean, status text, latency_ms int)
ai_cache(input_hash text pk, task text, model text, prompt_version text, output jsonb, created_at)
rate_limits(bucket text, window_start timestamptz, count int, primary key(bucket, window_start))
```

**Retention:** raw HTML and screenshots 30 days (Storage lifecycle); findings, metrics, scores, rankings and recommendations kept with the report; `provider_calls` 13 months; anonymous single-site analyses 90 days.

**Single-site anonymous scans** use an `analyses` row with `project_id null` and an `anon_key` (hashed cookie value) so the share link works without an account.

## 8. API and integration architecture

### 8.1 Public API (JSON, versioned `/api/v1`)

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /api/scan?url=` | none (Turnstile token header after T07) | Legacy quick check. Same JSON contract as today, plus `reportId` and `shareUrl`. |
| `POST /api/v1/scans` | none / user | Start a single-site scan → `{analysisId}` |
| `POST /api/v1/projects` | user | `{url, businessName?, offering?, location?, market?}` → project; starts discovery |
| `GET /api/v1/projects/:id` | owner | Project, client site, competitors, candidates, discovery status |
| `PUT /api/v1/projects/:id/competitors` | owner | `{add:[url], remove:[siteId]}` (validated, limits enforced) |
| `PATCH /api/v1/projects/:id` | owner | Edit name, industry profile, location |
| `POST /api/v1/projects/:id/analyses` | owner | Start a comparison → `{analysisId}` (limit check, `force` refresh is rate limited) |
| `GET /api/v1/analyses/:id` | owner or share token | Status and per-site progress |
| `GET /api/v1/analyses/:id/report` | owner or share token | Full report payload (§8.3) |
| `POST /api/v1/analyses/:id/questions` | owner (Phase 5) | Q&A |
| `DELETE /api/v1/projects/:id` | owner | Delete project and data |

Errors: `{error: {code, message}}` with plain-language `message`; codes `bad_url`, `blocked_target`, `limit_reached`, `rate_limited`, `not_found`, `forbidden`, `provider_unavailable`, `internal`.

### 8.2 Internal job endpoints
`POST /api/jobs/{discover|scan-site|synthesise}`: accept only requests with a valid QStash signature (`@upstash/qstash` `Receiver`, both current and next signing keys). Body `{analysisId, siteScanId?, attempt}`. Handlers are **idempotent**: re-delivery of a finished job is a no-op.

### 8.3 Report payload (shape, abbreviated)

```ts
type Report = {
  analysisId: string; kind: 'single' | 'comparison'; createdAt: string;
  scoringVersion: string; catalogueVersion: string; industryProfile: string; market: string;
  client: SiteSummary; competitors: SiteSummary[];          // SiteSummary: host, name, scores, coverage, rank, tieGroup, status
  ranking: { siteId: string; score: number; rank: number; tie: boolean }[];
  categoryRanking: Record<Category, { siteId: string; score: number | null; rank: number | null }[]>;
  gaps: { aboveSiteId: string; total: number; contributions: { checkId: string; points: number }[] }[];
  paths: { target: 'next' | 'leader'; targetSiteId: string; pointsNeeded: number;
           fixes: { checkId: string; points: number; effortMinutes: number }[]; reachable: boolean }[];
  featureMatrix: { featureId: string; label: string; values: Record<string, 'yes' | 'no' | 'unknown'> }[];
  findings: Record<string, Finding[]>;                        // by siteId
  estimates: { siteId: string; metric: string; value: number; provider: string; observedAt: string }[];
  recommendations: Recommendation[]; actionPlan: { week: string[]; month: string[]; quarter: string[] };
  summary: { headline: string; paragraphs: string[]; generatedBy: 'ai' | 'template' };
  limitations: string[];
};
```

### 8.4 Provider adapters

| Interface | Methods | Real adapter notes | Fake |
|---|---|---|---|
| `Renderer` | `render(url, {viewport:'mobile'}) → {html, screenshotPng, finalUrl, consoleErrors?}` | Browser Run REST (`/content` and `/screenshot` quick actions). Verify endpoint names against Cloudflare docs at implementation. 30 s timeout. | Returns fixture HTML/PNG |
| `Performance` | `psi(url, strategy) → {field?: CWV p75s, lab: {perf, a11y, seo, bestPractices, audits}}` | PSI v5 `runPagespeed`, categories all four, API key server-side; retry once on 500/429 | Fixture JSON |
| `Search` | `search(query, {gl, hl, location}) → organic[]` | Serper `/search` | Fixture SERPs |
| `SeoData` | `competitorsDomain(host)`, `domainOverview(host)` | DataForSEO Labs live endpoints; record `cost` from response | Fixtures |
| `Places` | `textSearch(query, locationBias)` | Places API (New); field mask limited to `id, displayName, websiteUri, primaryType, formattedAddress` | Fixtures |
| `Llm` | `run(task, input) → typed output` | §9 | Deterministic stub outputs |
| `Email` | `send(template, to, data)` | Resend | In-memory outbox |

Every adapter call writes a `provider_calls` row (units, cost, latency, cache hit) and checks the spend circuit breaker first (§10.6).

## 9. AI architecture

### 9.1 Separation of concerns

```
Deterministic engine ──facts (IDs)──▶ AI tasks (no tools, no browsing) ──JSON──▶ Validator ──▶ stored text
                                                                            │ fail → 1 retry with errors → template fallback
```

AI never sees raw instructions from the scanned web as instructions: site text is passed inside clearly delimited data blocks, the system prompt says content inside them is untrusted data, and the AI has no tools to act on anything.

### 9.2 AI tasks

| ID | Task | Input | Output (structured) | Model (recommended) | When |
|---|---|---|---|---|---|
| A1 | Business profile | Home and about page text (≤ 6k tokens), user inputs | `{industryProfile, confidence, offerings[], locations[], audience, searchPhrases[]}` | Opus 5.5, effort low | Discovery |
| A2 | Candidate classification | Per candidate: title, meta, H1, nav labels, snippet; client profile | `{type: direct|indirect|marketplace|directory|not_competitor, reason, confidence}` | Opus 5.5 effort low, **or Haiku 5.5** (D6) | Discovery (batched, 10 per call) |
| A3 | Qualitative assessment (not scored) | Home text + mobile screenshot | `{valueProposition: {clear: bool, quote}, ctaClarity, trustSignals[]}`, labelled "AI assessment" | Opus 5.5 | Phase 3+, behind a flag |
| A4 | Recommendations | Gap breakdown, path, feature matrix, findings (IDs, titles, evidence summaries), profile | `Recommendation[]` with `findingIds`, `competitorSiteIds` | Opus 5.5, effort medium | Synthesis |
| A5 | Executive summary | Ranking, top gaps, top recommendations | `{headline, paragraphs[≤3]}` | Opus 5.5 | Synthesis |
| A6 | Report Q&A | Report JSON + question | `{answer, citedFindingIds[], outOfScope: bool}` | Opus 5.5 | Phase 5 |

### 9.3 Calling conventions (for the `Llm` adapter)

Follow the current Claude API conventions (load the `claude-api` skill before writing T19):
- Official `@anthropic-ai/sdk`; model ID strings exactly `claude-opus-5-5` / `claude-haiku-5-5`.
- **Structured outputs** via `output_config.format` with a JSON schema generated from zod; never parse free text. Forced `tool_choice` is rejected by Opus 5.5, so do not use tools to get JSON.
- Thinking cannot be disabled on Opus 5.5; set `output_config.effort` explicitly (`low` for A1/A2, `medium` for A4/A5).
- Check `stop_reason` before reading content; handle `refusal` and `max_tokens`. Enable server-side refusal fallbacks (`fallbacks: "default"` with the `server-side-fallback-2026-07-01` beta) and record which model answered.
- Prompt caching: a stable system prompt + check catalogue first, with `cache_control`; per-analysis data last.
- Cache outputs in `ai_cache` by SHA-256 of `(task, model, prompt_version, canonical input JSON)`.
- Prompts live in `lib/ai/prompts/*.md` with a `prompt_version` header; changing a prompt bumps the version.

### 9.4 Grounding validator (deterministic, runs on every AI output)

Reject the output (then retry once with the list of errors, then fall back to templates) if any of these holds:
1. A `findingIds` / `competitorSiteIds` entry does not exist in the input.
2. Text contains a number (digits, %, ₹, $, "x times") that is not present in the input facts, unless the recommendation sets `benefit_is_estimate = true` and the number comes from the user's calculator inputs.
3. Text names a company or domain not in the analysis.
4. Text contains banned claims: guaranteed results, specific uplift percentages, "will increase leads/sales by", traffic or conversion figures for competitors, legal or medical advice.
5. A recommendation's priority differs from the deterministic priority for its findings (AI may *order within* a priority band, not change bands).
6. Field lengths are out of range (problem ≤ 300 chars, action ≤ 400).

### 9.5 Template fallback
Every check in the catalogue carries template strings (`title`, `why`, `fix`, plus `compareTemplate` like "{competitors} {verb} tap-to-call; your site does not."). The report is complete with templates alone. AI exists to merge related findings into business-level recommendations and explain them better, never to make the report possible.

### 9.6 Example of the quality bar
Template: "No dedicated pages for your main services."
AI (accepted, every fact traceable): "Hyundai and Kia each have a separate page for every model, and both pages carry a 'Book a test drive' button. Your site lists all models on one catalogue page with a single enquiry form at the bottom. Separate model pages would give Google a clearer match for searches like 'Volkswagen Virtus price' and give each page its own enquiry button." (Evidence: `landing_page_coverage` and `booking_path` findings for 3 sites.)

## 10. Security architecture

### 10.1 SSRF and fetch safety (M1)
- Classify every resolved address with `ipaddr.js`: parse, convert IPv4-mapped to IPv4 (`ipaddr.process`), allow only range `unicast`. Block IPv4-compatible, 6to4 (`2002::/16`), Teredo (`2001::/32`), NAT64 (`64:ff9b::/96`) and all special ranges. Tests include hex-mapped forms (01-audit §4.1).
- Keep the check **inside the socket lookup** (protects against DNS rebinding), check *all* returned addresses, re-check on every redirect hop, max 6 hops.
- http/https only, ports 80/443, no credentials in URLs, IP-literal hosts allowed only if public.
- Limits: 1.5 MB per page after decompression, 9 s per page, 40 requests and 15 MB per site scan, 120 s per site job.
- URLs sent to Browser Run and PSI pass the same validation (they run on others' networks, but we must not become an abuse relay).
- Honour robots.txt for every page except the home page and robots.txt itself; honest User-Agent `LeadLeakBot/2.0 (+https://getleadleak.vercel.app/bot)` with a bot info page.

### 10.2 Untrusted content handling
- Parsed HTML is data only; never executed or rendered as HTML in our app. React escapes text; `dangerouslySetInnerHTML` is banned by lint rule.
- Screenshots are served from Storage via short-lived signed URLs with `Content-Type: image/png` and `Content-Disposition: inline`.
- AI prompt-injection defence: §9.1 and the validator; AI has no tools.

### 10.3 Authentication and authorisation
- Supabase Auth magic links; sessions in httpOnly secure cookies (`@supabase/ssr`).
- RLS policies on every table; tested with a two-user test (06-testing §5).
- Share tokens: 32 random bytes, base64url; viewers get read-only report data and no project details beyond what the report shows. Owner can revoke (rotate token).
- Service-role key only in job handlers and server code; never imported into client bundles (lint rule + a build-time check that the key string is absent from `.next/static`).

### 10.4 Abuse and rate limiting
- Turnstile on anonymous scan start.
- Postgres fixed-window limits: anonymous scans 5/min and 30/day per IP; signed-in comparisons by plan; per target host max 3 fresh scans/hour across all users (cache serves the rest); force-refresh 1/hour per project.
- Client IP from Vercel's platform header (`x-real-ip` / `@vercel/functions` `ipAddress`), never from client-supplied `X-Forwarded-For`.
- Job endpoints reject requests without a valid QStash signature.

### 10.5 Secrets and configuration
Vercel environment variables (server-only names, no `NEXT_PUBLIC_` prefix): `SUPABASE_SERVICE_ROLE_KEY`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`, `CF_ACCOUNT_ID`, `CF_BROWSER_TOKEN` (scoped to Browser Run only), `PSI_API_KEY` (restricted to the PSI API), `SERPER_API_KEY`, `DATAFORSEO_LOGIN/PASSWORD`, `GOOGLE_PLACES_KEY` (restricted), `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `TURNSTILE_SECRET`, `SENTRY_DSN`. `.env.example` documents names only. No secrets in logs (redaction helper).

### 10.6 Cost circuit breaker
`provider_calls` totals per provider per day are compared to caps in config (defaults: Anthropic US$10, DataForSEO US$5, Serper US$3, Places US$5, Browser Run 3 h/day). At 80 % an alert goes out; at 100 % the provider is disabled until midnight UTC and the product degrades gracefully: templates instead of AI, manual competitor entry instead of discovery, raw HTML instead of rendering, with a visible note in the report.

### 10.7 Privacy
- Analysed businesses: only public pages. No personal data is extracted beyond what checks need. Visible emails and phones are stored only inside evidence snippets and are not indexed or exported in bulk.
- Users: email and their projects. Privacy policy and terms pages (T09). Account deletion removes projects, analyses and Storage objects.
- Don't log full page bodies; log URLs, statuses and timings.

### 10.8 Headers for our own app
Keep today's CSP spirit: `default-src 'self'`, nonce-based `script-src` for Next.js, `frame-ancestors 'none'`, `object-src 'none'`, plus HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`. Allow-list only Supabase, Turnstile and Sentry origins.

## 11. Deployment architecture

| Environment | Web | Database | Queue | Providers |
|---|---|---|---|---|
| Local | `next dev` | Supabase CLI (Docker) | QStash local dev server, or direct call mode `JOBS_MODE=inline` | Fakes by default; real ones with `PROVIDERS=live` |
| Preview (per PR) | Vercel preview | Supabase staging project | QStash (staging keys) | Real, with low spend caps |
| Production | Vercel Pro (region `bom1`) | Supabase Pro (`ap-south-1`) | QStash | Real |

- Migrations: SQL files in `supabase/migrations`, applied by CI to staging on merge and to production by a manual GitHub Action with approval.
- CI (GitHub Actions): install → lint (ESLint, including the bans) → typecheck → unit and integration tests → SSRF suite → build → bundle-size check → Playwright e2e against the preview URL.
- Domain: keep `getleadleak.vercel.app` until a custom domain is bought; set `APP_URL` from env.
- Rollback: Vercel instant rollback; migrations must be backward-compatible for one release (expand, then contract).

## 12. Cost estimation

Prices checked 2026-12-15 (sources at the end); re-verify before launch. Some figures are third-party reports; marked †.

### 12.1 Per 6-site comparison (client + 5 competitors)

| Item | Usage | Cost (US$) |
|---|---|---|
| Discovery searches (Serper) | about 6 queries | 0.006 |
| Places Text Search (local businesses only) | 1–2 calls (5,000/month free) | 0–0.06 |
| DataForSEO competitors + 6 domain overviews (optional) | 7 tasks | about 0.10–0.15 † |
| A1 business profile (Opus 5.5) | about 6k in / 1k out | 0.044 |
| A2 classification of about 20 candidates (Opus 5.5 / Haiku 5.5) | about 30k in / 3k out | 0.18 / 0.005 |
| Browser Run render, 6 home pages (mobile) | about 1 browser-minute | about 0.002 (inside the 10 included hours at low volume) |
| PSI, 12 runs | free quota | 0 |
| Our fetching and compute (Vercel) | about 6 × 40 s function time | about 0.01 |
| A4 + A5 recommendations and summary (Opus 5.5) | about 25k in / 6k out, cached prefix | about 0.22 |
| QStash messages | about 10 | < 0.001 |
| **Total** | | **about 0.56–0.67 with Opus throughout; about 0.39–0.50 with Haiku for A2; about 0.29–0.35 with Haiku for A2 and no DataForSEO** |

The 24-hour site cache lowers the real average: popular competitors are scanned once for many users.

Single-site quick check: about US$0.005 (no AI); about US$0.03 if an AI summary is added.

### 12.2 Fixed monthly costs

| Service | Launch | At about 1,000 comparisons/month |
|---|---|---|
| Vercel Pro (required for commercial use) | 20 | 20–40 |
| Supabase | 0 (Free) → 25 (Pro, recommended at launch for backups) | 25 |
| Cloudflare Workers Paid (Browser Run) | 5 | 5–10 |
| Upstash QStash | 0 (free tier) | 1–5 |
| Resend, Sentry, Turnstile | 0 | 0–20 |
| Domain | about 1 | 1 |
| **Fixed total** | **about US$26–51** | **about US$55–100** |

Variable at 1,000 comparisons: about US$300–670 depending on D5/D6 choices (before cache savings). With the Pro plan at US$19, about 60 paying users cover 1,000 comparisons a month.

### 12.3 Sources
- DataForSEO: [SERP pricing](https://dataforseo.com/apis/serp-api/pricing), [Labs Google pricing](https://dataforseo.com/pricing/dataforseo-labs/dataforseo-google-api), [2026 pricing update](https://dataforseo.com/update/pricing-update-in-dataforseo-apis)
- PSI quota †: [Unlighthouse PSI rate limits](https://unlighthouse.dev/learn-lighthouse/pagespeed-insights-api/rate-limits)
- Serper †: [ColdIQ on Serper pricing](https://coldiq.com/blog/serper-pricing), [Parallel comparison](https://parallel.ai/articles/serper-vs-parallel)
- Cloudflare Browser Run: [pricing](https://developers.cloudflare.com/browser-rendering/pricing/)
- Vercel function durations: [duration docs](https://vercel.com/docs/functions/configuring-functions/duration), [changelog](https://vercel.com/changelog/higher-defaults-and-limits-for-vercel-functions-running-fluid-compute)
- Google Places: [pricing](https://developers.google.com/maps/billing-and-pricing/pricing), [March 2025 changes](https://developers.google.com/maps/billing-and-pricing/march-2025); Text Search Pro US$32/1k † [openplacesapi](https://openplacesapi.com/blog/google-places-api-pricing)
- Claude: Opus 5.5 US$4/US$20, Haiku 5.5 US$0.10/US$0.50 per million tokens (Anthropic API pricing, prompts under 100k tokens)
- Vercel Pro (US$20/seat) and Supabase Pro (US$25) are from memory and **must be re-checked**.

## 13. Scaling path

| Trigger | Change |
|---|---|
| Browser Run cost > US$100/month, or blocked by many sites | Move `Renderer` to self-hosted Playwright on a container (Fly.io or Railway) with an egress filtering proxy (Smokescreen) |
| PSI quota pressure (> 20k/day) | Cache PSI 7 days per URL; request a quota increase; additional projects |
| Job volume > 50k/day or long crawls | Move job handlers to a container worker reading the same QStash topics; engine unchanged |
| Read load on reports | Cache report payloads at the edge by share token (immutable once ready) |
| Enterprise needs | Organisations and seats table, SSO, audit log |

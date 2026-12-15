# 04 — Methodology: evidence, discovery, website analysis, scoring

This document is the source of truth for *what* LeadLeak measures and *how* it turns observations into scores, ranks and priorities. Changing anything here requires a version bump (§5).

## 1. Evidence classes and confidence

Every finding and metric carries a `source_type`, shown to users as a badge.

| `source_type` | Badge shown to user | Meaning | Can affect score? |
|---|---|---|---|
| `observed` | **Seen on the site** | LeadLeak fetched or rendered the page and saw it directly (HTML, headers, rendered DOM, screenshot) | Yes |
| `google_data` | **Google data** | PageSpeed Insights: CrUX real-user field data, or Lighthouse lab results run by Google | Yes |
| `third_party_estimate` | **Estimate · {provider}** | Modelled numbers from a data provider (traffic, keyword counts, domain rank) | **Never** |
| `ai_assessment` | **AI assessment** | A model's judgement (for example "the main offer is unclear") | **Never** |
| `user_input` | **Your numbers** | Values the user typed (calculator) | Never |
| `projection` | **Estimate · based on your numbers** | Arithmetic on user inputs (for example extra enquiries if the rate rises) | Never |

Confidence (`high | medium | low`):
- **high**: direct deterministic observation (a header exists; a `tel:` link exists).
- **medium**: heuristic detection (a "booking path" found by keyword matching; lab performance, which varies between runs).
- **low**: weak heuristic or AI assessment. Low-confidence findings never appear in "Fix these first" and carry "may be inaccurate" text.

**Language rules for numbers:** a third-party estimate is always written with its qualifier: "about 12,000 visits a month from Google (estimate by DataForSEO, December 2026)". Never "Hyundai gets 12,000 visitors."

## 2. Competitor discovery methodology

### 2.1 Definitions
- **Direct competitor:** offers substantially the same products or services to the same kind of customer in the same market area. (A jewellery shop in Coimbatore vs another jewellery shop in Coimbatore; Volkswagen India vs Hyundai India.)
- **Indirect competitor:** meets the same customer need in a different way or at a different scale. (An online UPSC course platform vs a local IAS academy; a national jewellery chain's e-shop vs a local store.)
- **Marketplace:** a platform listing many sellers (Amazon, Flipkart, CarDekho). Shown only as indirect and only when the profile says marketplaces matter (for example e-commerce).
- **Not a competitor:** directories, social networks, news, reference, government, job sites, and the client's own other domains.

### 2.2 Pipeline

| Step | What happens | Data | Notes |
|---|---|---|---|
| 1. Profile (A1) | From the client's home and about pages plus optional user inputs: offerings (≤ 5), locations, **scale** (`local`, `regional`, `national`, `global`), audience, 3–6 search phrases, suggested industry profile | Client pages, user input | User can edit everything on screen |
| 2. Query set | Deterministic templates per scale. Local/regional: `{offering} in {location}`, `best {offering} {location}`, `{offering} near {location}`. National: `{offering} {country}`, `{offering} brands {country}`, `buy {offering} online {country}`. Plus the A1 search phrases. Max 6 queries, deduplicated. | Profile | Templates are in the market profile, so other languages can be added |
| 3. Gather | Serper top 20 organic per query (country `gl` and language `hl` from market). If scale is local/regional: Places Text Search with location bias (websites only). If DataForSEO is enabled: `competitors_domain` for the client host (useful only when the client has organic visibility). | Provider responses | Every candidate keeps `found_via` evidence |
| 4. Normalise and filter | Registrable domain (`tldts`); merge `www`/subdomains; drop client and its redirects; drop domains on the market blocklist (directories, social, marketplaces unless allowed, news, gov, jobs) | Blocklist data file | Blocklist is data, per market |
| 5. Signal score | `score = 0.40·coverage + 0.25·rankScore + 0.20·seoOverlap + 0.15·localMatch`, where coverage = share of queries the domain appeared in; rankScore = mean of (21 − position)/20; seoOverlap = normalised intersecting keywords from DataForSEO (0 if not enabled); localMatch = 1 if it appeared in Places results or its page mentions the client's location | — | Weights are config; tuned with the discovery eval (06-testing §7) |
| 6. Inspect | Fetch home pages of the top 15 by score (safeFetch, home only, 5 s timeout): title, meta description, H1, nav labels, first 1,500 characters of text | Candidate pages | Polite: one request per candidate |
| 7. Classify (A2) | Direct / indirect / marketplace / directory / not_competitor, with a one-line reason and confidence | Step 6 output + client profile | Batched, 10 candidates per call |
| 8. Present | Direct first (by score), then indirect. Pre-select up to the plan limit of direct competitors. Each card shows reason and "Found via: Google search for '…'". | — | If fewer than 2 direct: prompt "Add a competitor you know" |

### 2.3 Why this works across industries
Nothing names an industry or company in code. Scale and market decide the query templates; the industry profile only changes which checks matter. Volkswagen gets national queries ("compact SUV India", "sedan brands India"); a Coimbatore jeweller gets local ones.

### 2.4 Limitations (say them in the UI)
- Search results reflect what ranks, not who actually competes for customers offline.
- Brand-new or low-visibility competitors may be missed: the user can add them.
- Results depend on query location; a business serving many cities should name its main one.

## 3. Profiles

### 3.1 Industry profiles (`lib/engine/profiles/industries/*.json`)

```json
{
  "id": "automotive",
  "version": 1,
  "label": "Cars and vehicles",
  "detectionHints": ["test drive", "ex-showroom", "variants", "dealer locator", "on-road price"],
  "keyPageKinds": ["model", "pricing", "dealer", "booking", "offers"],
  "vocabulary": {
    "booking": ["book a test drive", "test drive", "book now", "pre-book"],
    "pricing": ["price", "ex-showroom", "on-road", "emi"],
    "locator": ["dealer", "showroom", "locate", "near you"]
  },
  "applicability": { "map": "na", "whatsapp": "optional" },
  "weights": { "booking_path": 3, "landing_page_coverage": 3, "pricing_visible": 2, "local_schema": 1 },
  "features": ["booking_path", "pricing_visible", "dealer_locator", "live_chat", "whatsapp", "click_to_call"]
}
```

Starter profiles (Phase 2): `generic` (default), `local_service` (clinics, salons, repairs), `retail_local` (jewellery, furniture, showrooms), `ecommerce`, `education` (coaching, schools, courses), `automotive`, `construction_real_estate`, `professional_services` (law, accounting, consulting), `hospitality` (restaurants, hotels), `b2b_industrial`.

- **Detection:** A1 proposes a profile with confidence; under 0.6 confidence the default is `generic`. The user can change it in one tap. All sites in one comparison use the **client's** profile, so the comparison stays fair.
- **Applicability values:** `required` (missing = fail), `optional` (missing = warn at most), `na` (status `na`, excluded).
- **Weights:** override catalogue defaults, range 0–3.

### 3.2 Market profiles (`lib/engine/profiles/markets/*.json`)

`IN` (default), `US`, `GB`, `AE`, `generic`. Each holds: phone region for `libphonenumber-js`, WhatsApp applicability (`IN`, `AE`: optional, weight 2; `US`, `GB`: optional, weight 1), currency and locale, Serper `gl`/`hl`, query templates, directory/marketplace blocklist.

## 4. Website analysis methodology

### 4.1 What is fetched per site (budget: ≤ 40 requests, ≤ 15 MB, ≤ 120 s)

1. `robots.txt`: parse, and honour `Disallow` for our User-Agent and `*` on every page except home.
2. Home page via safeFetch (raw HTML, headers, timing, redirect chain, TLS status), plus the `http://` → `https://` redirect test.
3. Rendered home page, mobile viewport 390×844 (Browser Run): rendered HTML and an above-the-fold screenshot. Always for the home page so every site is compared on the same footing.
4. `sitemap.xml` (from robots.txt `Sitemap:` or `/sitemap.xml`): count URLs, sample up to 200 URLs for landing-page analysis. Do not fetch them all.
5. Key pages (≤ 10): contact, about, and pages matching profile `keyPageKinds` found in nav, footer and sitemap (scored by link text and URL keywords from profile vocabulary).
6. Link sample (≤ 20 internal links): HEAD, falling back to GET with `Range: bytes=0-0` if HEAD is refused.
7. PSI mobile and desktop for the home page (parallel with 3–6).

Rendered HTML is preferred for content checks when raw HTML looks JavaScript-built (readable text < 150 characters with scripts present, as today). Checks record which version they used (`evidence.basis: raw | rendered`).

### 4.2 Categories and weights

| Category id | User-facing question | Weight |
|---|---|---|
| `reach` | Can customers contact you easily? | 25 |
| `trust` | Do visitors trust your site? | 20 |
| `find` | Can customers find you on Google? | 20 |
| `experience` | Is it easy to use on a phone? | 15 |
| `speed` | Is it fast? | 15 |
| `measure` | Can you measure enquiries? | 5 |

### 4.3 Check catalogue (v2)

Default weight in brackets; profiles may override. "R" means rendered HTML is used when available. Status rules give the main thresholds; full logic is in each check's unit tests. ★ marks a new check.

**reach: contact and conversion**

| id | Wt | What and how | pass / warn / fail |
|---|---|---|---|
| contact_form | 3 | Non-search form with a textarea or email/tel field on home or contact page (R) | form with a known destination / destination unclear / none (JS-built and not rendered → unknown) |
| form_length | 1 | Visible fields in the best form | ≤ 7 / > 7 / — |
| click_to_call | 2 | `tel:` links; plain-text numbers parsed with `libphonenumber-js` for the market (R) | tel link / number as plain text / no number |
| whatsapp | 2 (market) | `wa.me`, `api.whatsapp.com`, `whatsapp://` links or a known widget (R) | present / absent (optional) / absent (required) |
| contact_page | 2 | Contact page found and loads | works / not linked but contact options on home / broken |
| map | 1 | Maps link or embed; `na` for profiles without walk-ins | present / absent |
| ★ cta_above_fold | 3 | In the rendered mobile viewport (top 844 px), a visible link or button whose text or href matches contact or booking vocabulary, or tel/WhatsApp | present / present but below fold / none (no render → unknown) |
| ★ cta_in_nav | 2 | Contact or booking link in header nav on ≥ 80 % of fetched key pages | ≥ 80 % / 1–79 % / 0 % |
| ★ booking_path | 2 (profile) | Booking, appointment, demo or test-drive journey found via profile vocabulary in links or forms | found / — / not found (`na` if profile says so) |
| ★ live_chat | 1 | Known chat widgets (Tawk, Intercom, Crisp, Zoho SalesIQ, Freshchat, HubSpot chat, Drift, WATI…) | present / absent (never fail) |
| ★ enquiry_depth | 2 | Clicks from home to a contact method: 0 (on home), 1 (linked page), 2+ | 0–1 / 2 / not reachable |
| ★ pricing_visible | 1 (profile) | Price or "starting from" info on key pages, using profile vocabulary and currency patterns | found / — / not found (`na` by default) |

**trust**

| id | Wt | What and how | pass / warn / fail |
|---|---|---|---|
| https | 3 | Final URL https, certificate valid | valid / — / http or certificate error |
| http_redirect | 2 | `http://host/` lands on https | yes / no |
| mixed_content | 2 | http subresources on an https page | none / any |
| form_security | 2 | Form posts over http, or GET with personal fields | — / GET / http |
| security_headers | 1 | HSTS, nosniff, framing protection, referrer policy | 0 missing / 1–2 / 3–4 |
| version_leak | 1 | Version numbers in Server, X-Powered-By, generator | none / any |
| freshness | 1 | © year vs current year | ≥ last year / older |
| broken_links | 2 | Share of sampled links returning ≥ 400 or errors | 0 % / 1–10 % / > 10 % |
| email_exposed | 0 | Plain-text email: **info only** in v2 (01-audit §4.2) | shown as a note |
| ★ address_visible | 1 (profile) | Postal address or LocalBusiness address (R) | found / — / missing when profile requires it |
| ★ privacy_policy | 1 | Privacy policy link on home or footer | found / — / missing |
| ★ about_page | 1 | About/company page reachable | found / — / missing |
| ★ social_proof | 2 | Reviews/testimonials section, review widget (Google reviews, Trustpilot, Justdial widget), `AggregateRating`, client logos or certifications (keyword + structure heuristics) | found / weak (only one weak signal) / none — confidence medium |

**find: findability**

| id | Wt | What and how | pass / warn / fail |
|---|---|---|---|
| indexable | 3 | `noindex` in meta or X-Robots-Tag on home | indexable / — / noindex |
| ★ robots_txt | 2 | robots.txt exists and does not block `/` for Googlebot | ok / missing (warn) / blocks all |
| ★ sitemap | 1 | Sitemap found and parses | valid / missing / invalid XML |
| title | 2 | Home `<title>` length 10–70 | good / too short or long / missing |
| description | 1 | Meta description 50–170 | good / missing or off-length |
| ★ duplicate_titles | 1 | Same title on ≥ 2 fetched key pages | none / some / all identical |
| h1 | 1 | Home has an H1 (R) | present / missing |
| ★ heading_structure | 1 | Exactly one H1, no skipped levels on home (R) | ok / issues |
| ★ canonical | 1 | Canonical present and pointing to the same host | ok / missing / points elsewhere |
| share_preview | 2 | og:title and og:image | both / one / none |
| local_schema | 1 | Organization/LocalBusiness JSON-LD (any subtype) | present / absent |
| ★ schema_valid | 1 | All JSON-LD blocks parse and have `@type` | valid / some invalid |
| ★ landing_page_coverage | 2 (profile) | Number of dedicated pages for the site's offerings: sitemap and nav URLs matching profile `keyPageKinds` and offering words | ≥ 3 / 1–2 / 0 |
| ★ internal_linking | 1 | Key pages linked from the home page | all / some / none |
| js_only | 2 | Content only visible after JavaScript (raw text < 150 chars) | — / JS-built / — |
| image_alt | 1 | Share of images with alt text (moved from speed) | ≥ 70 % / lower |
| ★ seo_lighthouse | 1 | Lighthouse SEO category (PSI mobile) | ≥ 90 / 70–89 / < 70 — `google_data` |

**experience: mobile and usability**

| id | Wt | What and how | pass / warn / fail |
|---|---|---|---|
| viewport | 3 | `width=device-width` | present / — / missing |
| ★ a11y_lighthouse | 2 | Lighthouse accessibility score (mobile) | ≥ 90 / 70–89 / < 70 |
| ★ tap_targets | 2 | Lighthouse `target-size` audit | pass / — / fail |
| ★ font_legible | 1 | Lighthouse font-size audit (when present in PSI) | pass / — / fail |
| ★ horizontal_scroll | 2 | Rendered mobile page wider than viewport (from Browser Run: document scroll width > 390) | no / — / yes |
| ★ intrusive_popup | 1 | Rendered above-fold area mostly covered by a modal/overlay (heuristic on rendered DOM: fixed-position element > 50 % of viewport) | no / yes (warn) — confidence medium |

**speed**

| id | Wt | What and how | pass / warn / fail |
|---|---|---|---|
| ★ cwv_field | 3 | CrUX p75 for the URL or origin: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 = good | all good / any needs improvement / any poor; **unknown** if Google has no field data |
| ★ lab_performance | 2 | Lighthouse performance (mobile) | ≥ 90 / 50–89 / < 50, confidence medium |
| response_time | 1 | Server time to first byte from our region | < 800 ms / < 1,800 / ≥ 1,800 |
| page_weight | 1 | PSI `total-byte-weight` (mobile) | < 2.5 MB / < 5 MB / ≥ 5 MB (fallback to HTML size heuristic if PSI fails) |
| ★ image_optimisation | 1 | PSI image audits (modern formats, sizing, offscreen) estimated savings | < 150 KB / < 1 MB / ≥ 1 MB |

**measure**

| id | Wt | What and how | pass / warn / fail |
|---|---|---|---|
| analytics | 2 | Analytics tags (raw and rendered) | found / none |
| ★ conversion_tracking_hint | 0 | Conversion events visible in page code (gtag `event`, `fbq('track'`): **info only**, since it cannot be verified from outside | note |

**Feature matrix** (FR-17) derives from findings: tap-to-call, WhatsApp, enquiry form, online booking, live chat, prices shown, reviews shown, dedicated service pages (count), mobile speed good (field), works without JavaScript, plus profile `features`. Values: yes / no / unknown.

### 4.4 Check contract (for implementers)

```ts
interface CheckDef {
  id: string; version: number; category: Category; defaultWeight: number;
  needs: Array<'raw' | 'rendered' | 'psi' | 'robots' | 'sitemap' | 'keyPages' | 'links'>;
  run(ctx: SiteContext, profile: ResolvedProfile): CheckResult;   // pure
  templates: { title(r): string; why: string; fix(r): string; compare?: string; effortMinutes: number };
}
interface CheckResult {
  status: 'pass' | 'warn' | 'fail' | 'unknown' | 'na';
  evidence: { summary: string; items?: string[]; pageUrls?: string[]; basis?: 'raw' | 'rendered' | 'psi' };
  sourceType: 'observed' | 'google_data'; confidence: 'high' | 'medium' | 'low';
  data?: Record<string, unknown>;   // machine values used by the feature matrix and AI
}
```

If a required input is missing (render failed, PSI failed, page blocked), `run` must return `unknown` with the reason, never `fail`.

## 5. Competitive scoring methodology

### 5.1 Status values
`pass = 1`, `warn = 0.5`, `fail = 0`. `unknown` and `na` are **excluded** from both numerator and denominator. Info-only checks (weight 0) never score.

### 5.2 Single-site score
For site *s*, category *c*, applicable known checks *K(s,c)* with weights *wᵢ* (after profile overrides):

```
catScore(s,c)  = 100 · Σ_{i∈K(s,c)} wᵢ·vᵢ / Σ_{i∈K(s,c)} wᵢ
coverage(s,c)  = Σ_{i∈K(s,c)} wᵢ / Σ_{i∈A(s,c)} wᵢ        (A = applicable checks, known or unknown)
siteScore(s)   = Σ_c W_c·catScore(s,c) / Σ_c W_c          over categories with coverage(s,c) ≥ 0.5
```

The report shows overall coverage; under 70 % the score carries "based on limited information".

### 5.3 Comparison score (common basis)
Ranking must compare like with like. For an analysis with sites *S*:
- **Basis B** = checks that are applicable and known for **every** site in *S* (status ∈ pass/warn/fail for all).
- `compScore(s)` = the §5.2 formula restricted to B (category weights renormalised over categories that still have checks in B).
- If B covers < 60 % of the catalogue's applicable weight, the ranking is labelled "provisional", and the report names the sites that limited it (usually one blocked site). The user can exclude such a site and re-rank instantly (pure recomputation, no re-scan).
- The single-site score (§5.2) is shown on each site's own detail page; the comparison table shows only `compScore`, with a note explaining why it can differ.

### 5.4 Ranks and ties
- Sort by `compScore` descending. Sites within **3.0 points** of the site above them share its rank (tie group), displayed "=3rd". Chained ties are measured from the top site of the group, so a group never spans more than 3 points.
- Category ranks use the same rule with a 5-point band.
- Display scores as integers; store full precision.

### 5.5 Gap breakdown ("why you are 4th") — FR-15
Because the score is linear, the gap between competitor *k* and client *c* splits exactly into per-check contributions:

```
contrib(i) = 100 · (W_cat(i) / Σ_cat∈B W) · (wᵢ / Σ_{j∈B, cat(j)=cat(i)} wⱼ) · (v_k,i − v_c,i)
Σ_i contrib(i) = compScore(k) − compScore(c)      (test this to 1e-9)
```

The report lists the top positive contributions (where the competitor is better) as "Why {competitor} is ahead", and the negatives as "Where you beat {competitor}".

### 5.6 Path to the next rank — FR-16
- Target for "next rank": `compScore(site above) + 3.01` (clearly ahead, outside the tie band). For "leader": `compScore(leader) + 3.01`.
- Candidate fixes: client checks in B with v < 1. Gain = contribution if raised to pass (from warn, half the gain of fail→pass), computed with the same formula.
- Greedy by `gain / effortMinutes`, ties broken by higher gain, until the cumulative gain ≥ points needed. If all fixes cannot reach the target, `reachable: false`: "Fixing everything we checked gets you to {score}, which is still behind {competitor}; the difference is in things we could not measure."
- Copy must say: "if competitors don't change their sites".

### 5.7 Priority model (fixes and recommendations)
Priority is deterministic; AI may only order within a band.

| Band | Rule |
|---|---|
| **P0 Fix now** | Blockers that stop most visitors: https fail (certificate or plain http), indexable fail, contact_page fail (broken), viewport fail, robots_txt blocks all, no contact method at all (contact_form, click_to_call, whatsapp all fail) |
| **P1** | Remaining items with `gain/effortHours` in the top third, or where ≥ 2 competitors pass and the client fails (competitive gap) |
| **P2** | Middle third |
| **P3** | Rest, and all low-confidence items |

Action plan buckets: **This week** = P0 plus P1 items ≤ 60 min; **This month** = remaining P1 plus P2 ≤ 4 h; **This quarter** = the rest.

### 5.8 Worked example (illustrative, 3 checks only)

| Check (category weight share, check weight) | You | Hyundai | Contribution to gap |
|---|---|---|---|
| cta_above_fold (reach, 3) | fail 0 | pass 1 | +50.0 |
| cwv_field (speed, 3) | unknown | pass | excluded from basis for everyone |
| booking_path (reach, 3) | pass 1 | pass 1 | 0 |

Basis B = {cta_above_fold, booking_path}; only `reach` remains, so its weight share is 1. You: 100·(3·0 + 3·1)/6 = 50. Hyundai: 100. Contribution of cta_above_fold = 100 · 1 · (3/6) · (1 − 0) = 50 = the whole gap. `cwv_field` is excluded because your site has no Google field data, so it counts for no one. The gap is fully explained by `cta_above_fold`. The UI reads: "Hyundai shows a 'Book a test drive' button on the first screen on phones; your site's first enquiry button appears only after scrolling."

### 5.9 Versioning and reproducibility
- `check_version` per check (bump on any logic or threshold change), `catalogue_version` = hash of all check versions plus weights, `scoring_version` (e.g. `2.0.0`) for formulas, bands and priority rules, `profile_version` per profile.
- Saved findings and rankings are immutable; re-running creates a new analysis. Old reports display their versions in "How we scored this".
- The legacy single-site scoring (v1, today's formula) is retired at T05; the `/api/scan` legacy response keeps its fields but uses v2 values and adds `scoringVersion`.

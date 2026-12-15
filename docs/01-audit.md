# 01 — Existing project audit

Audited 2026-12-15 from the repository (`main` at `3e3b983`) and the live site https://getleadleak.vercel.app.

## 1. What exists

| Item | Finding |
|---|---|
| Purpose | Scan one business website and report where it may lose enquiries, with evidence, a fix and an effort estimate per finding |
| Stack | Plain Node.js (ESM, Node ≥ 20), no build step. One dependency: `node-html-parser`. Vercel static hosting plus one serverless function. |
| Size | About 1,100 lines of source: `lib/analyze.js` (471), `lib/safeFetch.js` (175), `api/scan.js` (106), `public/app.js` (298), `public/index.html` (110), `public/style.css` (189) |
| Tests | `node --test`, 9 tests, all passing on Node 26 (checked during this audit). No CI, no lint, no type checks. |
| Storage | None on the server. Recent scans live in the visitor's `localStorage`. |
| History | 2 commits |
| Secrets | `.env.local` holds only a Vercel OIDC token. It is git-ignored and not tracked. Good. |

### Request flow today

```
browser ──GET /api/scan?url=──▶ api/scan.js
   normaliseInput → safeFetch(homepage) [retry on http if https fails; read anyway if TLS broken]
   discover() → contact page URL + up to 8 internal links
   in parallel: http→https redirect test, contact page fetch, 8 link fetches (4 at a time)
   analyzeSite() → 27 checks max → score, grade, 5 category scores, top 3 fixes
◀── JSON report ── rendered client-side with textContent only
```

### The 27 checks (5 categories)

- **Can customers contact you? (reach):** contact_form, form_length, click_to_call, whatsapp, contact_page, map
- **Do visitors trust it? (trust):** https, http_redirect, mixed_content, form_security, security_headers, version_leak, freshness, broken_links, email_exposed
- **Can customers find you? (find):** indexable, title, description, share_preview, local_schema, h1, js_only
- **Fast and mobile-ready? (speed):** viewport, response_time, page_weight, image_alt
- **Can you measure enquiries? (measure):** analytics

Scoring: each check has weight 1–3; pass = 1, warn = 0.5, fail = 0; score = weighted average × 100; grade A–F.

## 2. What is worth keeping

These carry forward into the new product unchanged in spirit:

1. **Evidence on every finding.** Each check stores what was found, why it matters, the fix and the effort. This is the backbone of "transparent scoring."
2. **The fetcher's SSRF design**: the address check runs inside the socket's DNS lookup, so a hostname cannot pass the check and then connect elsewhere. Every redirect hop is re-checked, and ports, size and time are capped. One defect needs fixing (§4.1); the design is right.
3. **Honesty about blind spots.** JavaScript-built pages are detected, and content the scanner could not see is downgraded rather than reported as missing.
4. **Text-only rendering** of scanned content in the browser, plus a strict Content-Security-Policy.
5. **The ROI calculator's honesty**: it uses the owner's numbers and claims no fixed uplift. This matches the brief's "never fabricate" rule.
6. **Business language** in titles and explanations ("Phone number is not tap-to-call", not "Missing tel: anchor").
7. **The freelancer WhatsApp hand-off**, a distinctive go-to-market hook.
8. **The pure analysis function** (`analyzeSite` takes inputs and does no network calls), which makes it testable with fixture HTML.

## 3. Gaps against the new vision

| Need from the brief | Today |
|---|---|
| Competitor discovery and multi-site comparison | None; one site per scan |
| Rendering of JavaScript sites | None; raw HTML only |
| Core Web Vitals and real performance | One server-side time-to-first-byte reading |
| Crawl beyond homepage and contact page | 8 sampled links (status only); no sitemap or robots.txt |
| Industry and market independence | India-specific phone pattern and WhatsApp weight are in code; no industry concept |
| Accounts, history, saved reports | None. A shared `?url=` link **re-runs the scan**, so two people can see different reports. |
| AI interpretation | None (this is a feature: today's output is fully deterministic) |
| Data source and confidence labels | Implicit only |
| Async jobs, queues, database | None |

## 4. Defects and risks found

### 4.1 CRITICAL — SSRF guard bypass with IPv6-mapped addresses (in production)

`isPrivateAddress()` only recognises IPv4-mapped IPv6 in dotted form (`::ffff:127.0.0.1`). Node's URL parser and DNS resolver normalise these to **hex form** (`::ffff:7f00:1`), which the function treats as public.

Reproduced locally on 2026-12-15 against the current `lib/safeFetch.js`:

```
http://[::ffff:127.0.0.1]/       -> ::ffff:7f00:1   isPrivate=false  fetch: ECONNREFUSED (a connection to localhost was attempted)
http://[::ffff:169.254.169.254]/ -> ::ffff:a9fe:a9fe isPrivate=false  fetch: timeout (attempted)
http://[::ffff:10.0.0.1]/        -> ::ffff:a00:1    isPrivate=false  fetch: timeout (attempted)
http://[::127.0.0.1]/            -> ::7f00:1        isPrivate=false
http://[2002:7f00:1::]/          -> 2002:7f00:1::   isPrivate=false  (6to4 wrapping 127.0.0.1)
```

The same bypass applies to a DNS AAAA record that returns such an address, because `safeLookup` uses the same function. The existing test passes only because it checks the dotted spelling directly.

**Impact:** the public scanner can be pointed at loopback, private-network and cloud metadata addresses reachable from the function's network. On Vercel the exposure is limited by the platform's network, but it is still a real vulnerability and a reputational risk for a security-themed product.
**Fix:** task **T01** (do first, before any other work).

### 4.2 Other findings

| Severity | Finding | Where | Action |
|---|---|---|---|
| High | Rate limiter is an in-memory `Map` per serverless instance, so it barely limits anything on Vercel | `api/scan.js:5-16` | T08 (Postgres-backed) |
| Medium | Client IP is taken from the first `X-Forwarded-For` value. Use the platform-provided address instead. | `api/scan.js:93` | T01 (small change), T08 |
| Medium | Priority sorts all fails before all warnings, regardless of weight. On the live site, v6-solutions.vercel.app shows "3 basic security headers missing" (weight 1) as fix #2 for *leads*, above weight-3 issues. | `lib/analyze.js:442-444` | Replaced by the priority model (04-methodology §5.7), T05/T17 |
| Medium | Checks the scanner cannot see are scored as `warn` (0.5), so a site is penalised for our blind spot | `lib/analyze.js:417-426` | `unknown` status, excluded from scoring (T05) |
| Medium | Form-service detection scans the whole page, so any site that loads the Firebase SDK has its form marked "handled by Firebase" | `lib/analyze.js:25-33, 105` | Tighten when porting (T04 parity notes, T15) |
| Low | Showing an email address is always a warning. Many legitimate businesses show one; this is opinion, not a leak. | `lib/analyze.js:224-231` | Downgrade to info (no score) in scoring v2 (T05) |
| Low | Phone detection and the WhatsApp weight assume India | `lib/analyze.js:37, 194-199` | Market profiles (T15) |
| Low | Shared report links re-scan the site instead of showing a saved report | `public/app.js:296-297` | Stored reports with share tokens (T09) |
| Low | Broken-link check downloads up to 32 KB per link with GET | `api/scan.js:80-83` | HEAD first, fall back to ranged GET (T11) |
| Low | Footer says "Scans are not stored on our server". This becomes untrue once reports are saved, and must change on the same release. | `public/index.html:106` | T09 |
| Info | robots.txt is not consulted before fetching extra pages. Acceptable for one homepage; not for crawling competitors. | — | T11 |

## 5. Live site observations (2026-12-15)

- The page loads and scans work. A scan of `v6-solutions.vercel.app` returned in a few seconds: score 83 (B), 2 leaks, 4 to improve, 18 OK, 8 links checked.
- First impression is clear: one input, one button, plain-language promise. The new product must keep this.
- The report is long and single-column; it suits one site and will not scale to six sites without a new structure (see 05-ux).
- No sign-in, no saved state beyond the browser: right for a free tool and a good basis for the anonymous single-site scan in D7.

## 6. Conclusion

The current code is a sound, honest **single-site deterministic engine**. The new product should **keep and extend that engine** as its foundation. Around it go a crawler and rendering, a comparison layer, competitor discovery, an AI interpretation layer that sits *on top of* the deterministic facts, and persistence. Do not rewrite the engine from scratch: port it to TypeScript with parity tests (T04) so nothing valuable is lost.

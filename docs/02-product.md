# 02 — Product: vision, scope, journeys, requirements, commercial direction

## 1. Refined product vision

**LeadLeak is a website competitiveness check for businesses.** Enter your website; LeadLeak finds your competitors, looks at every site the way a customer and a search engine would, and tells you in plain language:

1. how your site ranks against those competitors, and why;
2. what is stopping visitors from enquiring;
3. what competitors do that you don't;
4. the shortest list of changes that would move you up, in order.

### What LeadLeak is and is not

| LeadLeak is | LeadLeak is not |
|---|---|
| An outside-in view of *public* websites: yours and your competitors' | First-party analytics. It never sees anyone's visitor numbers. Google Analytics answers "what happened on my site"; LeadLeak answers "how does my site compare, and what should I change". |
| Evidence-first: every finding shows what was observed | An opinion generator. AI explains and prioritises facts; it does not invent them. |
| A business report a shop owner can read | A developer audit tool. Technical detail is available but never leads. |
| Industry-independent, with industry *profiles* as data | Built for one industry or one country |

### Positioning in one line

*"See how your website stacks up against your competitors, and exactly what to fix first."*

### Who it serves (priority order)

1. **Freelancers and small agencies** selling web work. They need evidence to pitch and a report to hand over. They are the fastest route to revenue and the existing WhatsApp hook already targets them.
2. **Small and medium business owners** checking their own site against local rivals.
3. **In-house marketing teams** at larger brands (the Volkswagen-vs-Hyundai case) wanting a recurring competitive view.

## 2. Product principles (non-negotiable)

1. **One field to start.** A website address is the only required input, everywhere.
2. **Hard work stays behind the scenes.** No setting is shown unless a typical owner would need it; "Advanced" stays collapsed.
3. **Evidence or silence.** No finding without observed evidence. No number without a source label. Unknown is shown as unknown.
4. **Deterministic core, AI on top.** Scores, ranks and priorities come from code and are reproducible. AI writes explanations and recommendations from those facts and can be switched off without breaking the report.
5. **Plain language.** Every heading answers a business question. Jargon appears only with a one-line plain meaning.
6. **Mobile first.** Every screen works at 360 px wide.
7. **Polite to other people's websites.** Honest bot identity, robots.txt respected, few pages, no form submission, no bypassing bot protection.

## 3. Scope and module breakdown

| Module | Responsibility | Phase |
|---|---|---|
| M1 Fetch and safety | SSRF-safe HTTP fetching, robots.txt, politeness, caching | 0–2 |
| M2 Crawler | Pick and fetch the pages that matter (home, contact, key service/product pages, sitemap sample) | 2 |
| M3 Renderer | Rendered HTML and mobile screenshot for JavaScript sites (Cloudflare Browser Run) | 2 |
| M4 Performance | Core Web Vitals (real-user field data where Google has it) and Lighthouse lab results via PageSpeed Insights | 2 |
| M5 Check engine | Versioned catalogue of checks producing findings with status, evidence, source and confidence | 1–2 |
| M6 Profiles | Industry profiles (applicability and weights) and market profiles (phone format, WhatsApp, currency) as data | 2 |
| M7 Scoring and comparison | Site scores, common-basis ranking, ties, gap breakdown, path to next rank, feature matrix, priorities | 2 |
| M8 Competitor discovery | Candidate search, filtering, AI classification (direct / indirect / not a competitor), user review | 3 |
| M9 Third-party estimates | Traffic and keyword *estimates* from DataForSEO, clearly labelled and never scored | 3 |
| M10 AI interpretation | Business profile, recommendations, executive summary, grounding validator, template fallback | 3 |
| M11 Reports | Web report, share links, print/PDF, WhatsApp and fix-list exports | 1–4 |
| M12 Accounts and projects | Sign-in, projects, scan history, entitlements | 1, 4 |
| M13 Jobs | Durable queue, analysis state machine, retries, stale-job recovery | 2 |
| M14 Monitoring | Scheduled re-scans, change detection, email alerts | 4 |
| M15 Billing | Plans, payments, usage limits | 4 |
| M16 Agency tools | White-label reports, bulk prospect scans, workspaces | 5 |
| M17 Consultant Q&A | Questions answered strictly from the saved report | 5 |
| M18 Abuse and cost control | Rate limits, bot challenge, spend ledger, circuit breaker | 1 |

**Explicitly out of scope** (for now): first-party analytics integration (GA4 import), backlink audits, keyword rank tracking, content writing, social media analysis, ad intelligence, and anything requiring a login to a competitor's systems.

## 4. User journeys

### J1 — Quick check of my own site (anonymous, about 15 seconds)
1. Visitor enters `mybusiness.in` and taps **Check my website**.
2. Progress shows plain steps.
3. A single-site report appears: score, top 3 fixes, findings by category.
4. Below it: **"See how you compare with your competitors →"** (leads into J2).

### J2 — Compare me with competitors (the core journey)
1. On the home page the user enters their website. Optional, collapsed under "Help us find the right competitors": business name, what you sell, city or region.
2. Taps **Find my competitors**. If not signed in, enters an email and gets a magic link (one step; the form state is kept).
3. Within about 20 seconds LeadLeak shows **suggested competitors** as cards: name, domain, *Direct* or *Indirect* chip, one-line reason ("Also sells gold jewellery in Coimbatore"). Up to 5 are pre-selected.
4. The user unticks wrong ones and can **add a website** by typing it.
5. Taps **Compare N websites**. Progress per site is shown; the user may leave and get an email when the report is ready.
6. The report opens with: "You rank **4th of 6**", why, and what to fix first.
7. The user shares a link, saves a PDF, or sends a WhatsApp summary.

### J3 — Freelancer prospecting
1. Freelancer scans a prospect's site (J1) or runs a comparison (J2) for the prospect's business.
2. Copies the WhatsApp message: score, rank, top 3 issues and a link to the saved report.
3. Later (Phase 5) runs a bulk scan of 50 prospects from a CSV and sorts by biggest opportunity.

### J4 — Brand team monitoring (Phase 4)
1. A saved project (client + competitors) is re-scanned weekly.
2. An email says what changed: "Hyundai added online test-drive booking; your mobile speed dropped from 'good' to 'needs work'."
3. Trend view shows rank and category scores over time.

### J5 — Ask about my report (Phase 5)
User asks "Why is Honda ahead of us on trust?" and gets an answer that cites findings from the saved report, or "the report doesn't contain that."

## 5. Functional requirements

Requirement IDs are referenced by tasks and the Supervisor.

### Input and setup
- **FR-1** The only required input for any journey is a website address. Accept `example.com`, `www.example.com`, `https://example.com/page`; normalise to the site's home URL.
- **FR-2** Optional inputs: business name, what you sell (free text), city/region, country (default from market profile). Industry is detected automatically and shown as an editable chip.
- **FR-3** Users can add and remove competitors; at least 1 and at most N competitors (N by plan: free 3, paid 8, agency 10).
- **FR-4** The client site cannot also be listed as a competitor; duplicates by registrable domain are merged.

### Discovery
- **FR-5** The system proposes up to 10 candidate competitors within 30 seconds (p90), each with type (direct / indirect), reason and source.
- **FR-6** Directories, marketplaces, social networks, review sites, news and government sites are never proposed as direct competitors. They may appear as "indirect / marketplace" only when relevant (for example Amazon for an e-commerce seller).
- **FR-7** If discovery finds fewer than 2 candidates, the user is asked to add competitors manually; the flow never dead-ends.

### Analysis
- **FR-8** Each site is analysed on: home page, contact page, up to 10 key pages, robots.txt, sitemap, a sample of up to 20 internal links, a rendered home page (mobile) and PageSpeed Insights (mobile and desktop).
- **FR-9** Every check yields exactly one status: `pass`, `warn`, `fail`, `unknown` (could not determine) or `na` (does not apply). Each finding records evidence, source type, confidence and check version.
- **FR-10** No form is ever submitted, no account created, no message sent to any analysed business.
- **FR-11** A site that blocks automated access gets `unknown` statuses with the reason "this website blocks automated checks", not failures.
- **FR-12** Results for the same site are reused for 24 hours across analyses (cache), unless the user forces a refresh (rate limited).

### Scoring and comparison
- **FR-13** Every site gets an overall score (0–100) and 6 category scores, computed only from checks with known status, with coverage shown.
- **FR-14** Ranking uses the checks known for **all** compared sites (common basis). Sites within 3 points share a rank.
- **FR-15** For each competitor ranked above the client, the report lists the specific checks that make the difference and their point contribution. The contributions sum exactly to the score gap.
- **FR-16** The report shows the minimum set of fixes (by points per hour of effort) that would lift the client above the next site, and above the leader.
- **FR-17** A feature matrix shows which sites have each customer-facing feature (tap-to-call, WhatsApp, online booking, live chat, reviews shown, dedicated service pages, mobile speed "good", and so on).
- **FR-18** Third-party estimates (organic traffic, keywords) are shown in a separate, labelled panel and never affect scores or ranks.

### Recommendations and report
- **FR-19** Each recommendation contains: problem, evidence (links to findings), business impact, competitor comparison (which competitors do it better), action, priority (P0–P3), effort, and expected benefit marked as an estimate where it is one.
- **FR-20** The report contains: executive summary, overall score, competitive ranking, comparison table, strengths, critical weaknesses, lead-generation opportunities, competitor advantages, recommendations, and a prioritised action plan (this week / this month / this quarter).
- **FR-21** Every number and claim carries a source badge: *Seen on the site*, *Google data*, *Estimate (provider)*, *AI assessment*, *Your numbers*.
- **FR-22** If AI is unavailable, the report still renders completely, using template text for recommendations.
- **FR-23** Reports are saved and reachable by an unguessable share link; viewing a share link never triggers a new scan.
- **FR-24** Exports: copy fix list, WhatsApp message, print-friendly page / PDF.

### Accounts and history (Phase 1 sign-in, Phase 4 depth)
- **FR-25** Sign-in by email magic link; no passwords.
- **FR-26** Signed-in users see their projects and past analyses and can re-run them.
- **FR-27** Users can delete a project and all its data.

### Monitoring and billing (Phase 4)
- **FR-28** A project can be scheduled for weekly or monthly re-scans; an email summarises meaningful changes.
- **FR-29** Plans enforce limits on comparisons per month, competitors per comparison and monitored projects.

### Agency (Phase 5)
- **FR-30** White-label PDF with the agency's name, logo and contact details.
- **FR-31** Bulk single-site scan from a CSV of up to 200 domains, sortable by opportunity.
- **FR-32** Report Q&A grounded only in the saved report.

## 6. Non-functional requirements

| ID | Area | Requirement |
|---|---|---|
| NFR-1 | Speed | Single-site quick check: p50 ≤ 12 s, p90 ≤ 25 s. Comparison of 6 sites: p50 ≤ 90 s, p90 ≤ 180 s. Landing page LCP ≤ 2.0 s on a mid-range phone over 4G. |
| NFR-2 | Availability | 99.5 % monthly for the web app; analyses survive a single function crash (retry) |
| NFR-3 | Accuracy | Each deterministic check ≥ 95 % agreement with manual review on the fixture and live-sample sets (06-testing §6). Zero fabricated numbers in AI output (validator-enforced). |
| NFR-4 | Reproducibility | A saved report shows the same scores forever. Scores carry `scoring_version` and checks carry `check_version`. |
| NFR-5 | Security | No SSRF, all OWASP Top 10 categories addressed, row-level security on every table, secrets server-side only (03-architecture §10) |
| NFR-6 | Privacy | Only public website data is collected about analysed businesses. User data is minimal (email, projects). Deletion on request. Compliant with India's DPDP Act 2023 and GDPR basics. |
| NFR-7 | Cost | Unit cost of a 6-site comparison ≤ US$0.70 at list prices with Opus throughout, ≤ US$0.50 with Haiku for classification (D6). A daily spend cap disables costly steps automatically. |
| NFR-8 | Accessibility | WCAG 2.2 AA for the app itself |
| NFR-9 | Usability | A first-time user with no technical background finishes J2 without help (moderated test with 5 owners, ≥ 4 succeed) |
| NFR-10 | Politeness | ≤ 2 concurrent requests per analysed domain, ≤ 40 requests per site per analysis, robots.txt honoured, honest User-Agent with contact URL |
| NFR-11 | Observability | Every analysis has a trace of steps, durations, provider calls and costs; errors go to an error tracker |
| NFR-12 | Portability | Each external provider sits behind an interface with a fake for tests; swapping a provider touches one module |
| NFR-13 | Localisation-ready | All user-facing strings live in one module per screen; currency and phone formats come from the market profile |

## 7. Commercial direction

### Value ladder

| Plan | Price (hypothesis to test) | Includes |
|---|---|---|
| **Free** | ₹0 | Unlimited single-site quick checks (rate limited); 1 comparison per month with up to 3 competitors after sign-in; share link |
| **Pro** (owners, freelancers) | ₹1,499 / US$19 per month | 10 comparisons per month, up to 8 competitors, history, PDF, 1 monitored project (weekly) |
| **Agency** | ₹6,999 / US$89 per month | 50 comparisons, 10 competitors, 10 monitored projects, white-label PDF, bulk prospect scans (500 per month), client workspaces |
| **Enterprise** | Custom | Higher limits, more competitors, scheduled exports, SSO later |
| **One-off report** | ₹499 / US$7 | One full comparison with PDF, no subscription (good for owners who will never subscribe) |

At an estimated unit cost of US$0.30–0.67 per comparison (03-architecture §12), Pro's 10 comparisons cost at most about US$7 against US$19 revenue, so every plan carries a healthy margin. Prices are **hypotheses**: test them with the first 20 paying users before committing.

### Go-to-market order

1. Keep the free single-site check as the top of the funnel; it already exists.
2. Launch comparison (Phase 2–3) to freelancers first. The WhatsApp report link is the viral loop: every report a freelancer sends shows the LeadLeak brand to a business owner.
3. Add monitoring (Phase 4) for recurring revenue.
4. Add agency white-label and bulk (Phase 5).

**Usefulness comes before monetisation:** no paywall in Phases 1–3. Measure activation (comparison completed) and sharing first.

### Success metrics

- Activation: % of quick-check users who start a comparison (target 15 %)
- Completion: % of started comparisons that reach a report (target 85 %)
- Share rate: % of reports shared or exported (target 30 %)
- Accuracy: user-reported "this is wrong" per 100 findings (target < 2)
- Unit cost per comparison (target per NFR-7)

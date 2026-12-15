# LeadLeak — find where a business website loses customers

![LeadLeak](public/og.png)

**Live:** https://getleadleak.vercel.app · **Code:** https://github.com/codex2025/Lead-leak

Small businesses pay for a website and then never find out whether it works. Enquiry forms post nowhere,
phone numbers can't be tapped, there is no WhatsApp button, the certificate has expired, or a leftover
`noindex` hides the whole site from Google. Nobody tells the owner; the customers just leave.

LeadLeak scans a website in about 10 seconds and answers one question: **where is this site losing enquiries,
and what should be fixed first?** Every finding shows the evidence it is based on, why it matters, how to fix it,
and roughly how long the fix takes.

## What it checks

| Area | Checks |
|---|---|
| Can customers contact you? | Enquiry form present and where it actually sends · form length · tap-to-call phone link · WhatsApp link · contact page works · Google Maps / directions |
| Do visitors trust it? | HTTPS and certificate validity · http → https redirect · insecure (mixed) content · form sends data securely · basic security headers · software versions advertised · outdated © year · broken links (sampled) · email exposed to spam bots |
| Can customers find you? | `noindex` left on · page title · search description · WhatsApp / social link preview (Open Graph) · LocalBusiness structured data · main heading · content only visible after JavaScript |
| Fast and mobile-ready? | Mobile viewport · server response time · page weight · image descriptions |
| Can you measure enquiries? | Analytics present (GA4, GTM, Meta Pixel, Clarity, Plausible, …) |

Up to 27 checks per scan, each scored pass / improve / leak and weighted by impact into a 0–100 score.

## What the user gets

- A score, a grade and a one-line verdict
- **Fix these first** — the three highest-impact problems
- A category breakdown and every finding with its evidence
- A "what could fixing this be worth?" calculator using the owner's own numbers (no invented uplift figures)
- **Copy fix list**, **Copy / send WhatsApp message** (for freelancers pitching a prospect), **Save as PDF**
- Shareable report links (`/?url=example.com`) and recent scans kept in the browser

## Who it is for and how it makes money

- **Business owners:** a free health check of their own site.
- **Freelancers and web agencies:** scan a prospect's site, send the top three issues on WhatsApp, and open the
  conversation with evidence instead of a cold pitch.

Possible model: free single scans; a paid plan for agencies with white-label PDF reports, bulk scans of a
prospect list, and monthly re-scans that alert the owner when something breaks (expired certificate, dead form).

## Competitor comparison

Enter your website and the words customers search (optionally a city). LeadLeak finds the business
websites ranking for those words, shows where you appear, compares up to 5 competitors with your site, lists
what they have that you don't, and builds a downloadable PDF report. You can also add competitors yourself.

Automatic finding needs a [Serper](https://serper.dev) API key in `SERPER_API_KEY` (in `.env.local` locally, and
in the Vercel project's environment variables). Without it, add competitor websites by hand.
For development without a key: `node dev-server.mjs --sample-search=results.json`.

## Security design

A server that fetches any URL a visitor types can be abused to reach internal networks (SSRF). LeadLeak:

- resolves the hostname and **refuses private, loopback, link-local, carrier-NAT and metadata addresses inside the
  socket's DNS lookup**, so a domain cannot pass the check and then connect somewhere internal;
- refuses literal internal IPs in any spelling (`127.0.0.1`, `2130706433`, `[::1]`, `::ffff:127.0.0.1`);
- allows only http/https on ports 80/443, re-checks every redirect hop, caps each response (1.5 MB) and time (9 s);
- rate-limits scans per IP;
- renders all scanned content as text, never HTML, so a hostile page title cannot inject script;
- serves itself with a strict Content-Security-Policy, frame protection, `nosniff` and a referrer policy.

## Run locally

```bash
npm install
npm run dev      # http://localhost:5180
npm test         # 9 tests: scoring, JavaScript-built pages, form detection, SSRF blocking
```

Deploy: `vercel deploy --prod` (static `public/` plus the `api/scan.js` function).

## Limits, stated plainly

- It reads the raw HTML. Sites built entirely with JavaScript are flagged as such, and items it cannot see are
  marked "Improve", not "Leak".
- It cannot submit a form, so "where the form sends" is read from the page, not tested end to end.
- Response time is one measurement from the server's region, not from the visitor's city.
- It checks the homepage, the contact page and up to 8 internal links, not the whole site.

## Structure

```
api/scan.js        orchestrates a scan (homepage, http→https, contact page, link sample)
lib/safeFetch.js   SSRF-safe fetcher with redirects, size and time limits
lib/analyze.js     the checks, scoring and category breakdown (pure, no network)
public/            the single-page app (HTML, CSS, JS)
test/              node:test suite
```

Built by Praveen Kumar S · MIT License

## Fix it for me (WordPress)

After a comparison, the report offers to make the missing fixes on the owner's WordPress site.

```
report (what competitors have)  ->  plan  ->  wording  ->  draft on the site  ->  preview  ->  owner approves  ->  live  ->  check again
```

- **Connector plugin:** `wordpress-plugin/leadleak-connector/` (also served as `/leadleak-connector.zip`). The owner installs it, copies the connection key from Settings → LeadLeak and enters their phone, address and email there. The plugin has five REST routes (`ping`, `site`, `draft`, `publish`, `undo`), each needing the key. It accepts only a fixed list of switches and plain text (title, description, share text, call, WhatsApp, map, enquiry form, show prices, FAQ, budget pages). It cannot run code, edit files or touch users.
- **Preview first:** a draft is only visible to someone holding the secret preview link. Publishing copies it live and keeps a backup; **Undo** restores the backup and removes the pages it made.
- **Facts come from the site, never from the model:** phone, address and prices are read from the connected site. Generated wording may only contain numbers that appear in those facts (`acceptWording` in `lib/agent.js`); anything else falls back to a template.
- **AI wording is optional.** Set `LLM_API_KEY` (and, if not using Groq, `LLM_BASE_URL` and `LLM_MODEL`) in Vercel. Any OpenAI-compatible endpoint works: Groq and Google Gemini have free tiers. Without a key, fixed templates are used and the owner can still approve or undo.
- **Server code:** `api/agent.js` (actions `connect`, `prepare`, `revise`, `publish`, `undo`), `lib/agent.js` (plan, wording, validation), `lib/wp.js` (calls the plugin through `safeFetch`, https only), `lib/llm.js`.
- **Before and after:** the browser keeps the previous result per website and keyword; the next comparison shows "Since your last check" with the checks that were fixed.

The key is sent for one request at a time and is never stored or logged. Only the five plugin routes are reachable with it.

Sample shop for demos: Settings → LeadLeak → "Create the sample shop" builds a small mobiles, laptops and appliances store with made-up products and prices. The prices are saved but hidden until the "show prices" fix is published.

Test the plugin locally with WordPress Playground (no database or hosting needed):

```
npx @wp-playground/cli@latest server --mount-dir wordpress-plugin/leadleak-connector /wordpress/wp-content/plugins/leadleak-connector
```

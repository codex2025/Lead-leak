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
npm run demo     # same, with the AI agent running on a model on this computer (Ollama, qwen2.5:7b)
npm test         # scoring, comparison, the agent and its guards, SSRF blocking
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

- **Connector plugin:** `wordpress-plugin/leadleak-connector/` (also served as `/leadleak-connector.zip`). The owner installs it, copies the connection key from Settings → LeadLeak and enters their phone, address and email there. The plugin's REST routes (`ping`, `site`, `draft`, `publish`, `undo`, `stats`) need the key; `hit` is public and only counts a tap. It accepts only a fixed list of switches and plain text (title, description, share text, call, WhatsApp, map, enquiry form, show prices, FAQ, budget pages). It cannot run code, edit files or touch users.
- **Preview first:** a draft is only visible to someone holding the secret preview link. Publishing copies it live and keeps a backup; **Undo** restores the backup and removes the pages it made.
- **Facts come from the site, never from the model:** phone, address and prices are read from the connected site. Generated wording may only contain numbers that appear in those facts (`acceptWording` in `lib/agent.js`); anything else falls back to a template.
- **The agent takes instructions.** The owner writes "add a festival banner" or "add a question about EMI". The model turns that into a short list of actions, and code checks each one before it reaches the draft (`lib/instruct.js`). It cannot add a number or a promise (free, warranty, delivery) that neither the site nor the owner gave.
- **Checked after publishing.** If the home page or a new page stops loading, or the score falls, the change is undone automatically (`lib/verify.js`).
- **Leads counted.** Call taps, WhatsApp taps, direction clicks and enquiries, kept as daily totals on the owner's own site.
- **Choosing the model.** Any OpenAI-compatible endpoint works. On your own computer: `npm run demo` (Ollama). Hosted: set `LLM_API_KEY`, and `LLM_BASE_URL` / `LLM_MODEL` if not using Groq. With no model, fixed templates are used and requests in words are not available.
- **Letting the owner pick.** Set `OPENROUTER_API_KEY` (and optionally `OPENROUTER_MODEL`, up to three ids, the next used if one fails) to offer OpenRouter beside LeadLeak's own model. `OPENCODE_API_KEY` with `OPENCODE_MODEL` offers a paid OpenCode Zen model; OpenCode's free models only work inside OpenCode. Keys go in `.env.local` or Vercel, never in code. The browser only names a choice. If an outside model fails and a model is running on this computer, that one does the job and the screen says so.
- **Server code:** `api/agent.js`, `lib/agent.js` (plan, wording, validation), `lib/instruct.js`, `lib/verify.js`, `lib/wp.js`, `lib/llm.js`.
- **Before and after:** the browser keeps the previous result per website and keyword; the next comparison shows "Since your last check" with the checks that were fixed.

The key is sent for one request at a time and is never stored or logged by the server. The browser keeps it for that tab only, with the last report, so going back or reloading does not run the check again. It reaches only the plugin's own routes.

Sample shop for demos: Settings → LeadLeak → "Create the sample shop" builds a small mobiles, laptops and appliances store with made-up products and prices. The prices are saved but hidden until the "show prices" fix is published.

Test the plugin locally with WordPress Playground (no database or hosting needed):

```
npx @wp-playground/cli@latest server --mount-dir wordpress-plugin/leadleak-connector /wordpress/wp-content/plugins/leadleak-connector
```

## Connecting

**Connect through WordPress** opens the site's admin; the owner presses Allow and the limited connection key comes back to the report tab, after the `#` in the address so it never reaches a server. The plugin sends it only to the LeadLeak addresses listed in `includes/connect.php`. Pasting the key still works.

## AI agents (MCP)

On WordPress 6.9 or newer the plugin registers three abilities for the official [MCP Adapter](https://github.com/WordPress/mcp-adapter): read the site, read the lead counts, and prepare a preview. There is no publish ability: the owner publishes in Settings → LeadLeak or in LeadLeak. The agent signs in with an application password, which carries the user's rights in the rest of WordPress, so it should only be given to a trusted agent. Text written by an outside agent does not pass LeadLeak's wording guards; the owner reads it in the preview.

## Websites that are not WordPress

For Shopify, Odoo, Wix or plain HTML the owner types their phone and address, sees the fixes on a sandboxed copy of their page (`api/preview.js`: no scripts, opaque origin) and copies plain HTML to paste into their builder (`lib/paste.js`). Publishing is by hand, and product prices cannot be added this way.

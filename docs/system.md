# System concept

## The product in one line

Find what your competitors' websites have that yours does not, then let an agent add it, with your
approval.

## The loop

```
check my site + competitors  ->  report  ->  plan  ->  wording  ->  preview  ->  approve  ->  live  ->  check again
```

## Parts

```
Browser (public/)            report, PDF, "Fix it for me" panel
      |
Server (api/, lib/)          scan, find competitors, compare, run the agent
      |             \
      |              Language model (optional): any OpenAI-compatible endpoint
      |
WordPress site + LeadLeak Connector plugin (wordpress-plugin/)
      |
Other AI agents (optional) through WordPress MCP: read and prepare previews only
```

| File | Job |
|---|---|
| `api/scan.js`, `api/compare.js`, `api/discover.js` | Scan one site, compare sites, find competitors (Serper) |
| `api/agent.js` | Agent endpoint: models, connect, prepare, revise, publish, undo, stats, code, code_revise, gh_connect, gh_publish, gh_undo |
| `api/preview.js` | Sandboxed preview of a page that is not on WordPress |
| `lib/analyze.js` | 27 checks, weights and score. Rules only, no AI |
| `lib/compare.js`, `lib/offers.js` | Comparison on checks every site can be measured on; features competitors offer |
| `lib/agent.js` | Plan, wording, validation of model output. No network |
| `lib/instruct.js` | Turns the owner's words into a fixed set of actions, with guards |
| `lib/verify.js` | Checks the site after publishing; the agent undoes if it got worse |
| `lib/paste.js` | Preview and paste-in code for sites that are not WordPress |
| `lib/gate.js`, `scripts/share-model.mjs` | Key-checking gate in front of Ollama and a Cloudflare quick tunnel (`npm run share-model`) |
| `lib/github.js` | Commits the paste-in code to the owner's GitHub repository (default branch) and undoes it |
| `public/js/agent.js` | Fix it for me screens; the chat with the agent and model badges (`public/img/models/`) |
| `wordpress-demo/` | The demo shop's theme and home page (not part of the product) |
| `lib/llm.js` | Which models are offered (laptop, OpenRouter, OpenCode), the call, the fallback |
| `lib/wp.js` | Calls the plugin, https only |
| `lib/safeFetch.js` | The only way the server fetches a website (blocks private networks) |
| `lib/auth.js` | Checks the Google sign-in (Firebase ID token) on the server; off when `FIREBASE_PROJECT_ID` is not set |
| `api/config.js` | Public settings for the browser (the Firebase web settings) |
| `public/index.html`, `landing.css`, `js/landing.js` | Landing page at `/`: product preview tabs, sign-in window |
| `public/app.html` | The checker at `/app` (Vercel `cleanUrls`; the dev server does the same) |
| `public/js/auth.js` | Google sign-in in the browser; `authFetch` adds the sign-in to every check |
| `public/js/main.js` | Checker and report screens (`body[data-view]`), the form flows, keeping the report for the tab |
| `public/js/parts.js` | Report building blocks; `layout()` makes one page per group (tabs, routing by `#p-…` or a section id), the section menu, and marks the section being read |
| `public/style.css` | All colours as variables at the top; no framework |

## The WordPress connector

REST routes at `/?rest_route=/leadleak/v1/<route>`, header `X-LeadLeak-Key`. A draft is visible only with
the secret preview link. Publishing keeps a backup; undo restores it. Changes it accepts are listed in
`llc_clean_changes` in `includes/state.php`: that function is the security boundary.

## Safety rules enforced in code

1. The server only contacts public addresses.
2. The connection key is sent per request and never stored or logged by the server. The browser keeps it in
   `sessionStorage` (one tab, gone when closed), with the last report, so Back and reload restore the place.
3. The browser can only name a configured model; addresses and keys stay on the server (`lib/llm.js`).
   Model text may contain only numbers found in the site's facts or the owner's own instruction.
4. Nothing is published without an explicit publish action.
5. Pages the owner made are never overwritten.
6. Scanned content is shown as text, never as HTML.

## Why it can be sold

The check is free and brings the owner in. The fix is a one-time sale. The weekly recheck and the lead
count give a reason to pay monthly. Web freelancers are a second customer who brings many sites.

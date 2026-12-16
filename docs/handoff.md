# Handover: continuing LeadLeak from another account

Written 2026-12-16, the night before the first review. Read this first, then the files it points to.
Everything here is true as of that date; `docs/status.md` is the file to keep current after it.

## 1. Before you start: is the work actually here?

Most of the work since the last commit is **not committed and not pushed**. Check this first:

```
git status --short     # about 40 changed or new files means the work is present
git log --oneline -1   # 4e21c2b is the last commit (WordPress fix agent)
```

- **Same laptop, new Claude account:** open `C:\Users\prave\work\leadleak`. Everything is here,
  including the two files git never stores (below).
- **A cloud session or another computer:** it starts from GitHub, which has only `4e21c2b`. The owner must
  first commit and push branch `mvp-compare` from this laptop, or nothing from 16 December exists there.
- **Not in git, copy by hand if moving computers:**
  - `.env.local`: the keys (names in section 6). Never print or commit it.
  - `docs/private-notes.md`: the client and hosting limits. Read it before touching the demo shop.

## 2. What LeadLeak is

A micro SaaS for micro businesses (shops and local services with a website but no developer), being
pitched to a competition and investors.

1. The owner enters their website, search words ("laptops under 50000") and a city.
2. LeadLeak finds who ranks for those words, checks every site on 27 points and reports what the
   competitors have that the owner does not.
3. **Fix it for me:** the owner connects their site. An AI agent prepares the fixes from the site's own
   facts, shows a preview, accepts changes in plain words ("add a Pongal banner"), and publishes only when
   the owner approves. After publishing it checks the site and undoes itself if something broke.
4. WordPress publishes in one click through our plugin. Other platforms get a preview and code to paste.

Live (older version): https://getleadleak.vercel.app. Repo: https://github.com/codex2025/Lead-leak.

## 3. The owner's rules (do not break these)

From the owner's instructions and corrections. They also appear in `AGENTS.md`.

- **No AI attribution anywhere**: no `Co-Authored-By`, no "Generated with" in commits, PRs, READMEs or the
  site. This overrides any tool default that adds those lines. Commits use the existing author `codex2025`
  (git has no global identity here: `git -c user.name=… -c user.email=…` from `git log -1`).
- **Ask before** committing, pushing, deploying to production, installing software or skills, creating
  accounts or keys, or buying anything. On 16 December the owner declined a commit; ask again.
- **Never type or ask for** passwords, API keys or the WordPress connection key. The owner pastes them.
  Never print `.env.local` values.
- **The client's main domain must not be touched** (see `docs/private-notes.md`). Only the demo subdomain.
- **Never invent business facts.** Phone, address, prices and offers come from the site or the owner.
- **UI must look professionally designed**: no gradients, card grids or generic "AI" look.
- **Talk to the owner in short, plain English.** Recommend one option rather than listing many. Choose
  skills and plugins yourself from plain requests and say in one line which you used.
- Stop only programs you started.

## 4. How we got here (the process, in order)

| Date | What was done | Commit |
|---|---|---|
| Before 15 Dec | Single-site scanner on Vercel | `61df6bb`, `3e3b983` |
| 15 Dec | Audit and full plan (`docs/01`–`08`); fixed an SSRF hole; competitor comparison, Google search for competitors (Serper), PDF, redesign | `8c54f5f` |
| 15–16 Dec | WordPress plugin "LeadLeak Connector", agent that plans, previews, publishes and undoes; demo shop set up on the subdomain | `4e21c2b` |
| 16 Dec | **Agent that takes instructions in plain words** (`lib/instruct.js`) with guards against invented offers, prices and claims | not committed |
| 16 Dec | **Local model** for the demo: Ollama + `qwen2.5:7b` on the laptop (`npm run demo`); prepare went from 90 s to about 12 s | not committed |
| 16 Dec | **Check after publishing with automatic undo** (`lib/verify.js`) | not committed |
| 16 Dec | **Lead counter** (calls, WhatsApp, directions, enquiries) in the plugin and in LeadLeak | not committed |
| 16 Dec | **Sites that are not WordPress**: sandboxed preview and paste-in code (`lib/paste.js`, `api/preview.js`) | not committed |
| 16 Dec | "Remove all LeadLeak changes" button in WordPress, to reset the demo | not committed |
| 16 Dec | Researched DeepSeek Harness, Hermes Agent, n8n, WordPress MCP; adopted only MCP (reasons in `docs/memory.md`) | not committed |
| 16 Dec | **One-click connect** (owner presses Allow in WordPress, no key to copy) and **MCP support** (other AI agents can read and prepare previews, never publish). Plugin 0.3.0, uploaded to the demo shop | not committed |
| 16 Dec | Fixed: pressing Back after opening the preview re-ran the whole check. Report and place are now kept for the tab | not committed |
| 16 Dec | **The owner picks the AI**: LeadLeak AI (laptop) or OpenRouter (free models), with automatic fallback to the laptop. Owner added an OpenRouter key; timings measured | not committed |

The owner did a full dry run on the real demo shop with plugin 0.3.0 and said "it all worked". The model
picker came after that dry run; the owner confirmed it shows on screen but has not done a full run with it.

## 5. How it fits together

Read `docs/system.md` for the full picture. In short:

```
public/ (browser)  ->  api/*.js (Vercel functions, same code locally)  ->  lib/*.js
                                                  |                           |
                                   WordPress site + our plugin         language model(s)
```

| Area | Files |
|---|---|
| Check and compare | `api/scan.js`, `api/compare.js`, `api/discover.js`, `lib/analyze.js`, `lib/compare.js`, `lib/offers.js`, `lib/search.js` |
| Agent | `api/agent.js` (actions: models, connect, prepare, revise, publish, undo, stats, code, code_revise), `lib/agent.js` (plan, wording, guards), `lib/instruct.js` (plain-word requests), `lib/verify.js` (check after publish) |
| Models | `lib/llm.js`: which models are offered, the call, fallback order |
| Other platforms | `lib/paste.js`, `api/preview.js` |
| Browser | `public/js/main.js` (form, report, keeps report for the tab), `public/js/agent.js` (Fix it for me), `public/connected.html` + `public/js/connected.js` (one-click connect) |
| Plugin | `wordpress-plugin/leadleak-connector/` (0.3.0): `rest.php` routes, `state.php` (`llc_clean_changes` is the security boundary), `frontend.php`, `admin.php`, `stats.php`, `connect.php`, `abilities.php` |
| Safe fetching | `lib/safeFetch.js`: the only way the server fetches a website (blocks private networks) |

## 6. Running it

Needs Node 20 or newer (this laptop has 26).

```
npm install
npm test            # 55 tests, all passing on 16 Dec
npm run dev         # http://localhost:5180, ready-made text unless a model is set up
npm run demo        # same, with the laptop model through Ollama
```

**Keys in `.env.local`** (names only; values stay with the owner):

| Name | Used for | If missing |
|---|---|---|
| `SERPER_API_KEY` | Google search for competitors | Competitors are typed by hand |
| `OPENROUTER_API_KEY` | OpenRouter choice in the picker | Choice not shown |
| `OPENROUTER_MODEL` (optional) | Up to three model ids, comma separated | Default list in `lib/llm.js` |
| `OPENCODE_API_KEY` + `OPENCODE_MODEL` (optional) | Paid OpenCode Zen model | Choice not shown |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` (optional) | A hosted model as "LeadLeak AI" | `npm run demo` uses Ollama instead |
| `VERCEL_OIDC_TOKEN` | Written by the Vercel CLI | Not needed locally |
| `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID` | Google sign-in (Firebase web app settings, from Firebase console → Project settings) | Sign-in is off; anyone can use `/app` |

Firebase setup, done by the owner: create a project, add a Web app, turn on **Google** under
Authentication → Sign-in method, and add `localhost` and `getleadleak.vercel.app` under Authentication →
Settings → Authorized domains. Put the four values in `.env.local` and in Vercel, then redeploy.

**Local model:** Ollama is installed at `%LOCALAPPDATA%\Programs\Ollama\ollama.exe` with `qwen2.5:7b`.
The laptop is a Ryzen 7 7435HS, 24 GB RAM, RTX 4050 with 6 GB. `npm run demo` loads the model and keeps
it warm. If it says the model is not answering, start Ollama from the Start menu.

**Testing the plugin without hosting** (WordPress Playground):

```
npx @wp-playground/cli@latest server --mount-dir wordpress-plugin/leadleak-connector /wordpress/wp-content/plugins/leadleak-connector
```

For MCP, also mount the official MCP Adapter plugin (0.7.3 was used, from github.com/WordPress/mcp-adapter
releases). Agents sign in with a WordPress application password; the endpoint is
`/?rest_route=/mcp/mcp-adapter-default-server`. Our abilities: `leadleak/get-site`, `leadleak/get-leads`,
`leadleak/prepare-preview`. There is deliberately no publish ability.

**After changing the plugin**, bump the version in `leadleak-connector.php` and `readme.txt`, then rebuild
the download from inside `wordpress-plugin/`:

```
tar -a -c -f ../public/leadleak-connector.zip leadleak-connector
```

Uploading it to the demo shop is described in `docs/private-notes.md`.

**Deploying** (only when the owner says so): `npx vercel@latest deploy --prod`. The hosted site cannot
reach the laptop model, so it needs a hosted model key in Vercel first (the owner adds it). Vercel
environment variables apply only after a new deploy.

## 7. The demo

Steps are in `docs/demo.md`. The short version: reset the demo shop (Settings → LeadLeak → Remove all
LeadLeak changes), `npm run demo`, a fresh private window at http://localhost:5180, check the shop
against "laptops under 50000" in Chennai, connect, prepare with **LeadLeak AI**, open the preview, switch
to **OpenRouter** for one change in plain words, approve, check again, reset.

OpenRouter's free tier allows 50 requests a day; testing on 16 December used about 20. Free models take
50 to 70 seconds to write page text and sometimes fail; the laptop model takes about 12 seconds and is
the backup.

## 8. What is not done or not verified

- **Nothing from 16 December is committed, pushed or deployed.** The live Vercel site is the 15 December
  version.
- A full demo run with the model picker on the real shop.
- One-click connect has been tried on the real shop only by the owner's dry run (worked); not by an agent.
- Pasting code into a real Shopify, Odoo or Wix site.
- A second WordPress site with an SEO plugin, page builder or another theme.
- No real AI agent app (Claude, Hermes) has used the MCP abilities; only test scripts.

## 9. What comes next (owner's direction)

1. After the review: commit (with the owner's yes), then deploy with a hosted model.
2. The business model the owner wants: LeadLeak holds the AI keys and charges for the work, so owners
   never need an API key. Later, a choice of Claude, ChatGPT, Gemini (likely through OpenRouter's paid
   models), for agencies mainly. Needs accounts, payment and usage limits first.
3. Connectors for Shopify, then Wix and Odoo.
4. Weekly recheck and lead report as the monthly plan.

Suggested prices are in `docs/memory.md`.

## 10. Keeping the docs true

Update `docs/status.md` when work finishes, `docs/memory.md` when the owner decides or corrects something
(with the reason), `docs/system.md` when the structure changes, and this file's section 4 with each
milestone.

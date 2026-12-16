# Status

Last updated 2026-12-16 (handover: see [handoff.md](handoff.md)). Branch `mvp-compare`. `main` is older. Production is deployed from the local
folder with the Vercel CLI, not from git.

## Committed and deployed (`fe27682` on `mvp-compare`, deployed 2026-12-16; sign-in off until Firebase is set up)

- Single-site check, competitor comparison, competitor search, PDF report.
- "Fix it for me" for WordPress: connect, plan, preview, publish, undo, "Since your last check".

## Built and tested, not yet committed or deployed

- Agent chat (2026-12-16, third session): change requests are a chat with the agent. Each answer shows the
  model's maker badge and name (NVIDIA Nemotron via OpenRouter, Qwen on this computer); suggestion chips;
  the preview, changes and Approve sit beside the chat. Tried in the browser at 1280 and 375 wide on the
  paste path with OpenRouter; the WordPress preview screen was drawn with stand-in data.
- With no AI model set up (the live site today: only `SERPER_API_KEY` is set on Vercel), the chat box is
  switched off with a note instead of failing on each request. `api/agent.js` may run 120 seconds, since
  OpenRouter's free models take 50 to 70 seconds to write page text.
- Report pages (2026-12-16): the report is no longer one long page. Tabs under the site name open one
  page per group: Your results, Fix list, Fix it for me, Details (a single-site check has Your results and
  Details). The score summary shows on the first page; each page has its own section menu and a "Next"
  button. The address keeps the page (`#p-agent`, `#ranking`), so back, reload and links work. Printing
  still shows every page. Checked in the browser at 1280 and 375 wide.
- Live check 2026-12-16: OpenRouter works on the live site after deploying `28914f4` (prepare 34 s, a chat
  request 9 s).
- Phones (2026-12-16, for the expo): on screens up to 640 wide the report's pages are an app-style bar at the
  bottom with icons; a page opens at its content; the section strip under each page scrolls sideways; wide
  tables say "Swipe the table sideways"; the chat box and model menu use 16px text so iPhones do not zoom;
  small links got bigger tap areas. Checked at 360, 375, 390 and 430 wide: no sideways scrolling on any
  page, the whole check and the agent chat (paste path, OpenRouter) used on a phone-sized screen.
- Laptop model for the live site: `npm run share-model` (`scripts/share-model.mjs`, gate in `lib/gate.js`,
  tested in `test/gate.test.mjs`) starts a key-checking gate and a Cloudflare quick tunnel. cloudflared
  2026.12.0 is installed. **Not working yet:** on 2026-12-16 the tunnel registered but Cloudflare never
  published the trycloudflare address (NXDOMAIN for minutes, error 530 when sent straight to Cloudflare).
- The OpenRouter key in `.env.local` works (checked 2026-12-16) but is not on Vercel yet.
- GitHub publishing (`lib/github.js`, actions `gh_connect`, `gh_publish`, `gh_undo`): for sites that are not
  WordPress, the owner connects a repository with a fine-grained token, approves, and the fixes are
  committed to the default branch between `<!-- LeadLeak start/end -->` markers. Undo restores the file.
  Tested with a stand-in GitHub (`test/github.test.mjs`). **Not yet tried on a real repository.**
- Demo shop theme `wordpress-demo/metro-mart` (Metro Digital Mart) is live on the demo subdomain; the
  home page content is `wordpress-demo/home-page.html`. Check on 2026-12-16 with "laptops under 50000",
  Chennai: 6th of 6, score 75, 7 fixes, leader 96.

- The agent reads the site's pages and follows instructions (`lib/instruct.js`).
- Guards: no numbers, offers or quality claims that neither the site nor the owner gave.
- Check after publishing, with automatic undo (`lib/verify.js`).
- Lead counter in the plugin and in LeadLeak; "Remove all LeadLeak changes" in WordPress.
- Sites that are not WordPress: preview and paste-in code (`lib/paste.js`, `api/preview.js`).
- Local model: Ollama with `qwen2.5:7b`, started with `npm run demo`. See [demo.md](demo.md).
- The owner picks the AI: LeadLeak's own, OpenRouter (free models) or a paid OpenCode Zen model. Offered only
  when a key is set; if an outside one fails, the laptop model does the job. OpenRouter free models were
  timed with a real key on 2026-12-16: about 50 to 70 seconds to write page text (the laptop takes about 12),
  3 to 11 seconds for a short request, with occasional errors.
- Back and reload restore the report and the assistant's place.
- Plugin 0.3.0: one-click connect (`includes/connect.php`, `public/connected.html`) and three MCP abilities
  for the official MCP Adapter (`includes/abilities.php`). Agents cannot publish through them.

- New interface (2026-12-16, second session): navy and teal colours; the home page explains the three steps
  (Check, Compare, Fix it for me); a report opens as its own screen with "New check" to go back; a section
  menu beside the report (a strip on phones) marks where you are; "Fix it for me" is the main button and
  comes right after the fix list. Checked in the browser at 1280 and 375 wide, text contrast at least 4.5:1.
- Landing page and sign-in (2026-12-16, same session): `/` is a landing page (big website box, product
  preview with four tabs, problem band, feature rows, Fix it for me steps, questions). The checker moved to
  `/app` with the new colours and cards. Google sign-in through Firebase (`public/js/auth.js`) guards `/app`;
  the server checks the sign-in on scan, compare, discover and agent calls (`lib/auth.js`). Old `/?url=`
  links go to `/app`. Checked in the browser at 1280 and 375 wide **with sign-in switched off**.
  **Not yet tried with a real Firebase project**: the owner must create it (see handoff, keys table).

Tested: `npm test` (65 pass); the whole WordPress flow on a local WordPress with the local model
(score 55 to 84, undo back to 55, lead counts, about 12 seconds to prepare once the model is loaded);
the paste path and preview in the browser; the WordPress screens with stand-in server answers.

The demo shop runs plugin **0.3.0** (uploaded 2026-12-16). Connect through WordPress has not yet been
tried there; pasting the key also works.

One-click connect and MCP were tested on a local WordPress with MCP Adapter 0.7.3, and the key handoff
between browser tabs in the built-in browser.

## Not verified

- Google sign-in end to end (needs the owner's Firebase project and its settings in `.env.local` and Vercel).

- A full run with the model picker against the hosted demo shop (the owner's dry run before the picker
  worked end to end).
- Pasting the code into a real Shopify, Odoo or Wix site.
- A second WordPress site with an SEO plugin, a page builder or another theme.
- The model runs about 19% on the CPU because it is slightly larger than the free graphics memory.

## Later

WooCommerce prices and product pages; Shopify, Wix and Odoo connectors; weekly monitoring; accounts and
billing; a hosted model for the public site.

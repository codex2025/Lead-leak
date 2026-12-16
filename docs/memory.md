# Project memory

Facts an agent cannot work out from the code. Add to it; do not let it go stale.

## Owner

- Building LeadLeak for a pitch competition and investor reviews. Goal: a micro SaaS for micro
  businesses (shops and local services with a website but no developer).
- Wants to see it work end to end, not read about it.
- Plain English. Recommend one option rather than listing many.
- On 2026-12-16 the owner moved the work to another Claude account; `docs/handoff.md` was written for that.
- Will not commit until asked again (declined on 2026-12-16).

## Decisions, with the reason

| Decision | Why |
|---|---|
| WordPress connector first | Free, widely used by the target customers, and can be tested locally |
| Preview, then approve, then publish, with undo | The owner's live site must never change without consent |
| The plugin accepts only a fixed list of switches and plain text | A stolen key or a bad model answer cannot run code or edit files |
| Model output is checked in code; templates are the fallback | A small model invents numbers; the product still works with no model |
| Local model (Ollama, qwen2.5:7b) for the demo | No key needed. The laptop has an RTX 4050 with 6 GB |
| Demo runs from the laptop, not Vercel | Vercel cannot reach a model on the laptop |
| Sites other than WordPress get a preview and code to paste, not one-click publishing | No connector for them yet. Social previews and prices cannot be done this way |
| Paste-in code is plain HTML, not injected by script | Search engines and our own re-check can read it |
| ~~Say "our AI agent", not "our AI model"~~ Show the model's maker and name with a badge in the agent chat | Owner asked for a ChatGPT-like chat page that shows which model is working (2026-12-16). Badges are our own lettered marks in `public/img/models/`; official logos can replace the files |
| The agent's change requests are a chat (`chatPanel` in `public/js/agent.js`) | Owner's demo plan: ask for changes like in ChatGPT, then preview and publish |
| GitHub: the fixes are committed straight to the default branch after approval in LeadLeak | Owner's choice (2026-12-16). The preview and approval happen in LeadLeak before the push; "Undo this push" restores the file. The owner pastes a fine-grained token for one repository; it is never stored |
| On phones the report's tabs are a bottom bar | Expo visitors test the live link on their phones (2026-12-16); a tab strip at the top ran off the screen |
| One page per group of functions in the report, chosen with tabs | Owner found everything on one page too much (2026-12-16). The groups are the old menu groups, with Fix it for me as its own page |
| The laptop model is shared through a gate that checks a key, never by exposing Ollama directly | Ollama has no password; anyone with the tunnel address could use or change the models |
| The committed code is rebuilt on the server from the approved changes | The browser never sends raw HTML to commit, so a tampered request cannot push script |
| The demo shop got its own theme (`wordpress-demo/metro-mart`, Metro Digital Mart) | The owner found the old shop "very odd" and chose a professional theme for a made-up shop (2026-12-16). It deliberately leaves contact gaps for LeadLeak to find. We do not clone real businesses' sites |
| Interface: navy (`#0c2d57`) for brand and buttons, teal (`#0b7285`) for "you" and the next step, status as labelled tints | The owner found the old look hard to navigate and asked for simple, professional and easy to use (2026-12-16). Colours live as variables at the top of `public/style.css` |
| A report is its own screen with a section menu; "Fix it for me" is the main button | One long page with the home page above it lost people; the fix is what we sell |
| Landing page at `/` in the style of Ubersuggest; the checker moved to `/app` | Owner asked for a real landing page and found the first redesign "too simple, built-in looking" (2026-12-16) |
| The old "no gradients, no card grids" rule is dropped | Owner chose "anything goes" for the look. Palette now navy `#0a1630`, teal `#08806f`, amber `#ffb547`; brief in [design.md](design.md) |
| Sign-in with Google only, through Firebase | Owner's choice. Firebase is loaded from Google's servers only when the owner has set it up |
| The server checks the sign-in on every check and agent call (`lib/auth.js`), with no new package | Hiding the page alone would leave the paid search and AI open to anyone. Google's public keys and `node:crypto` are enough |
| Firebase and Google sign-in addresses added to the security policy in `vercel.json` | Owner approved; nothing else was opened up |
| With no `FIREBASE_*` settings, sign-in is off and everything works as before | Local work and tests need no account |
| The landing page shows only labelled examples with made-up businesses | Never invent customers, reviews or numbers |

## Looked at and not adopted (2026-12-16)

- n8n: free only for internal use; a product where customers connect their sites needs a commercial
  agreement.
- DeepSeek Harness: developer preview, general-purpose; more power than a fixed set of actions needs.
- Hermes Agent: reported to need a 64,000-token context, too big for a 6 GB card.
- Adopted instead: WordPress Abilities with the official MCP Adapter.

## Choosing the AI (2026-12-16)

- The owner is never asked for an API key. LeadLeak holds the keys and charges for the work.
- OpenRouter free models: 20 requests a minute, 50 a day (1,000 after buying $10 of credits). Its privacy
  settings decide whether providers that may train on the text are used.
- OpenCode Zen's free chat models require OpenCode itself, so only paid ones are wired in.

## Suggested pricing (guesses, not yet tested with customers)

Free check; ₹999 one-time fix; ₹299 a month "Watch" (weekly recheck, competitor changes, lead report);
₹2,999 a month for web freelancers, up to 15 client sites.

## Traps already hit

- Playground `--mount` fails on Windows paths; use `--mount-dir "<folder>" "<path inside WordPress>"`.
- Vercel environment variables only take effect after a new deployment.
- Automatic competitor search needs `SERPER_API_KEY`; without it, competitors are added by hand.
- A site without the plugin answers the REST call with a normal page (HTTP 200), so "not JSON" means
  "plugin not installed".
- Git has no global identity on this machine; reuse the previous commit's author with `git -c`.
- A small local model invents offers ("cash or a discount", "we offer EMI", "handcrafted"). The guards in
  `lib/agent.js` and `lib/instruct.js` catch these; keep a test for every new one found.
- Publishing replaces the live changes, so `prepare` must start from what is already live
  (`mergeChanges`).
- Some large shops (Reliance Digital, Croma) refuse automated visits with HTTP 403.
- cloudflared prints the trycloudflare address before the tunnel is registered; wait for "Registered tunnel
  connection". A new address can stay NXDOMAIN, and the "not found" answer gets cached.
- After `winget install`, the new program is not on PATH in an already open terminal; use its full path.
- Hostinger shell commands chained into one long call can time out; run upload, reset and activate separately.
- In the demo theme, a rule like `.mm-entry > .mm-full { padding: 0 }` wipes the section padding; zero only left and right.

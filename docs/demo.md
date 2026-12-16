# Demo steps

Run the demo from the laptop. The hosted site at getleadleak.vercel.app cannot reach the local model.

## Before the review (once)

1. In the demo shop's WordPress admin, open Settings → LeadLeak and press **Remove all LeadLeak
   changes**. This gives the "before" state.
2. Check the phone, address and email saved on that page.
3. Open Ollama from the Start menu, then start LeadLeak: `npm run demo`, and wait for "The local model is ready."
4. Open http://localhost:5180 in a browser window that has not run this check since the reset, so
   "Since your last check" starts clean.
5. Do one complete run, then press Remove all LeadLeak changes again.

## Show

| Step | What to do | What to say |
|---|---|---|
| 1 | Enter the demo shop, "laptops under 50000", Chennai. Press Check my website | We find who ranks for the words your customers type |
| 2 | Scroll the report | Here is what they have that you do not |
| 3 | Fix it for me: paste the connection key and press Connect with the key (or Connect through WordPress) | One plugin, one click |
| 3b | Under "Which AI should do the work?", pick LeadLeak AI or OpenRouter | The owner needs no key and no AI knowledge |
| 3c | Prepare with LeadLeak AI (faster), then switch to OpenRouter in the chat's AI menu for one request | Same job, a different AI; its logo shows on each answer |
| 4 | Prepare the fixes (about 15 to 90 seconds) | The agent reads your pages and writes from your own facts |
| 5 | Open the preview | Nothing is live yet |
| 6 | In the chat, type "add a Pongal offer banner" (or tap the suggestion) | Like ChatGPT, but it does not invent an offer |
| 7 | Tap "Add a question about EMI" | It will not claim you offer EMI when you did not say so |
| 8 | Approve and publish | It checks the site afterwards and undoes itself if something broke |
| 9 | On the shop, tap WhatsApp; in LeadLeak press Refresh | You can see the leads |
| 10 | Check again | Fixed problems and the new score |

Opening example: thechennaimobiles.com, "mobile and laptop dealers in chennai" (5th of 6, score 68 on 2026-12-16).

For a website that is not WordPress, use "My website is not on WordPress": preview, chat, then code to paste.
If the site deploys from GitHub, connect the repository on the right, then **Approve and push to main**.
Use your own test repository for this, never a client's. Paste the token yourself.

## Let the live site use the laptop model (optional)

`npm run share-model` puts a key-checking gate in front of Ollama (`lib/gate.js`) and opens a Cloudflare
quick tunnel to it. Only chat requests with the key get through; Ollama's other commands are blocked.

1. Once: add `OLLAMA_TUNNEL_KEY` to `.env.local`, a random value of at least 32 characters.
2. Open Ollama, then run `npm run share-model` and keep the window open.
3. On Vercel (Production) set `LLM_BASE_URL` to the address it prints plus `/v1`, `LLM_MODEL` to
   `qwen2.5:7b` and `LLM_API_KEY` to the same value as `OLLAMA_TUNNEL_KEY`. Then redeploy.

A quick tunnel gets a new address on every start, works only while the laptop is awake, and has no
uptime promise. On 2026-12-16 Cloudflare registered the tunnel but never published its address, so it
could not be used. For a fixed, reliable address, a named tunnel needs a free Cloudflare account and a
domain on Cloudflare.

## Honest answers to likely questions

- **Did you build the model?** No. We built the agent. It runs on an open model (Qwen 2.5 7B) today and
  can use a hosted one.
- **Is it built on any standard?** Yes. On WordPress it uses the official Abilities and MCP standard, so other AI agents can prepare previews too. Only the owner publishes.
- **Which platforms publish in one click?** WordPress, and any site deployed from GitHub (Vercel, Netlify,
  Hostinger Git and others). Others get a preview and code to paste.
- **Will it rank me first on Google?** No one can promise that. It fixes what stops visitors from
  contacting you and what stops Google reading your page.
- **Why are some competitors missing?** Some large sites refuse automated visits. The report names them.

## If something goes wrong

- "OpenRouter was not available": the laptop model has done the job, so carry on. Free models have a daily limit.
- "The local model is not answering": open Ollama from the Start menu, then run `npm run demo` again.
- The agent is slow on its first answer while the model loads. Keep talking; it has two minutes.
- No competitors found: add them by hand under "Add competitors you already know".

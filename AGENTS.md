# LeadLeak: start here (for any coding agent)

LeadLeak compares a small business's website with its competitors, shows what is missing, and an agent
fixes it on the owner's site after the owner approves a preview. Live: https://getleadleak.vercel.app

## Read in this order

0. [docs/handoff.md](docs/handoff.md): if you are new to this project, start here. It says what is
   committed, what is not, how the work got here and what comes next.
1. This file: rules and commands.
2. [docs/status.md](docs/status.md): what works today, what is half done, what is next.
3. [docs/memory.md](docs/memory.md): the owner's preferences, decisions and why, traps already hit.
4. [docs/system.md](docs/system.md): the product concept and how the system fits together.
   [docs/demo.md](docs/demo.md): how to run the demo.
5. `docs/private-notes.md`, if present: hosting and client limits. It is not in git. Never publish it.

[docs/ideas/leadleak.md](docs/ideas/leadleak.md) is the business stress test (competitors, weak points,
score, what to validate next). [docs/ideas/market-scan-coimbatore.md](docs/ideas/market-scan-coimbatore.md) has
real check results from 62 Coimbatore business websites (search and Maps).

`docs/01-audit.md` to `docs/08-supervisor.md` are the original plan. Much of it was **not** built
(no Next.js, no Supabase, no accounts). Where they disagree with the files above, the files above win.

## Rules that must not be broken

- No AI attribution anywhere: no `Co-Authored-By`, no "Generated with" lines. Commits use the existing
  git author of this repository.
- Ask the owner before committing, pushing, deploying to production, installing software, creating
  accounts or keys, or buying anything.
- Never type passwords, API keys or connection keys for the owner, and never print values from `.env*`.
- Never invent business facts or numbers. Phone, address, prices and offers come from the connected site
  or the owner.
- UI must look professionally designed and rich, not bare. Gradients, cards and shadows are allowed
  (owner, 2026-12-16). See [docs/design.md](docs/design.md). No made-up customers, reviews, logos or usage numbers.
- Plain Node ESM with no framework. Keep the strict Content-Security-Policy in `vercel.json`.
- Write user-facing text in short, plain English.
- Never touch the client's main domain named in `docs/private-notes.md`; only the demo subdomain.
- Stop only programs you started.

## Commands

```
npm install
npm run dev     # http://localhost:5180, templates unless an AI key is set
npm run demo    # same, with the local model through Ollama (see docs/handoff.md)
npm test
```

WordPress plugin, tested locally without a database or hosting:

```
npx @wp-playground/cli@latest server --mount-dir wordpress-plugin/leadleak-connector /wordpress/wp-content/plugins/leadleak-connector
```

After changing the plugin, rebuild the download the site serves (run inside `wordpress-plugin/`):

```
tar -a -c -f ../public/leadleak-connector.zip leadleak-connector
```

Deploy (only when the owner says so): `npx vercel@latest deploy --prod`

## Keeping these docs true

When you finish a piece of work, update `docs/status.md`. When the owner corrects you or a decision is
made, add it to `docs/memory.md` with the reason. When the structure changes, update `docs/system.md`.

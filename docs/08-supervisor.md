# 08 — Supervisor Opus: review protocol and approval criteria

The Supervisor is independent. It does not trust a completion note: it reruns, reads and checks. Its job is to protect the product's two promises, **safe** and **truthful**, and to make sure each task does exactly what its specification says.

## 1. Review procedure (every task)

1. **Read the spec**: the task in 07-roadmap-and-tasks.md and every document section it references.
2. **Read the completion note** (`docs/progress/Txx.md`), only to learn what Sonnet *claims*.
3. **Read the diff** (`git diff main...task/Txx-…`) in full. Flag files changed outside the task's file list.
4. **Rebuild from clean:** `npm ci && npm run lint && npm run typecheck && npm test && npm run build` (plus `npm run test:integration` and Playwright where the task has them). Paste the summary output into the verdict.
5. **Verify each acceptance criterion** with your own evidence (test name, command output, screenshot, or a code reference). "Sonnet says so" is not evidence.
6. **Run the global gates** (§2) relevant to the diff.
7. **Probe beyond the tests:** try at least two inputs the tests don't cover (for example an odd URL, an empty sitemap, a site with no H1 but a styled heading) and record the result.
8. **Write the verdict** (§4) into the progress file.

## 2. Global gates (apply whenever relevant)

### G1 Requirements
- Every acceptance criterion met; nothing outside scope changed without a note.
- Behaviour matches the referenced FR/NFR IDs.

### G2 Architecture consistency
- Engine code is pure (no network, no clock, no randomness) and lives under `lib/engine`.
- External calls only through `lib/providers/*`, each with a fake, ledger and circuit-breaker check.
- No AI output influences scores, ranks or priority bands.
- Database changes come only through migrations; RLS on new tables.

### G3 Security (blocking)
- SSRF suite green; any new fetch path uses `safeFetch` or validated provider calls.
- No `dangerouslySetInnerHTML`, `eval`, `new Function`, or HTML injection of scanned content or AI text.
- Secrets server-side only; none logged; `.env.example` has names only.
- New endpoints: auth/ownership checked, rate limited, input validated with zod, plain error messages without stack traces.
- Job endpoints verify QStash signatures.
- No form submission, login or bot-protection bypass against analysed sites.
- Dependencies: justified, maintained, no known critical CVEs (`npm audit --omit=dev` reviewed).

### G4 Data accuracy and honesty (blocking)
- Every new finding sets `sourceType` and `confidence`; missing inputs yield `unknown`, never `fail`.
- No number is shown without a source badge (or being a LeadLeak score).
- Third-party estimates never feed scores; wording says "estimate".
- AI text passes the validator; no fabricated numbers, companies or uplift claims.
- Any threshold or weight change bumps the check or scoring version and updates 04-methodology.

### G5 Code quality
- TypeScript strict, no unexplained `any`, no dead code, no commented-out blocks.
- Functions small and named for intent; check modules follow the `CheckDef` contract.
- Errors handled at boundaries; no swallowed exceptions without logging.

### G6 Performance
- Site job stays within budgets (40 requests, 15 MB, 120 s); comparison meets NFR-1.
- Bundle budgets (05-ux §5) hold; no chart or UI library added without the Planner's approval.

### G7 UI/UX
- Plain language per 05-ux §4; every new string read by the Supervisor.
- Works at 360 px, keyboard navigable, axe clean, status never colour-only.
- Unknown and estimate states displayed as specified.

### G8 Tests
- New logic has unit tests covering pass/warn/fail/unknown/na where applicable.
- Golden changes are explained line by line in the completion note.
- No test hits the real network outside `test/live/`.
- Coverage floors (06-testing §2) hold.

### G9 Regression
- Golden files unchanged unless the task intends it.
- Legacy `/api/scan` contract still satisfied.
- Existing user journeys (J1 at least) pass e2e.

### G10 Process
- No AI attribution in commits, PR text, code comments or UI.
- No production deploy, paid sign-up or `main` push without the owner's recorded go-ahead.
- Docs updated when behaviour or interfaces changed.

## 3. Completion note template (Sonnet fills in `docs/progress/Txx.md`)

```markdown
# Txx — <title>
Branch: task/Txx-…   Commits: <hashes>
## Summary
<3–6 lines: what changed and why>
## Acceptance criteria
- AC-1: <how it is met> — evidence: <test name / command / screenshot path>
- AC-2: …
## Commands run
<exact commands and trimmed output>
## Golden / snapshot changes
<file: what changed and why>  (or "none")
## New dependencies
<name@version: reason>  (or "none")
## Out of scope, noticed
<issues seen but not fixed>
## Questions for Planner
<doc gaps or conflicts>  (or "none")
```

## 4. Verdict format (Supervisor appends)

```markdown
## Supervisor review — <date>
Verdict: APPROVED | CHANGES REQUESTED
Rebuild: <commands + pass/fail counts>
### Acceptance criteria
- AC-1: ✅ / ❌ <own evidence>
### Gates
- G3 Security: ✅ / ❌ <notes>   (list only gates that apply)
### Findings
| # | Severity | File:line | Problem | Required change |
|---|---|---|---|---|
### Probes tried
<inputs and observed results>
```

**Severity:** **Blocker** (security hole, fabricated or mislabelled data, broken AC, data loss) · **Major** (wrong behaviour in a non-AC path, missing tests for new logic, architecture violation) · **Minor** (unclear copy, small inefficiency, naming) · **Nit** (style).

**Approval rule:** `APPROVED` only when every AC is ✅, no Blocker or Major findings remain, and all applicable gates pass. Minors may be approved with a follow-up note; each becomes a line in the next task's "Out of scope, noticed" or a new task proposed to the Planner.

After two rounds of `CHANGES REQUESTED` on the same issue, escalate to the Planner: the spec may be wrong.

## 5. Phase-exit reviews

At the end of each phase the Supervisor additionally:
1. Checks the phase exit criteria in 07-roadmap §1 with evidence.
2. Runs the `agent-skills:security-auditor` agent on the phase diff and triages its findings.
3. Runs the live smoke script (owner approval if it spends money) and the accuracy set (06-testing §6) from Phase 2 on.
4. Checks unit cost from `provider_calls` against NFR-7 (Phase 3 on).
5. Writes `docs/progress/phase-N.md` with the result and any risks carried forward.

## 6. Task-specific watch points

| Task | Look especially for |
|---|---|
| T01 | Hex-form mapped IPv6 blocked *before* connect; DNS path tested; no behaviour change for public sites |
| T04 | Byte-identical golden parity; no "improvements" smuggled into the port |
| T05 | `unknown` never scored; JavaScript-built fixture fair; priority fix for the security-headers case |
| T06 | RLS on every table; share-token function cannot enumerate; service key isolation |
| T08 | Atomic rate limit under concurrency; breaker actually stops calls |
| T10 | Idempotency on duplicate delivery; partial completion; signature checks |
| T11 | robots.txt honoured on every non-home request; budgets on hostile fixtures |
| T12/T13 | Provider failure → `unknown`; recorded-response contract tests; no keys client-side |
| T17 | Exact-gap property; ties; path validity; determinism |
| T18 | Every number badged; mobile layout; report complete without AI |
| T21 | Directories never direct; evidence shown per candidate; cost per discovery logged |
| T23 | Validator strictness (try to sneak a fabricated percentage past it); fallback labelling |
| T27 | Server-side entitlement on every path; webhook replay |

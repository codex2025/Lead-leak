// POST /api/agent  { action, site, key, ... }  ->  JSON
// The fix agent. WordPress actions: connect, prepare, revise, publish, undo, stats.
// Other websites (no connector): code, code_revise.
// Websites deployed from GitHub: gh_connect, gh_publish, gh_undo (fixes committed to the default branch).
// The connection key and the GitHub token are used for the one request and never stored or logged.
import { safeFetch, normaliseInput, ScanError } from '../lib/safeFetch.js';
import { siteOrigin, cleanKey, wpCall } from '../lib/wp.js';
import { cleanAnalysis, buildFacts, buildPlan, aiWording, buildChanges, describeChanges } from '../lib/agent.js';
import { instruct } from '../lib/instruct.js';
import { snapshot, judge } from '../lib/verify.js';
import { pageInfo, cleanDetails, siteFromOwner, pastePlan, pasteRows, cleanChanges, renderBlocks } from '../lib/paste.js';
import { llmJson, providers, modelChoices } from '../lib/llm.js';
import { send, clientIp } from './scan.js';
import { requireUser } from '../lib/auth.js';
import { cleanRepo, cleanToken, cleanPath, cleanCommit, ghConnect, ghPublish, ghUndo } from '../lib/github.js';

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
const MAX_BODY = 60_000;
const hits = new Map(); // best effort, per server instance

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > MAX_PER_WINDOW;
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new ScanError('bad_url', 'That request is too large.');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new ScanError('bad_url', 'The request was not valid.'); }
}

/** The owner's own page, for websites without the connector. */
async function readPage(site) {
  const page = await safeFetch(normaliseInput(site), { timeoutMs: 12_000 });
  if (page.status >= 400) throw new ScanError('http_error', `The website answered with an error (HTTP ${page.status}).`);
  return page;
}

/** Keeps what is already live and lays the new fixes on top, so publishing never drops an earlier one. */
export function mergeChanges(live, fresh) {
  const base = live && !Array.isArray(live) ? live : {};
  const out = { ...base, ...fresh };
  if (base.pages && fresh.pages) out.pages = [...fresh.pages, ...base.pages.filter((p) => !fresh.pages.some((n) => n.slug === p.slug))].slice(0, 4);
  return out;
}

/**
 * The model the owner picked. If an outside one fails (free tiers have daily limits), the model on
 * this computer does the job and the owner is told so.
 */
function picked(choice, send) {
  const list = providers();
  const first = list.find((p) => p.id === choice) || list[0];
  const out = { ask: undefined, used: first?.label || '', note: '' };
  if (!first) return out;
  out.ask = async (system, user) => {
    try { return await send(system, user, { provider: first }); } catch (e) {
      const backup = list.find((p) => p.local && p.id !== first.id);
      if (!backup) throw e;
      out.used = backup.label;
      out.note = `${first.label} was not available (${e.message}), so ${backup.label} did this.`;
      return send(system, user, { provider: backup });
    }
  };
  return out;
}

const preview = (draft) => ({ preview: draft.preview_url, previewPages: draft.preview_pages, notes: draft.notes, changes: draft.changes, rows: describeChanges(draft.changes) });

async function pasteRun(body, deps) {
  const ai = picked(body.model, deps.llm);
  const by = () => ({ modelUsed: ai.used, modelNote: ai.note });
  const page = await deps.readPage(body.site);
  const info = pageInfo(page.body, page.url);
  const details = cleanDetails(body.details, info);
  const analysis = cleanAnalysis(body.analysis);
  if (!details.city) details.city = analysis.city;
  const site = siteFromOwner(details, info);
  const facts = buildFacts(analysis, site);
  const answer = (changes, extra) => ({ details, changes, rows: pasteRows(changes), code: renderBlocks(changes, details, info), ...extra });
  if (body.action === 'code_revise') {
    const r = await deps.instruct(cleanChanges(body.changes), body.instruction, facts, { site, ask: ai.ask });
    return answer(cleanChanges(r.changes), { done: r.done, refused: r.refused, ...by() });
  }
  const plan = pastePlan(analysis, site, facts);
  if (!plan.some((i) => i.auto)) throw new ScanError('nothing_to_do', 'There is nothing to add to this page from the report. Add your phone number and address, then try again.');
  const w = await deps.aiWording(facts, { ask: ai.ask });
  return answer(buildChanges(plan, w.wording, facts), { plan, ai: w.ai, aiNote: w.reason || '', ...(w.ai ? by() : {}) });
}

/** Websites deployed from GitHub. The code committed is rebuilt here from the approved changes. */
async function githubRun(body, deps) {
  const target = { repo: cleanRepo(body.github?.repo), token: cleanToken(body.github?.token), path: cleanPath(body.github?.path) };
  const opts = deps.githubFetch ? { fetchImpl: deps.githubFetch } : {};
  if (body.action === 'gh_connect') return ghConnect(target, opts);
  if (body.action === 'gh_undo') return ghUndo(target, cleanCommit(body.commit), opts);
  const page = await deps.readPage(body.site);
  const info = pageInfo(page.body, page.url);
  const details = cleanDetails(body.details, info);
  const blocks = renderBlocks(cleanChanges(body.changes), details, info);
  return ghPublish(target, blocks, opts);
}

export async function run(body, call = wpCall, overrides = {}) {
  const deps = { aiWording, instruct, snapshot, readPage, llm: llmJson, ...overrides };
  if (body.action === 'models') return { models: modelChoices() };
  if (body.action === 'code' || body.action === 'code_revise') return pasteRun(body, deps);
  if (['gh_connect', 'gh_publish', 'gh_undo'].includes(body.action)) return githubRun(body, deps);

  const origin = siteOrigin(body.site);
  const key = cleanKey(body.key);
  const wp = (route, opts) => call(origin, key, route, opts);
  // The check around publishing must never be the reason publishing fails.
  const look = (pages) => deps.snapshot(origin, pages).catch(() => null);

  switch (body.action) {
    case 'connect': {
      const [info, site] = await Promise.all([wp('ping'), wp('site')]);
      const priced = (site.products || []).filter((p) => p.price != null).length;
      return { connected: true, name: info.name, wordpress: info.wordpress, plugin: info.plugin, seoPlugin: info.seo_plugin, indexable: info.indexable, products: priced, hasDraft: info.has_draft, hasLive: info.has_live };
    }
    case 'prepare': {
      const analysis = cleanAnalysis(body.analysis);
      const site = await wp('site');
      const facts = buildFacts(analysis, site);
      const plan = buildPlan(analysis, site, facts);
      const hasLive = site.live && Object.keys(site.live).length > 0;
      const fixes = plan.some((i) => i.auto);
      if (!fixes && !hasLive) throw new ScanError('nothing_to_do', 'There is nothing the connector can fix on this site right now.');
      const ai = picked(body.model, deps.llm);
      const w = fixes ? await deps.aiWording(facts, { ask: ai.ask }) : null;
      const changes = mergeChanges(site.live, fixes ? buildChanges(plan, w.wording, facts) : {});
      const draft = await wp('draft', { method: 'POST', body: { changes } });
      return { plan, ai: w ? w.ai : true, aiNote: w?.reason || '', modelUsed: w?.ai ? ai.used : '', modelNote: ai.note, facts: { name: facts.name, city: facts.city }, ...preview(draft) };
    }
    case 'revise': {
      const analysis = cleanAnalysis(body.analysis);
      const site = await wp('site');
      const facts = buildFacts(analysis, site);
      const ai = picked(body.model, deps.llm);
      const r = await deps.instruct(body.changes || {}, body.instruction, facts, { site, ask: ai.ask });
      const by = { modelUsed: ai.used, modelNote: ai.note };
      if (!r.done.length) return { done: [], refused: r.refused, ...by };
      const draft = await wp('draft', { method: 'POST', body: { changes: r.changes } });
      return { done: r.done, refused: r.refused, ...by, ...preview(draft) };
    }
    case 'publish': {
      const before = await look();
      const done = await wp('publish', { method: 'POST', body: {} });
      const after = before ? await look(done.pages) : null;
      const check = before && after ? judge(before, after) : { checked: false, ok: true, problems: [] };
      let rolledBack = false;
      if (!check.ok) {
        await wp('undo', { method: 'POST', body: {} });
        rolledBack = true;
      }
      return { published: !rolledBack, rolledBack, check, at: done.published_at, pages: rolledBack ? [] : done.pages };
    }
    case 'undo': {
      const done = await wp('undo', { method: 'POST', body: {} });
      return { undone: true, at: done.undone_at };
    }
    case 'stats': {
      const s = await wp('stats');
      return { since: s.since, week: s.week, month: s.month };
    }
    default:
      throw new ScanError('bad_url', 'Unknown action.');
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
  if (!(await requireUser(req, res, send))) return;
  if (rateLimited(clientIp(req))) return send(res, 429, { error: 'Too many requests in a minute. Please wait a moment and try again.' });
  try {
    return send(res, 200, await run(await readJson(req)));
  } catch (e) {
    if (e instanceof ScanError) {
      const status = ['bad_url', 'blocked', 'bad_key'].includes(e.code) ? 400 : e.code === 'locked' ? 429 : 422;
      return send(res, status, { error: e.message, code: e.code });
    }
    console.error('agent failed', e.message);
    return send(res, 500, { error: 'Something went wrong. Please try again.' });
  }
}

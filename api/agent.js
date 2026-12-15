// POST /api/agent  { action, site, key, ... }  ->  JSON
// The fix agent. Actions: connect, prepare, revise, publish, undo.
// The connection key is used for the one request and never stored or logged.
import { ScanError } from '../lib/safeFetch.js';
import { siteOrigin, cleanKey, wpCall } from '../lib/wp.js';
import { cleanAnalysis, buildFacts, buildPlan, aiWording, reviseWording, buildChanges, describeChanges } from '../lib/agent.js';
import { llmConfigured } from '../lib/llm.js';
import { send, clientIp } from './scan.js';

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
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

export async function run(body, call = wpCall, wording = { aiWording, reviseWording }) {
  const origin = siteOrigin(body.site);
  const key = cleanKey(body.key);
  const wp = (route, opts) => call(origin, key, route, opts);

  switch (body.action) {
    case 'connect': {
      const [info, site] = await Promise.all([wp('ping'), wp('site')]);
      const priced = (site.products || []).filter((p) => p.price != null).length;
      return { connected: true, name: info.name, wordpress: info.wordpress, seoPlugin: info.seo_plugin, indexable: info.indexable, products: priced, hasDraft: info.has_draft, hasLive: info.has_live, ai: llmConfigured() };
    }
    case 'prepare': {
      const analysis = cleanAnalysis(body.analysis);
      const site = await wp('site');
      const facts = buildFacts(analysis, site);
      const plan = buildPlan(analysis, site, facts);
      if (!plan.some((i) => i.auto)) throw new ScanError('nothing_to_do', 'There is nothing the connector can fix on this site right now.');
      const w = await wording.aiWording(facts);
      const changes = buildChanges(plan, w.wording, facts);
      const draft = await wp('draft', { method: 'POST', body: { changes } });
      return { plan, ai: w.ai, aiNote: w.reason || '', preview: draft.preview_url, previewPages: draft.preview_pages, notes: draft.notes, changes: draft.changes, rows: describeChanges(draft.changes), facts: { name: facts.name, city: facts.city } };
    }
    case 'revise': {
      const analysis = cleanAnalysis(body.analysis);
      const site = await wp('site');
      const facts = buildFacts(analysis, site);
      const next = await wording.reviseWording(body.changes || {}, body.instruction, facts);
      const draft = await wp('draft', { method: 'POST', body: { changes: next } });
      return { preview: draft.preview_url, previewPages: draft.preview_pages, notes: draft.notes, changes: draft.changes, rows: describeChanges(draft.changes) };
    }
    case 'publish': {
      const done = await wp('publish', { method: 'POST', body: {} });
      return { published: true, at: done.published_at, pages: done.pages };
    }
    case 'undo': {
      const done = await wp('undo', { method: 'POST', body: {} });
      return { undone: true, at: done.undone_at };
    }
    default:
      throw new ScanError('bad_url', 'Unknown action.');
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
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

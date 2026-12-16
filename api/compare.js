// GET /api/compare?url=mybusiness.in&c=rival1.in&d=found1.in&d=found2.in  ->  { comparison, reports, failed }
// c = competitors the user typed, d = websites found by search. Scans the client and up to 5
// competitors, then ranks them on a common basis.
import { normaliseInput, ScanError } from '../lib/safeFetch.js';
import { compareSites } from '../lib/compare.js';
import { scan, send, clientIp } from './scan.js';
import { requireUser } from '../lib/auth.js';

export const MAX_COMPETITORS = 5;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 3;
const hits = new Map(); // best effort, per server instance (durable limits come with the database)

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > MAX_PER_WINDOW;
}

const hostKey = (raw) => new URL(normaliseInput(raw)).hostname.replace(/^www\./, '');

export const MAX_FOUND = 12;

/**
 * Validates inputs and returns { client, competitors, found } as raw strings, or throws ScanError.
 * `competitors` were typed by the user; `found` came from search, in Google's order.
 */
export function parseInputs(rawClient, rawCompetitors, rawFound = []) {
  const client = String(rawClient || '').trim();
  const clientHost = hostKey(client); // throws a friendly ScanError if invalid
  const seen = new Set([clientHost]);
  const competitors = [];
  const found = [];
  const clean = (list) => list.map((s) => String(s || '').trim()).filter(Boolean);
  for (const raw of clean(rawCompetitors)) {
    let host;
    try { host = hostKey(raw); } catch (e) { throw new ScanError('bad_url', `Competitor “${raw.slice(0, 80)}”: ${e.message}`); }
    if (host === clientHost) throw new ScanError('bad_url', 'A competitor has the same address as your website.');
    if (seen.has(host)) continue;
    seen.add(host);
    competitors.push(raw);
  }
  for (const raw of clean(rawFound).slice(0, MAX_FOUND)) {
    let host;
    try { host = hostKey(raw); } catch { continue; }
    if (!seen.has(host)) { seen.add(host); found.push(raw); }
  }
  if (!competitors.length && !found.length) throw new ScanError('bad_url', 'Add at least one competitor website.');
  if (competitors.length > MAX_COMPETITORS) throw new ScanError('bad_url', `Compare up to ${MAX_COMPETITORS} competitors at a time.`);
  return { client, competitors, found };
}

const reason = (e) => (e instanceof ScanError ? e.message : 'Could not be checked.');

/**
 * Fills the free competitor slots from search results, in order. A site that refuses the check, or
 * hides its content behind JavaScript, is replaced by the next one; the latter are used only if
 * nothing readable is left.
 */
export async function fillSlots(found, slots, scanOne) {
  const readable = [];
  const hidden = [];
  const failed = [];
  let next = 0;
  while (readable.length < slots && next < found.length) {
    const batch = found.slice(next, next + slots - readable.length);
    next += batch.length;
    const results = await Promise.allSettled(batch.map(scanOne));
    results.forEach((r, i) => {
      if (r.status === 'rejected') failed.push({ input: batch[i], error: reason(r.reason) });
      else (r.value.meta?.jsRendered ? hidden : readable).push({ input: batch[i], report: r.value });
    });
  }
  const fallback = hidden.splice(0, slots - readable.length);
  return {
    reports: [...readable, ...fallback].map((x) => x.report),
    failed,
    skipped: hidden.map((x) => ({ input: x.input, error: 'Built with JavaScript, so it could not be read fully.' })),
  };
}

export async function compare(rawClient, rawCompetitors, rawFound = [], scanOne = scan) {
  const { client, competitors, found } = parseInputs(rawClient, rawCompetitors, rawFound);
  const [first, ...typed] = await Promise.allSettled([client, ...competitors].map((u) => scanOne(u)));
  if (first.status === 'rejected') {
    const e = first.reason;
    throw e instanceof ScanError ? new ScanError(e.code, `Your website could not be checked: ${e.message}`) : e;
  }
  const ok = [];
  const failed = [];
  typed.forEach((r, i) => {
    if (r.status === 'fulfilled') ok.push(r.value);
    else failed.push({ input: competitors[i], error: reason(r.reason) });
  });
  const extra = await fillSlots(found, MAX_COMPETITORS - competitors.length, scanOne);
  ok.push(...extra.reports);
  failed.push(...extra.failed, ...extra.skipped);
  if (!ok.length) throw new ScanError('fetch_failed', 'None of the competitor websites could be checked. Check the addresses and try again.');
  return { comparison: compareSites(first.value, ok), reports: [first.value, ...ok], failed, comparedAt: new Date().toISOString() };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Use GET.' });
  const params = new URL(req.url, 'http://localhost').searchParams;
  if (!(await requireUser(req, res, send))) return;
  if (rateLimited(clientIp(req))) return send(res, 429, { error: 'Too many comparisons in a minute. Please wait a moment and try again.' });
  try {
    return send(res, 200, await compare(params.get('url'), params.getAll('c'), params.getAll('d')));
  } catch (e) {
    if (e instanceof ScanError) return send(res, e.code === 'bad_url' || e.code === 'blocked' ? 400 : 422, { error: e.message, code: e.code });
    console.error('compare failed', e);
    return send(res, 500, { error: 'Something went wrong while comparing. Please try again.' });
  }
}

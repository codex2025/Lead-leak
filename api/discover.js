// GET /api/discover?url=mybusiness.in&q=gold+jewellery+shop&city=Coimbatore
// -> { query, yourPosition, resultsChecked, candidates }
import { ScanError, normaliseInput } from '../lib/safeFetch.js';
import { cleanKeyword, pickCompetitors, serperSearch } from '../lib/search.js';
import { send, clientIp } from './scan.js';
import { requireUser } from '../lib/auth.js';

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 5; // each search costs money
const CACHE_MS = 60 * 60_000;
const hits = new Map(); // best effort, per server instance
const cache = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > MAX_PER_WINDOW;
}

export function createHandler(search = (q) => serperSearch(q, { apiKey: process.env.SERPER_API_KEY })) {
  return async function handler(req, res) {
    if (req.method !== 'GET') return send(res, 405, { error: 'Use GET.' });
    const params = new URL(req.url, 'http://localhost').searchParams;
    if (!(await requireUser(req, res, send))) return;
    if (rateLimited(clientIp(req))) return send(res, 429, { error: 'Too many searches in a minute. Please wait a moment and try again.' });
    try {
      const url = normaliseInput(params.get('url'));
      const query = cleanKeyword(params.get('q'), params.get('city'));
      const key = query.toLowerCase();
      let results = cache.get(key);
      if (!results || Date.now() - results.at > CACHE_MS) {
        results = { at: Date.now(), list: await search(query) };
        if (cache.size > 500) cache.clear();
        cache.set(key, results);
      }
      return send(res, 200, { query, ...pickCompetitors(results.list, url) });
    } catch (e) {
      if (e instanceof ScanError) {
        const status = e.code === 'bad_url' || e.code === 'blocked' ? 400 : e.code === 'search_not_configured' ? 503 : 422;
        return send(res, status, { error: e.message, code: e.code });
      }
      console.error('discover failed', e);
      return send(res, 500, { error: 'Something went wrong while searching. Please try again.' });
    }
  };
}

export default createHandler();

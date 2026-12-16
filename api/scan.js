// GET /api/scan?url=example.com  ->  LeadLeak report (JSON)
import { safeFetch, normaliseInput, ScanError } from '../lib/safeFetch.js';
import { analyzeSite, discover } from '../lib/analyze.js';
import { requireUser } from '../lib/auth.js';

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 8;
const hits = new Map(); // best effort: per server instance

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > MAX_PER_WINDOW;
}

/** Vercel sets x-real-ip itself; a client-supplied X-Forwarded-For value is not trusted. */
export function clientIp(req) {
  return String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown').trim();
}

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

async function fetchPage(target) {
  try {
    return { page: await safeFetch(target), tlsError: null };
  } catch (e) {
    if (e instanceof ScanError && e.code === 'tls') {
      // The broken certificate is itself the most important finding; read the page anyway.
      return { page: await safeFetch(target, { insecure: true }), tlsError: e.detail || 'certificate error' };
    }
    throw e;
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  });
  await Promise.all(workers);
  return out;
}

export async function scan(rawUrl) {
  const typedScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(String(rawUrl).trim());
  let target = normaliseInput(rawUrl);
  let fetched;
  try {
    fetched = await fetchPage(target);
  } catch (e) {
    // "example.com" typed without a scheme and https refused: try plain http before giving up.
    if (!typedScheme && e instanceof ScanError && ['unreachable', 'fetch_failed', 'timeout'].includes(e.code)) {
      target = target.replace(/^https:/, 'http:');
      fetched = await fetchPage(target);
    } else throw e;
  }
  const { page, tlsError } = fetched;
  const type = String(page.headers['content-type'] || '');
  if (page.status >= 400) throw new ScanError('http_error', `The website answered with an error (HTTP ${page.status}).`);
  if (type && !/html/i.test(type)) throw new ScanError('not_html', 'That address is not a web page (it returned ' + type.split(';')[0] + ').');

  const finalUrl = new URL(page.url);
  const { contactUrl, internalLinks } = discover(page.body, page.url);

  const httpUpgradeP = finalUrl.protocol === 'https:'
    ? safeFetch(`http://${finalUrl.host}/`, { timeoutMs: 6000, maxBytes: 64_000 })
        .then((r) => ({ checked: true, redirectsToHttps: new URL(r.url).protocol === 'https:', finalUrl: r.url }))
        .catch((e) => ({ checked: e instanceof ScanError && e.code !== 'blocked', redirectsToHttps: false, finalUrl: e.message }))
    : Promise.resolve({ checked: false });

  const contactP = contactUrl
    ? safeFetch(contactUrl, { timeoutMs: 7000, insecure: !!tlsError })
        .catch((e) => ({ url: contactUrl, status: 0, error: e.code || 'error', body: '' }))
    : Promise.resolve(null);

  const linksP = mapLimit(internalLinks, 4, (u) =>
    safeFetch(u, { timeoutMs: 5000, maxBytes: 32_000, insecure: !!tlsError })
      .then((r) => ({ url: u, status: r.status }))
      .catch((e) => ({ url: u, status: 0, error: e.code === 'timeout' ? 'timed out' : e.code || 'error' })));

  const [httpUpgrade, contactPage, links] = await Promise.all([httpUpgradeP, contactP, linksP]);
  return analyzeSite({ inputUrl: String(rawUrl).trim(), page, tlsError, httpUpgrade, contactPage, links });
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Use GET.' });
  const params = new URL(req.url, 'http://localhost').searchParams;
  const raw = params.get('url');
  const ip = clientIp(req);
  if (!(await requireUser(req, res, send))) return;
  if (rateLimited(ip)) return send(res, 429, { error: 'Too many scans in a minute. Please wait a moment and try again.' });
  try {
    const report = await scan(raw);
    return send(res, 200, report);
  } catch (e) {
    if (e instanceof ScanError) {
      const status = e.code === 'bad_url' || e.code === 'blocked' ? 400 : 422;
      return send(res, status, { error: e.message, code: e.code });
    }
    console.error('scan failed', e);
    return send(res, 500, { error: 'Something went wrong while scanning. Please try again.' });
  }
}

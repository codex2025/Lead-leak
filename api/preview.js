// POST /api/preview  (form fields: site, payload)  ->  a copy of the owner's page with the fixes on it.
// The page is someone else's HTML served from our address, so it is sandboxed by its own policy: an
// opaque origin, no scripts and no form sending. Only our own screen may ask for it.
import { safeFetch, normaliseInput, ScanError } from '../lib/safeFetch.js';
import { pageInfo, cleanDetails, cleanChanges, renderBlocks, applyPreview } from '../lib/paste.js';
import { clientIp } from './scan.js';

const MAX_BODY = 60_000;
const hits = new Map(); // best effort, per server instance

const POLICY = "sandbox allow-popups; default-src 'none'; style-src https: http: 'unsafe-inline'; img-src https: http: data:; font-src https: http: data:; media-src https:; base-uri https: http:; form-action 'none'; frame-ancestors 'none'";

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 20;
}

function plainPage(res, status, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(message);
}

async function readForm(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = typeof req.body === 'string' ? req.body : '';
  if (!raw) {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) throw new ScanError('bad_url', 'That request is too large.');
      chunks.push(c);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

const sameOrigin = (req) => {
  try { return new URL(req.headers.origin).host === (req.headers['x-forwarded-host'] || req.headers.host); } catch { return false; }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return plainPage(res, 405, 'Use POST.');
  if (!sameOrigin(req)) return plainPage(res, 403, 'Open the preview from LeadLeak.');
  if (limited(clientIp(req))) return plainPage(res, 429, 'Too many previews in a minute. Please wait a moment.');
  try {
    const form = await readForm(req);
    let payload;
    try { payload = JSON.parse(form.payload || '{}'); } catch { throw new ScanError('bad_url', 'The request was not valid.'); }
    const page = await safeFetch(normaliseInput(form.site), { timeoutMs: 12_000 });
    if (page.status >= 400) throw new ScanError('http_error', `The website answered with an error (HTTP ${page.status}).`);
    const info = pageInfo(page.body, page.url);
    const blocks = renderBlocks(cleanChanges(payload.changes), cleanDetails(payload.details, info), info, { preview: true });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy', POLICY);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.end(applyPreview(page.body, page.url, blocks));
  } catch (e) {
    if (e instanceof ScanError) return plainPage(res, 422, e.message);
    console.error('preview failed', e.message);
    plainPage(res, 500, 'The preview could not be made. Please try again.');
  }
}

// Talks to the LeadLeak Connector plugin on the owner's WordPress site.
// Only https sites are contacted (the connection key travels in a header), and every request goes
// through safeFetch, so an address that points inside a network is refused.
import { safeFetch, normaliseInput, ScanError } from './safeFetch.js';

export function siteOrigin(raw) {
  const u = new URL(normaliseInput(raw));
  if (u.protocol !== 'https:') throw new ScanError('bad_url', 'The connection key is only sent to https websites. Use the address that starts with https://.');
  return u.origin;
}

export const cleanKey = (raw) => {
  const key = String(raw || '').trim();
  if (!/^llk_[A-Za-z0-9]{16,64}$/.test(key)) throw new ScanError('bad_key', 'That does not look like a LeadLeak connection key. Copy it from Settings → LeadLeak in WordPress.');
  return key;
};

/** One call to the connector. `send` can be replaced in tests. */
export async function wpCall(origin, key, route, { method = 'GET', body = null } = {}, send = safeFetch) {
  const url = `${origin}/?rest_route=${encodeURIComponent('/leadleak/v1/' + route)}`;
  const json = body ? JSON.stringify(body) : null;
  let res;
  try {
    res = await send(url, {
      method,
      timeoutMs: 25_000,
      maxBytes: 600_000,
      headers: {
        'X-LeadLeak-Key': key,
        Accept: 'application/json',
        ...(json ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(json)) } : {}),
      },
      body: json,
    });
  } catch (e) {
    if (e instanceof ScanError && e.code !== 'bad_url' && e.code !== 'blocked') throw new ScanError('connector_unreachable', `Could not reach that website: ${e.message}`);
    throw e;
  }
  let data = null;
  try { data = JSON.parse(res.body); } catch { /* handled below */ }
  if (res.status >= 200 && res.status < 300 && data) return data;
  if (res.status === 403 || data?.code === 'llc_forbidden') throw new ScanError('bad_key', 'The website did not accept that connection key. Copy it again from Settings → LeadLeak in WordPress.');
  if (res.status === 429) throw new ScanError('locked', data?.message || 'Too many wrong keys. Try again in a few minutes.');
  if (res.status === 404 || data?.code === 'rest_no_route' || (res.status === 200 && !data)) throw new ScanError('no_connector', 'The LeadLeak Connector plugin is not installed or not active on that website.');
  if (data?.message) throw new ScanError('connector_error', data.message);
  throw new ScanError('connector_error', `The website answered with an error (HTTP ${res.status}).`);
}

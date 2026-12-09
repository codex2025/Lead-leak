// Fetches a public web page from the server without letting the scanner be pointed at
// private networks (SSRF). The address check runs inside the socket's DNS lookup, so a
// hostname cannot resolve to a public IP when checked and a private IP when connected.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

export class ScanError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

const UA = 'Mozilla/5.0 (compatible; LeadLeakScanner/1.0; +https://leadleak-liart.vercel.app)';
const TLS_CODES = new Set([
  'CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'CERT_NOT_YET_VALID', 'ERR_SSL_WRONG_VERSION_NUMBER', 'EPROTO',
]);

/** True for loopback, private, link-local, carrier-NAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === '::' || v === '::1') return true;
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff') || v.startsWith('64:ff9b');
  }
  return true; // not an IP at all: refuse
}

const BLOCKED_MSG = 'That address points to a private or internal network, so it is not scanned.';

function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err);
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
      return callback(new ScanError('blocked', BLOCKED_MSG));
    }
    if (options && options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

/** Normalises what a person typed into an absolute URL, or throws a friendly ScanError. */
export function normaliseInput(raw) {
  let s = String(raw || '').trim();
  if (!s) throw new ScanError('bad_url', 'Enter a website address, for example yourbusiness.com.');
  if (s.length > 2048) throw new ScanError('bad_url', 'That address is too long.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { throw new ScanError('bad_url', 'That does not look like a website address.'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new ScanError('bad_url', 'Only http and https websites can be scanned.');
  if (u.username || u.password) throw new ScanError('bad_url', 'Addresses with a username or password are not scanned.');
  if (!u.hostname.includes('.') && !net.isIP(u.hostname.replace(/^\[|\]$/g, ''))) {
    throw new ScanError('bad_url', 'Enter a full domain, for example yourbusiness.com.');
  }
  u.hash = '';
  return u.toString();
}

function requestOnce(target, { maxBytes, timeoutMs, insecure }) {
  return new Promise((resolve, reject) => {
    const url = new URL(target);
    if (!['http:', 'https:'].includes(url.protocol)) return reject(new ScanError('bad_url', 'Only http and https addresses can be scanned.'));
    if (url.port && url.port !== '80' && url.port !== '443') return reject(new ScanError('blocked', 'Only standard web ports (80 and 443) are scanned.'));
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && isPrivateAddress(host)) return reject(new ScanError('blocked', BLOCKED_MSG));

    const lib = url.protocol === 'https:' ? https : http;
    const started = performance.now();
    let settled = false;
    const done = (fn, value) => { if (!settled) { settled = true; clearTimeout(timer); fn(value); } };

    const req = lib.request(url, {
      method: 'GET',
      lookup: safeLookup,
      rejectUnauthorized: !insecure,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'en-IN,en;q=0.8',
      },
    }, (res) => {
      const ttfbMs = performance.now() - started;
      const enc = String(res.headers['content-encoding'] || '').toLowerCase();
      let stream = res;
      if (enc.includes('br')) stream = res.pipe(zlib.createBrotliDecompress());
      else if (enc.includes('gzip')) stream = res.pipe(zlib.createGunzip());
      else if (enc.includes('deflate')) stream = res.pipe(zlib.createInflate());

      const chunks = [];
      let bytes = 0;
      let truncated = false;
      const finish = () => done(resolve, {
        url: url.toString(),
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
        bytes,
        truncated,
        ttfbMs: Math.round(ttfbMs),
        totalMs: Math.round(performance.now() - started),
      });
      stream.on('data', (c) => {
        bytes += c.length;
        if (bytes > maxBytes) { truncated = true; finish(); req.destroy(); return; }
        chunks.push(c);
      });
      stream.on('end', finish);
      stream.on('error', (e) => (bytes > 0 ? finish() : done(reject, e)));
    });

    const timer = setTimeout(() => {
      req.destroy();
      done(reject, new ScanError('timeout', 'The website took too long to respond.'));
    }, timeoutMs);

    req.on('error', (e) => {
      if (e instanceof ScanError) return done(reject, e);
      if (TLS_CODES.has(e.code) || /certificate|ssl|tls/i.test(e.message)) {
        return done(reject, new ScanError('tls', 'The website has a security certificate problem.', e.code || e.message));
      }
      if (e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN') {
        return done(reject, new ScanError('not_found', 'We could not find that website. Check the address.'));
      }
      if (e.code === 'ECONNREFUSED' || e.code === 'ECONNRESET' || e.code === 'EHOSTUNREACH') {
        return done(reject, new ScanError('unreachable', 'The website refused the connection.', e.code));
      }
      return done(reject, new ScanError('fetch_failed', 'The website could not be reached.', e.code || e.message));
    });
    req.end();
  });
}

/**
 * GET with manual redirects (each hop re-checked), size and time limits.
 * Returns the final response plus the list of URLs visited.
 */
export async function safeFetch(target, { maxBytes = 1_500_000, timeoutMs = 9000, maxRedirects = 6, insecure = false } = {}) {
  const chain = [];
  let current = target;
  const deadline = Date.now() + timeoutMs;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new ScanError('timeout', 'The website took too long to respond.');
    chain.push(current);
    const res = await requestOnce(current, { maxBytes, timeoutMs: remaining, insecure });
    const loc = res.headers.location;
    if (res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, current).toString();
      continue;
    }
    return { ...res, chain };
  }
  throw new ScanError('redirect_loop', 'The website redirects too many times.');
}

// Fetches a public web page from the server without letting the scanner be pointed at
// private networks (SSRF). The address check runs inside the socket's DNS lookup, so a
// hostname cannot resolve to a public IP when checked and a private IP when connected.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';
import ipaddr from 'ipaddr.js';

export class ScanError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

const UA = 'Mozilla/5.0 (compatible; LeadLeakScanner/1.0; +https://getleadleak.vercel.app)';
const TLS_CODES = new Set([
  'CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'CERT_NOT_YET_VALID', 'ERR_SSL_WRONG_VERSION_NUMBER', 'EPROTO',
]);

/**
 * True only for ordinary public unicast addresses. ipaddr.process() turns IPv4-mapped IPv6 in any
 * spelling (::ffff:127.0.0.1 and ::ffff:7f00:1 alike) into IPv4 before classifying, and every
 * special range (loopback, private, link-local, CGNAT, metadata, multicast, 6to4, Teredo, NAT64,
 * IPv4-compatible ::/96) is something other than 'unicast'.
 */
export function isPublicAddress(ip) {
  const s = String(ip || '').replace(/^\[|\]$/g, '');
  if (!net.isIP(s) || !ipaddr.isValid(s)) return false;
  const addr = ipaddr.process(s);
  if (addr.range() !== 'unicast') return false;
  if (addr.kind() === 'ipv4') {
    const [a, b] = addr.octets;
    if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking range, not public
    return true;
  }
  // ipaddr.js calls the deprecated IPv4-compatible block (::a.b.c.d) unicast: refuse anything in ::/96.
  const parts = addr.parts;
  if (parts.slice(0, 6).every((p) => p === 0)) return false;
  return true;
}

/** True for loopback, private, link-local, carrier-NAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip) {
  return !isPublicAddress(ip);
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

function requestOnce(target, { maxBytes, timeoutMs, insecure, method = 'GET', headers = {}, body = null }) {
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
      method,
      lookup: safeLookup,
      rejectUnauthorized: !insecure,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'en-IN,en;q=0.8',
        ...headers,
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
    req.end(body);
  });
}

/**
 * GET with manual redirects (each hop re-checked), size and time limits.
 * Returns the final response plus the list of URLs visited.
 */
export async function safeFetch(target, { maxBytes = 1_500_000, timeoutMs = 9000, maxRedirects = 6, insecure = false, method = 'GET', headers = {}, body = null } = {}) {
  const chain = [];
  let current = target;
  const deadline = Date.now() + timeoutMs;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new ScanError('timeout', 'The website took too long to respond.');
    chain.push(current);
    const res = await requestOnce(current, { maxBytes, timeoutMs: remaining, insecure, method, headers, body });
    const loc = res.headers.location;
    // A request that sends data is never re-sent to another address: the caller sees the redirect.
    if (method === 'GET' && res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, current).toString();
      continue;
    }
    return { ...res, chain };
  }
  throw new ScanError('redirect_loop', 'The website redirects too many times.');
}

// A small gate in front of Ollama, so the model on this laptop can be reached through a Cloudflare
// tunnel without being open to everyone. Ollama itself has no password.
// It lets through only chat requests (and the model list) that carry the shared key, and only to
// the Ollama address on this computer. Used by scripts/share-model.mjs.
import http from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';

const ALLOWED = new Set(['POST /v1/chat/completions', 'GET /v1/models']);
const MAX_BODY = 200_000;

const digest = (s) => createHash('sha256').update(String(s)).digest();
/** Compares without leaking, through timing, how much of the key was right. */
export const sameKey = (given, key) => Boolean(key) && timingSafeEqual(digest(given), digest(key));

export function bearer(header) {
  const m = /^Bearer\s+(\S+)$/i.exec(String(header || ''));
  return m ? m[1] : '';
}

const say = (res, status, error) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error }));
};

/**
 * @param {{ key: string, target?: string, fetchImpl?: typeof fetch, perMinute?: number }} opts
 */
export function createGate({ key, target = 'http://127.0.0.1:11434', fetchImpl = fetch, perMinute = 30 }) {
  if (!key || key.length < 32) throw new Error('The gate needs a key of at least 32 characters.');
  const times = [];
  return http.createServer(async (req, res) => {
    const route = `${req.method} ${(req.url || '').split('?')[0]}`;
    if (!ALLOWED.has(route)) return say(res, 404, 'Not found');
    if (!sameKey(bearer(req.headers.authorization), key)) return say(res, 401, 'Wrong or missing key');
    const now = Date.now();
    while (times.length && now - times[0] > 60_000) times.shift();
    if (times.length >= perMinute) return say(res, 429, 'Too many requests');
    times.push(now);

    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) return say(res, 413, 'Request too large');
      chunks.push(c);
    }
    try {
      const answer = await fetchImpl(target + route.split(' ')[1], {
        method: req.method,
        headers: { 'Content-Type': 'application/json' },
        body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        signal: AbortSignal.timeout(170_000),
      });
      res.writeHead(answer.status, { 'Content-Type': answer.headers.get('content-type') || 'application/json' });
      res.end(Buffer.from(await answer.arrayBuffer()));
    } catch {
      say(res, 502, 'The model on this computer is not answering. Is Ollama running?');
    }
  });
}

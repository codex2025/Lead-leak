// Checks that a request comes from someone signed in with Firebase (Google sign-in).
// The browser sends its Firebase ID token as "Authorization: Bearer <token>". We verify it the way
// Firebase documents for servers without its SDK: an RS256 JSON Web Token signed by one of Google's
// published keys, issued for our project, not expired. No package is needed; node:crypto does it.
import { createPublicKey, verify } from 'node:crypto';

const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const SKEW = 60; // seconds of clock difference we accept

export class AuthError extends Error {}

/** The Firebase project whose sign-ins we accept. Empty means sign-in is not switched on. */
export const authProject = () => String(process.env.FIREBASE_PROJECT_ID || '').trim();

let cached = { until: 0, keys: null };

/** Google's current signing keys, kept for as long as Google's Cache-Control allows. */
export async function googleKeys() {
  if (cached.keys && Date.now() < cached.until) return cached.keys;
  const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new AuthError('Could not reach Google to check the sign-in.');
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] || 3600);
  cached = { until: Date.now() + maxAge * 1000, keys: await res.json() };
  return cached.keys;
}

const part = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

/** Returns the token's claims if it is a valid sign-in for projectId, otherwise throws AuthError. */
export async function verifyIdToken(token, { projectId, getKeys = googleKeys, now = Math.floor(Date.now() / 1000) }) {
  const pieces = String(token || '').split('.');
  if (pieces.length !== 3) throw new AuthError('Not a sign-in token.');
  let header, claims;
  try { header = part(pieces[0]); claims = part(pieces[1]); } catch { throw new AuthError('Not a sign-in token.'); }
  if (header.alg !== 'RS256' || !header.kid) throw new AuthError('Unexpected sign-in token.');

  const keys = await getKeys();
  const pem = keys[header.kid];
  if (!pem) throw new AuthError('The sign-in key is unknown or out of date. Sign in again.');
  const ok = verify('RSA-SHA256', Buffer.from(`${pieces[0]}.${pieces[1]}`), createPublicKey(pem), Buffer.from(pieces[2], 'base64url'));
  if (!ok) throw new AuthError('The sign-in could not be confirmed.');

  if (claims.aud !== projectId) throw new AuthError('This sign-in is for a different app.');
  if (claims.iss !== `https://securetoken.google.com/${projectId}`) throw new AuthError('This sign-in is for a different app.');
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) throw new AuthError('The sign-in has no user.');
  if (!(claims.exp > now - SKEW)) throw new AuthError('Your sign-in has expired. Sign in again.');
  if (!(claims.iat <= now + SKEW)) throw new AuthError('The sign-in is dated in the future.');
  if (claims.auth_time && !(claims.auth_time <= now + SKEW)) throw new AuthError('The sign-in is dated in the future.');
  return claims;
}

/**
 * Lets the request through if the caller is signed in. Otherwise answers 401 and returns null.
 * When FIREBASE_PROJECT_ID is not set (local work without sign-in), everyone is let through.
 */
export async function requireUser(req, res, send) {
  const projectId = authProject();
  if (!projectId) return { uid: null };
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) { send(res, 401, { error: 'Please sign in to run a check.', code: 'signin' }); return null; }
  try {
    const c = await verifyIdToken(token, { projectId });
    return { uid: c.sub, email: c.email || null };
  } catch (e) {
    send(res, 401, { error: e instanceof AuthError ? e.message : 'Please sign in again.', code: 'signin' });
    return null;
  }
}

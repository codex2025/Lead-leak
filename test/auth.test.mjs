import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyIdToken, requireUser, AuthError } from '../lib/auth.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = publicKey.export({ type: 'spki', format: 'pem' });
const getKeys = async () => ({ k1: pem });
const now = 1_800_000_000;
const project = 'leadleak-test';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(claims = {}, { kid = 'k1', alg = 'RS256', key = privateKey } = {}) {
  const head = b64({ alg, kid, typ: 'JWT' });
  const body = b64({ aud: project, iss: `https://securetoken.google.com/${project}`, sub: 'user-1', iat: now - 10, exp: now + 3600, auth_time: now - 10, email: 'a@b.test', ...claims });
  const sig = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url');
  return `${head}.${body}.${sig}`;
}
const check = (t) => verifyIdToken(t, { projectId: project, getKeys, now });

test('a valid sign-in is accepted', async () => {
  const c = await check(token());
  assert.equal(c.sub, 'user-1');
});

test('bad sign-ins are refused', async () => {
  const bad = [
    token({}, { key: other.privateKey }),          // signed by someone else
    token({}, { kid: 'unknown' }),                 // key Google never published
    token({}, { alg: 'HS256' }),                   // wrong algorithm
    token({ aud: 'another-project' }),
    token({ iss: 'https://securetoken.google.com/another-project' }),
    token({ sub: '' }),
    token({ exp: now - 3600 }),                    // expired
    token({ iat: now + 3600 }),                    // from the future
    'not-a-token',
    '',
  ];
  for (const t of bad) await assert.rejects(check(t), AuthError);
});

test('a changed token is refused', async () => {
  const [h, , s] = token().split('.');
  await assert.rejects(check(`${h}.${b64({ aud: project, iss: `https://securetoken.google.com/${project}`, sub: 'admin', iat: now, exp: now + 3600 })}.${s}`), AuthError);
});

test('the server asks for sign-in only when a Firebase project is set', async () => {
  const sent = [];
  const send = (_res, status, body) => sent.push({ status, body });
  const before = process.env.FIREBASE_PROJECT_ID;
  try {
    delete process.env.FIREBASE_PROJECT_ID;
    assert.deepEqual(await requireUser({ headers: {} }, {}, send), { uid: null });
    process.env.FIREBASE_PROJECT_ID = project;
    assert.equal(await requireUser({ headers: {} }, {}, send), null);
    assert.equal(sent[0].status, 401);
    assert.equal(sent[0].body.code, 'signin');
  } finally {
    if (before === undefined) delete process.env.FIREBASE_PROJECT_ID; else process.env.FIREBASE_PROJECT_ID = before;
  }
});

test('the public settings show Firebase only when the owner has set it up', async () => {
  const { publicConfig } = await import('../api/config.js');
  assert.deepEqual(publicConfig({}), { firebase: null });
  const c = publicConfig({ FIREBASE_API_KEY: 'k', FIREBASE_PROJECT_ID: 'p' }).firebase;
  assert.equal(c.projectId, 'p');
  assert.equal(c.authDomain, 'p.firebaseapp.com');
  assert.equal(JSON.stringify(publicConfig({ FIREBASE_PROJECT_ID: 'p', SECRET: 'x' })).includes('x'), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createGate, bearer, sameKey } from '../lib/gate.js';

const KEY = 'k'.repeat(40);

async function withGate(opts, fn) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const gate = createGate({ key: KEY, fetchImpl, ...opts });
  await new Promise((r) => gate.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${gate.address().port}`;
  try { await fn(base, calls); } finally { gate.close(); }
}

const ask = (base, path, { key = KEY, method = 'POST', body = '{"model":"qwen2.5:7b"}' } = {}) =>
  fetch(base + path, { method, headers: key ? { Authorization: `Bearer ${key}` } : {}, body: method === 'POST' ? body : undefined });

test('the key is read and compared safely', () => {
  assert.equal(bearer('Bearer abc'), 'abc');
  assert.equal(bearer('Basic abc'), '');
  assert.equal(sameKey(KEY, KEY), true);
  assert.equal(sameKey('wrong', KEY), false);
  assert.equal(sameKey('', ''), false);
  assert.throws(() => createGate({ key: 'short' }));
});

test('only chat requests with the right key reach Ollama', async () => {
  await withGate({}, async (base, calls) => {
    assert.equal((await ask(base, '/v1/chat/completions', { key: '' })).status, 401);
    assert.equal((await ask(base, '/v1/chat/completions', { key: 'x'.repeat(40) })).status, 401);
    assert.equal((await ask(base, '/api/pull')).status, 404);
    assert.equal((await ask(base, '/api/delete', { method: 'DELETE' })).status, 404);
    assert.equal(calls.length, 0);
    const ok = await ask(base, '/v1/chat/completions');
    assert.equal(ok.status, 200);
    assert.equal(calls[0].url, 'http://127.0.0.1:11434/v1/chat/completions');
  });
});

test('too many requests and oversized bodies are refused', async () => {
  await withGate({ perMinute: 2 }, async (base) => {
    assert.equal((await ask(base, '/v1/chat/completions')).status, 200);
    assert.equal((await ask(base, '/v1/chat/completions', { body: 'x'.repeat(300_000) })).status, 413);
    assert.equal((await ask(base, '/v1/chat/completions')).status, 429);
  });
});

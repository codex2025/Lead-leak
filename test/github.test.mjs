import test from 'node:test';
import assert from 'node:assert/strict';
import { applyToHtml, cleanRepo, cleanToken, cleanPath, cleanCommit, ghPublish, ghUndo } from '../lib/github.js';
import { run } from '../api/agent.js';

const PAGE = '<!doctype html><html><head><title>Old</title><meta name="description" content="old"></head><body><h1>Shop</h1></body></html>';
const TOKEN = 'github_pat_' + 'a'.repeat(40);

test('our blocks go into the page once, and publishing again replaces them', () => {
  const blocks = { title: 'New <title>', description: 'Say "hi"', head: '<meta property="og:title" content="x">', body: '<div class="llk-bar">Call</div>' };
  const once = applyToHtml(PAGE, blocks);
  assert.match(once, /<title>New &lt;title&gt;<\/title>/);
  assert.match(once, /<meta name="description" content="Say &quot;hi&quot;">/);
  assert.equal((once.match(/name="description"/g) || []).length, 1);
  assert.ok(once.indexOf('og:title') < once.indexOf('</head>'));
  assert.ok(once.indexOf('llk-bar') < once.indexOf('</body>'));
  const twice = applyToHtml(once, blocks);
  assert.equal(twice, once);
  assert.equal((twice.match(/LeadLeak start/g) || []).length, 2);
});

test('repository, token, file and commit are checked', () => {
  assert.equal(cleanRepo('https://github.com/acme/site.git'), 'acme/site');
  assert.equal(cleanRepo('acme/site'), 'acme/site');
  for (const bad of ['acme', '../x/y', 'acme/site/extra', 'https://evil.com/acme/site']) assert.throws(() => cleanRepo(bad));
  assert.equal(cleanToken(TOKEN), TOKEN);
  assert.throws(() => cleanToken('password123'));
  assert.equal(cleanPath('/public/index.html'), 'public/index.html');
  for (const bad of ['../index.html', 'a/../../b.html', 'script.js', 'a//b.html']) assert.throws(() => cleanPath(bad));
  assert.throws(() => cleanCommit('abc'));
});

function fakeGitHub(file) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, method: opts.method, body: opts.body && JSON.parse(opts.body), auth: opts.headers.Authorization });
    const u = new URL(url);
    assert.equal(u.origin, 'https://api.github.com');
    const json = (data) => ({ ok: true, status: 200, json: async () => data });
    if (opts.method === 'PUT') return json({ commit: { sha: 'c'.repeat(40), html_url: 'https://github.com/acme/site/commit/c' } });
    if (u.pathname === '/repos/acme/site') return json({ full_name: 'acme/site', default_branch: 'main', permissions: { push: true } });
    if (u.pathname.startsWith('/repos/acme/site/commits/')) return json({ parents: [{ sha: 'p'.repeat(40) }] });
    if (u.pathname === '/repos/acme/site/contents/index.html') return json({ type: 'file', sha: 'f1', content: Buffer.from(file).toString('base64') });
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { calls, fetchImpl };
}

test('publishing commits the page with the fixes straight to the default branch', async () => {
  const { calls, fetchImpl } = fakeGitHub(PAGE);
  const r = await ghPublish({ repo: 'acme/site', token: TOKEN, path: 'index.html' }, { body: '<div class="llk-bar">x</div>' }, { fetchImpl });
  assert.equal(r.branch, 'main');
  const put = calls.find((c) => c.method === 'PUT');
  assert.equal(put.body.branch, 'main');
  assert.equal(put.body.sha, 'f1');
  assert.match(Buffer.from(put.body.content, 'base64').toString(), /llk-bar/);
  assert.ok(calls.every((c) => c.auth === `Bearer ${TOKEN}`));
});

test('undo puts back the file from before our commit', async () => {
  const { calls, fetchImpl } = fakeGitHub(PAGE);
  await ghUndo({ repo: 'acme/site', token: TOKEN, path: 'index.html' }, 'c'.repeat(40), { fetchImpl });
  assert.ok(calls.some((c) => c.url.includes(`ref=${'p'.repeat(40)}`)));
  assert.equal(calls.at(-1).method, 'PUT');
});

test('the agent builds the committed code itself; raw HTML from the browser is never used', async () => {
  const { calls, fetchImpl } = fakeGitHub(PAGE);
  await run({
    action: 'gh_publish', site: 'https://shop.example', github: { repo: 'acme/site', token: TOKEN, path: 'index.html' },
    details: { name: 'Shop', phone: '9876543210' }, changes: { call: true, evil: '<script>alert(1)</script>' }, code: { body: '<script>alert(1)</script>' },
  }, undefined, { githubFetch: fetchImpl, readPage: async () => ({ body: PAGE, url: 'https://shop.example/' }) });
  const content = Buffer.from(calls.find((c) => c.method === 'PUT').body.content, 'base64').toString();
  assert.match(content, /tel:\+919876543210/);
  assert.doesNotMatch(content, /alert\(1\)/);
});

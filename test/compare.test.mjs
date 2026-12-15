import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareSites, rankScores, effortMinutes } from '../lib/compare.js';
import { isPrivateAddress, safeFetch, ScanError } from '../lib/safeFetch.js';

const W = { a: 3, b: 2, c: 1, d: 2 };
const report = (host, statuses, extra = {}) => ({
  url: `https://${host}/`, title: host, score: 0,
  checks: Object.entries(statuses).map(([id, status]) => ({
    id, status, weight: W[id] ?? 1, category: id === 'c' ? 'trust' : 'reach',
    title: `${id} on ${host}`, fix: `fix ${id}`, effort: '10 min', ...(extra[id] || {}),
  })),
});

test('SSRF: hex-form IPv4-mapped and translated IPv6 addresses are private', () => {
  for (const ip of ['::ffff:7f00:1', '::ffff:a9fe:a9fe', '::ffff:a00:1', '::7f00:1', '2002:7f00:1::', '2001::1',
    '64:ff9b::7f00:1', 'fe80::1', 'fc00::1', 'ff02::1', '::', '::1', '0.0.0.0', '127.0.0.1', '10.0.0.1', '172.16.0.1',
    '192.168.0.1', '169.254.169.254', '100.64.0.1', '198.18.0.1', '224.0.0.1', '255.255.255.255', 'not-an-ip']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '2001:4860:4860::8888']) assert.equal(isPrivateAddress(ip), false, ip);
});

test('SSRF: the fetcher refuses mapped addresses before opening a socket', async () => {
  for (const u of ['http://[::ffff:127.0.0.1]/', 'http://[::ffff:169.254.169.254]/', 'http://[::127.0.0.1]/', 'http://[2002:7f00:1::]/']) {
    const t = Date.now();
    await assert.rejects(safeFetch(u, { timeoutMs: 3000 }), (e) => e instanceof ScanError && e.code === 'blocked', u);
    assert.ok(Date.now() - t < 200, `${u} should fail fast`);
  }
});

test('only checks measured on every site count, and unknown checks are left out', () => {
  const client = report('me.in', { a: 'fail', b: 'pass', d: 'pass' }, { d: { unknown: true } });
  const rival = report('rival.in', { a: 'pass', b: 'pass', c: 'pass', d: 'fail' });
  const r = compareSites(client, [rival]);
  assert.equal(r.method.basisChecks, 2); // a and b; c missing on client, d unknown on client
  assert.equal(Math.round(r.scores[0]), 40); // 2 of 5 points
  assert.equal(r.scores[1], 100);
});

test('the gap splits exactly into per-check contributions', () => {
  const client = report('me.in', { a: 'fail', b: 'warn', c: 'pass', d: 'pass' });
  const rivals = [report('x.in', { a: 'pass', b: 'pass', c: 'fail', d: 'pass' }), report('y.in', { a: 'pass', b: 'fail', c: 'pass', d: 'warn' })];
  const r = compareSites(client, rivals);
  for (const g of r.gaps) {
    const sum = [...g.ahead, ...g.behind].reduce((a, c) => a + c.points, 0);
    assert.ok(Math.abs(sum - g.total) < 1e-9, `${g.name}: ${sum} vs ${g.total}`);
  }
});

test('sites within 3 points share a rank', () => {
  assert.deepEqual(rankScores([80, 78, 70, 69.5], 3).map((x) => x.rank), [1, 1, 3, 3]);
  assert.deepEqual(rankScores([90, 87.5, 85], 3).map((x) => x.rank), [1, 1, 3]); // a group never spans more than 3 points
});

test('applying the suggested path lifts the client clearly above the next site', () => {
  const client = report('me.in', { a: 'fail', b: 'fail', c: 'warn', d: 'pass' });
  const rival = report('x.in', { a: 'pass', b: 'warn', c: 'pass', d: 'pass' });
  const r = compareSites(client, [rival]);
  const path = r.paths.next;
  assert.ok(path.reachable);
  const fixed = report('me.in', Object.fromEntries(['a', 'b', 'c', 'd'].map((id) => [id, path.fixes.some((f) => f.id === id) ? 'pass' : client.checks.find((c) => c.id === id).status])));
  const after = compareSites(fixed, [rival]);
  assert.ok(after.scores[0] > after.scores[1] + 3, `${after.scores[0]} vs ${after.scores[1]}`);
});

test('effort text becomes minutes', () => {
  assert.equal(effortMinutes('5 min'), 5);
  assert.equal(effortMinutes('1 hr'), 60);
  assert.equal(effortMinutes('1–2 hrs'), 120);
  assert.equal(effortMinutes(''), 30);
});

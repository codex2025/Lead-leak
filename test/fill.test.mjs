import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillSlots, parseInputs } from '../api/compare.js';
import { displayName } from '../lib/compare.js';
import { ScanError } from '../lib/safeFetch.js';

const scanOne = async (u) => {
  if (u.startsWith('blocked')) throw new ScanError('http_error', 'HTTP 403');
  return { url: `https://${u}/`, meta: { jsRendered: u.startsWith('js') } };
};
const hosts = (reports) => reports.map((r) => new URL(r.url).hostname);

test('blocked and unreadable search results are replaced by the next ones', async () => {
  const r = await fillSlots(['a.in', 'blocked.in', 'js.in', 'b.in', 'c.in'], 3, scanOne);
  assert.deepEqual(hosts(r.reports), ['a.in', 'b.in', 'c.in']);
  assert.deepEqual(r.failed.map((f) => f.input), ['blocked.in']);
  assert.deepEqual(r.skipped.map((f) => f.input), ['js.in']);
});

test('an unreadable site is still used when nothing better is left', async () => {
  const r = await fillSlots(['a.in', 'js.in'], 3, scanOne);
  assert.deepEqual(hosts(r.reports), ['a.in', 'js.in']);
  assert.deepEqual(r.skipped, []);
});

test('search results never duplicate your site or your own picks, and bad ones are ignored', () => {
  const p = parseInputs('me.in', ['rival.in'], ['https://www.me.in/', 'www.rival.in', 'not a url', 'new.in']);
  assert.deepEqual(p.found, ['new.in']);
});

test('names use the brand, not the slogan in the title', () => {
  const name = (url, title) => displayName({ url, title });
  assert.equal(name('https://zaveribros.in/', 'Gold Store in Coimbatore, RS Puram - Zaveri Bros'), 'Zaveri Bros');
  assert.equal(name('https://zaveribros.in/', 'Buy Indian Jewellery at Zaveri Bros'), 'zaveribros.in');
  assert.equal(name('https://stores.tanishq.co.in/', 'Find Tanishq Jewellery Stores'), 'stores.tanishq.co.in');
  assert.equal(name('https://sumanjewellery.in/', 'Suman Jewellery | Gold shop'), 'Suman Jewellery');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBudget, planPages, buildFacts, buildPlan, templateWording, acceptWording, buildChanges, describeChanges, cleanAnalysis, reviseWording, inr } from '../lib/agent.js';
import { siteOrigin, cleanKey, wpCall } from '../lib/wp.js';
import { run } from '../api/agent.js';
import { diff } from '../public/js/since.js';

const site = {
  business: { name: 'Metro Digital Mart', city: 'Chennai', address: '12, Sample Street, T. Nagar', phone: '90000 00000', map: true, email: true },
  categories: { mobiles: 'Mobiles', laptops: 'Laptops', appliances: 'Home appliances' },
  products: [
    ...[6999, 9999, 12999, 24999].map((price) => ({ category: 'mobiles', price })),
    ...[29990, 44990, 49990, 64990].map((price) => ({ category: 'laptops', price })),
    ...[3490, 5990].map((price) => ({ category: 'appliances', price })),
  ],
};
const allBad = { title: 'pass', description: 'warn', share_preview: 'fail', local_schema: 'warn', click_to_call: 'fail', whatsapp: 'warn', map: 'warn', contact_form: 'fail', analytics: 'warn' };

test('parseBudget reads budgets in the ways people type them', () => {
  assert.deepEqual(parseBudget('laptop under 50,000'), { category: 'laptops', max: 50000 });
  assert.deepEqual(parseBudget('mobiles under 10000'), { category: 'mobiles', max: 10000 });
  assert.deepEqual(parseBudget('best phone below 15k'), { category: 'mobiles', max: 15000 });
  assert.deepEqual(parseBudget('tv under ₹1 lakh'), { category: 'appliances', max: 100000 });
  assert.deepEqual(parseBudget('laptops up to Rs. 70,000'), { category: 'laptops', max: 70000 });
  assert.equal(parseBudget('gold jewellery shop'), null);
  assert.equal(parseBudget('laptop under 5'), null);
});

test('inr uses Indian digit grouping', () => {
  assert.equal(inr(950), '₹950');
  assert.equal(inr(6999), '₹6,999');
  assert.equal(inr(50000), '₹50,000');
  assert.equal(inr(124999), '₹1,24,999');
  assert.equal(inr(1200000), '₹12,00,000');
});

test('planPages puts the page the keyword asks for first and skips pages with fewer than two products', () => {
  const pages = planPages('laptops under 50000', site, 'Chennai');
  assert.equal(pages[0].slug, 'laptops-under-50000');
  assert.equal(pages[0].title, 'Laptops under ₹50,000 in Chennai');
  assert.ok(pages.length <= 4);
  assert.ok(pages.every((p) => p.count >= 2));
  assert.equal(new Set(pages.map((p) => p.slug)).size, pages.length);
  assert.equal(planPages('', { categories: {}, products: [] }).length, 0);
});

test('the plan makes what the connector can and asks the owner for what only the owner has', () => {
  const analysis = cleanAnalysis({ checks: allBad, missing: ['prices', 'faq', 'reviews', 'booking', 'whatsapp', 'nonsense'], keyword: 'laptops under 50000', city: 'Chennai' });
  const plan = buildPlan(analysis, site);
  const auto = plan.filter((p) => p.auto).map((p) => p.id);
  const owner = plan.filter((p) => !p.auto).map((p) => p.id);
  for (const id of ['title', 'description', 'share', 'schema', 'call', 'whatsapp', 'map', 'enquiry_form', 'show_prices', 'faq', 'pages']) assert.ok(auto.includes(id), id);
  assert.deepEqual(owner.sort(), ['analytics', 'booking', 'reviews']);
});

test('without a phone number, call and WhatsApp wait for the owner instead of being invented', () => {
  const noPhone = { ...site, business: { ...site.business, phone: '' } };
  const plan = buildPlan(cleanAnalysis({ checks: allBad, missing: [] }), noPhone);
  assert.equal(plan.find((p) => p.id === 'call').auto, false);
  assert.equal(plan.find((p) => p.id === 'whatsapp').auto, false);
});

test('prices are only offered when the catalogue has prices', () => {
  const noPrices = { ...site, products: site.products.map((p) => ({ ...p, price: null })) };
  const plan = buildPlan(cleanAnalysis({ checks: {}, missing: ['prices'] }), noPrices);
  assert.equal(plan.find((p) => p.id === 'show_prices').auto, false);
  assert.equal(plan.some((p) => p.id === 'pages'), false);
});

test('cleanAnalysis drops unknown ids and statuses from the browser', () => {
  const a = cleanAnalysis({ checks: { title: 'pass', evil: 'fail', map: 'maybe' }, missing: ['faq', '<script>'], keyword: 'x'.repeat(500) });
  assert.deepEqual(a.checks, { title: 'pass' });
  assert.deepEqual(a.missing, ['faq']);
  assert.equal(a.keyword.length, 120);
});

test('template wording fits the limits, uses the budget in the title and invents no number', () => {
  const facts = buildFacts(cleanAnalysis({ checks: allBad, missing: [], keyword: 'laptops under 50000', city: 'Chennai' }), site);
  const w = templateWording(facts);
  assert.equal(w.title, 'Laptops under ₹50,000 in Chennai | Metro Digital Mart');
  assert.ok(w.title.length <= 62 && w.description.length >= 50 && w.description.length <= 158);
  const { fellBack } = acceptWording(w, facts, w);
  assert.deepEqual(fellBack, [], 'the templates must pass their own checks');
});

test('model wording with an invented number, a wrong size or HTML is replaced by the template', () => {
  const facts = buildFacts(cleanAnalysis({ checks: allBad, missing: [], keyword: 'laptops under 50000', city: 'Chennai' }), site);
  const fallback = templateWording(facts);
  const good = { ...fallback, title: 'Laptops under ₹50,000 in Chennai | Metro Digital Mart' };
  const raw = {
    ...good,
    description: 'Metro Digital Mart has been serving Chennai since 1998 with 25% off on every laptop this week.',
    whatsapp_text: '<b>Hi</b>',
    share: { title: 'Metro', description: good.share.description },
    faq: [{ q: 'Do you give a 5 year warranty on laptops?', a: 'Yes, every laptop has a 5 year warranty from us.' }],
  };
  const { wording, fellBack } = acceptWording(raw, facts, fallback);
  assert.equal(wording.title, good.title);
  assert.equal(wording.description, fallback.description, 'invented numbers are rejected');
  assert.equal(wording.whatsapp_text, fallback.whatsapp_text, 'too short once the tags are removed');
  assert.equal(wording.share.title, fallback.share.title, 'too short');
  assert.deepEqual(wording.faq, fallback.faq, 'one item is not enough and the number is invented');
  assert.ok(fellBack.includes('description') && fellBack.includes('faq'));
});

test('changes contain only what the plan marked as automatic', () => {
  const analysis = cleanAnalysis({ checks: { map: 'warn', click_to_call: 'fail', contact_form: 'fail' }, missing: ['reviews'] });
  const facts = buildFacts(analysis, site);
  const plan = buildPlan(analysis, site, facts);
  const changes = buildChanges(plan, templateWording(facts), facts);
  assert.deepEqual(Object.keys(changes).sort(), ['call', 'enquiry_form', 'map']);
  assert.deepEqual(describeChanges(changes).map((r) => r[0]), ['Call button', 'Map and directions', 'Enquiry form']);
});

test('reviseWording sends the request to the model and keeps only valid text', async () => {
  const facts = buildFacts(cleanAnalysis({ checks: allBad, missing: [], keyword: 'laptops under 50000', city: 'Chennai' }), site);
  const current = { title: 'Laptops under ₹50,000 in Chennai | Metro Digital Mart', description: templateWording(facts).description, whatsapp: true };
  let asked;
  const ask = async (system, user) => { asked = JSON.parse(user); return { ...current, title: 'Laptops under ₹50,000 | Metro Digital Mart', description: 'We sell 9999 laptops' }; };
  const next = await reviseWording(current, 'make the title shorter', facts, { ask });
  assert.equal(asked.owner_request, 'make the title shorter');
  assert.equal(next.title, 'Laptops under ₹50,000 | Metro Digital Mart');
  assert.equal(next.description, current.description, 'the invented number was refused, the old text stays');
  assert.equal(next.whatsapp, true);
  await assert.rejects(() => reviseWording(current, ' ', facts, { ask }), /Write what/);
});

test('siteOrigin and cleanKey refuse unsafe input', () => {
  assert.equal(siteOrigin('wp.example.com/some/path'), 'https://wp.example.com');
  assert.throws(() => siteOrigin('http://wp.example.com'), /https/);
  assert.throws(() => siteOrigin('https://user:pw@wp.example.com'), /username/);
  assert.equal(cleanKey(' llk_abcdefghijklmnopqrstuvwxyz012345 '), 'llk_abcdefghijklmnopqrstuvwxyz012345');
  assert.throws(() => cleanKey('hunter2'), /connection key/);
});

test('wpCall turns connector answers into plain messages', async () => {
  const reply = (status, body) => async () => ({ status, body: JSON.stringify(body) });
  const key = 'llk_abcdefghijklmnopqrstuvwxyz012345';
  assert.deepEqual(await wpCall('https://x.test', key, 'ping', {}, reply(200, { ok: true })), { ok: true });
  await assert.rejects(() => wpCall('https://x.test', key, 'ping', {}, reply(403, { code: 'llc_forbidden' })), /did not accept that connection key/);
  await assert.rejects(() => wpCall('https://x.test', key, 'ping', {}, reply(404, { code: 'rest_no_route' })), /not installed/);
  await assert.rejects(() => wpCall('https://x.test', key, 'ping', {}, async () => ({ status: 200, body: '<html>a normal page</html>' })), /not installed/);
  await assert.rejects(() => wpCall('https://x.test', key, 'ping', {}, reply(429, { message: 'Too many wrong keys.' })), /Too many/);
  await assert.rejects(() => wpCall('https://x.test', key, 'publish', {}, reply(409, { message: 'There is no preview waiting.' })), /no preview/);
  let seen;
  await wpCall('https://x.test', key, 'draft', { method: 'POST', body: { changes: { map: true } } }, async (url, o) => { seen = { url, o }; return { status: 200, body: '{}' }; }).catch(() => {});
  assert.match(seen.url, /^https:\/\/x\.test\/\?rest_route=%2Fleadleak%2Fv1%2Fdraft$/);
  assert.equal(seen.o.method, 'POST');
  assert.equal(seen.o.headers['X-LeadLeak-Key'], key);
  assert.equal(seen.o.body, '{"changes":{"map":true}}');
});

test('the agent endpoint prepares a preview and publishes only when asked', async () => {
  const calls = [];
  const fake = async (origin, key, route, opts = {}) => {
    calls.push(route);
    if (route === 'ping') return { name: 'Metro Digital Mart', wordpress: '6.9', seo_plugin: '', indexable: true, has_draft: false, has_live: false };
    if (route === 'site') return site;
    if (route === 'draft') return { preview_url: 'https://wp.example.com/?ll_preview=abc', preview_pages: [], notes: [], changes: opts.body.changes };
    if (route === 'publish') return { published_at: '2026-01-01T00:00:00Z', pages: [] };
    throw new Error(route);
  };
  const body = { site: 'wp.example.com', key: 'llk_abcdefghijklmnopqrstuvwxyz012345' };
  const wording = { aiWording: async (f) => ({ wording: templateWording(f), ai: false, reason: 'templates' }) };
  const connected = await run({ ...body, action: 'connect' }, fake, wording);
  assert.equal(connected.products, 10);
  const prepared = await run({ ...body, action: 'prepare', analysis: { checks: allBad, missing: ['prices'], keyword: 'laptops under 50000', city: 'Chennai' } }, fake, wording);
  assert.ok(prepared.preview.startsWith('https://wp.example.com/'));
  assert.ok(prepared.rows.length > 5);
  assert.ok(!calls.includes('publish'), 'preparing must never publish');
  await run({ ...body, action: 'publish' }, fake, wording);
  assert.ok(calls.includes('publish'));
  await assert.rejects(() => run({ ...body, action: 'dance' }, fake, wording), /Unknown action/);
});

test('diff lists what was fixed, what got worse and what is still open', () => {
  const prev = { checks: { whatsapp: { status: 'warn', title: 'No WhatsApp chat link' }, map: { status: 'pass', title: 'Directions link found' }, title: { status: 'pass', title: 'Title ok' } },
    offers: { prices: { label: 'Prices shown', v: 'no' }, faq: { label: 'Common questions (FAQ)', v: 'no' }, whatsapp: { label: 'WhatsApp chat link', v: 'no' } } };
  const now = { checks: { whatsapp: { status: 'pass', title: 'WhatsApp chat link found' }, map: { status: 'warn', title: 'No map' }, title: { status: 'pass', title: 'Title ok' }, analytics: { status: 'warn', title: 'No analytics' } },
    offers: { prices: { label: 'Prices shown', v: 'yes' }, faq: { label: 'Common questions (FAQ)', v: 'no' }, whatsapp: { label: 'WhatsApp chat link', v: 'yes' } } };
  const d = diff(prev, now);
  assert.deepEqual(d.fixed.map((f) => f.after), ['WhatsApp chat link found', 'Prices shown: now offered']);
  assert.deepEqual(d.worse.map((w) => w.after), ['No map']);
  assert.equal(d.open, 2);
});

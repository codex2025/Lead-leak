import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFacts, buildPlan, templateWording, buildChanges, cleanAnalysis, grounded, acceptWording } from '../lib/agent.js';
import { applyActions, instruct } from '../lib/instruct.js';
import { judge } from '../lib/verify.js';
import { pageInfo, cleanDetails, siteFromOwner, pastePlan, cleanChanges, renderBlocks, applyPreview } from '../lib/paste.js';
import { run, mergeChanges } from '../api/agent.js';
import { llmJson, readJson, modelChoices } from '../lib/llm.js';
import { analyzeSite, discover } from '../lib/analyze.js';

const site = {
  business: { name: 'Metro Digital Mart', city: 'Chennai', address: '12, Sample Street', phone: '90000 00000', map: true },
  categories: { mobiles: 'Mobiles' },
  products: [{ category: 'mobiles', price: 6999 }, { category: 'mobiles', price: 9999 }],
  pages: [{ title: 'About', slug: 'about', text: 'We are a family shop. We help you choose a phone.' }],
};
const facts = buildFacts(cleanAnalysis({ checks: {}, missing: [], keyword: 'mobiles under 10000', city: 'Chennai' }), site);
const act = (actions, instruction = 'add a Pongal banner', changes = {}, s = site) => applyActions(changes, actions, { facts, instruction, site: s });

test('the facts carry the text of the site pages', () => {
  assert.deepEqual(facts.about, ['About: We are a family shop. We help you choose a phone.']);
});

test('numbers and promises must come from the facts or the owner', () => {
  assert.equal(grounded('Pongal wishes from our shop', 'add a pongal banner'), true);
  assert.equal(grounded('Pongal offer: 20% off', 'add a pongal banner'), false);
  assert.equal(grounded('Free delivery this week', 'add a banner'), false);
  assert.equal(grounded('Free delivery this week', 'banner saying free delivery this week'), true);
  assert.equal(grounded('10% off', 'banner: 10% off on covers'), true);
});

test('actions are applied only when they are allowed', () => {
  const good = act([{ type: 'add_banner', text: 'Happy Pongal! Visit us or message to ask what is new.' }]);
  assert.match(good.changes.banner, /Happy Pongal/);
  assert.equal(good.refused.length, 0);
  const invented = act([{ type: 'add_banner', text: 'Pongal sale: 50% off everything' }]);
  assert.equal(invented.changes.banner, undefined);
  assert.equal(invented.refused.length, 1);
  const unknown = act([{ type: 'delete_site' }, { type: 'cannot', reason: 'Colours cannot be changed.' }]);
  assert.deepEqual(unknown.changes, {});
  assert.deepEqual(unknown.refused, ['That is not something I can change yet.', 'Colours cannot be changed.']);
  const noPhone = act([{ type: 'turn_on', feature: 'call' }], 'add a call button', {}, { business: {}, products: [] });
  assert.equal(noPhone.changes.call, undefined);
  const html = act([{ type: 'add_section', heading: '<b>EMI</b> help', body: '<script>x()</script> Ask us about EMI choices in the shop.', button: 'evil' }], 'add a section about EMI');
  assert.equal(html.changes.sections[0].heading, 'EMI help');
  assert.ok(!html.changes.sections[0].body.includes('<'));
  assert.equal(html.changes.sections[0].button, 'none');
});

test('only the sentence that adds a promise is dropped', () => {
  const r = act([{ type: 'add_section', heading: 'Bring your old phone', body: 'Get cash or a discount for it. Visit us or message to ask about exchange.' }], 'add a section about exchange');
  assert.equal(r.changes.sections[0].body, 'Visit us or message to ask about exchange.');
  assert.equal(r.done.length, 2);
});

test('refused actions are sent back to the model once', async () => {
  let calls = 0;
  const ask = async () => (++calls === 1
    ? { actions: [{ type: 'add_banner', text: 'Flat 40% off this Pongal' }] }
    : { actions: [{ type: 'add_banner', text: 'Happy Pongal! Ask us what is new.' }] });
  const r = await instruct({}, 'add a Pongal banner', facts, { site, ask });
  assert.equal(calls, 2);
  assert.equal(r.changes.banner, 'Happy Pongal! Ask us what is new.');
  await assert.rejects(() => instruct({}, ' ', facts, { site, ask }), /Write what/);
});

test('a question about a topic never claims the shop offers it', async () => {
  const r = applyActions({}, [{ type: 'add_faq', q: 'Do you offer EMI?', a: 'Yes, we offer EMI on all phones.' }], { facts, instruction: 'add a question about EMI', site });
  assert.equal(r.changes.faq[0].a, 'Please call or message us about EMI and we will tell you what is available.');
  const said = applyActions({}, [{ type: 'add_faq', q: 'Do you offer EMI?', a: 'Yes, we offer EMI.' }], { facts, instruction: 'add a question about EMI, say we offer it', site });
  assert.equal(said.changes.faq[0].a, 'Yes, we offer EMI.');
});

test('a festival banner is still made when the model keeps inventing an offer', async () => {
  const ask = async () => ({ actions: [{ type: 'add_banner', text: 'Pongal offer: 50% off' }] });
  const r = await instruct({}, 'add a Pongal offer banner', facts, { site, ask });
  assert.equal(r.changes.banner, 'Happy Pongal from Metro Digital Mart! Visit us or message to ask what is new.');
  assert.deepEqual(r.refused, []);
});

test('publishing keeps what was already live', () => {
  const live = { banner: 'Hello', call: true, pages: [{ slug: 'a' }, { slug: 'b' }] };
  const out = mergeChanges(live, { map: true, pages: [{ slug: 'b', title: 'new' }] });
  assert.equal(out.banner, 'Hello');
  assert.equal(out.call, true);
  assert.equal(out.map, true);
  assert.deepEqual(out.pages.map((p) => p.slug), ['b', 'a']);
  assert.deepEqual(mergeChanges([], { map: true }), { map: true }, 'PHP sends an empty list for no changes');
});

const shot = (status, score, pages = []) => ({ home: { status, broken: false }, pages, score });

test('the check after publishing undoes only real damage', () => {
  assert.equal(judge(shot(200, 70), shot(200, 85)).ok, true);
  assert.equal(judge(shot(200, 70), shot(200, 68)).ok, true, 'a two point wobble is allowed');
  assert.equal(judge(shot(200, 70), shot(200, 60)).ok, false);
  assert.equal(judge(shot(200, 70), shot(500, null)).ok, false);
  assert.equal(judge(shot(200, 70), shot(200, 80, [{ status: 404 }])).ok, false);
  assert.equal(judge(shot(0, null), shot(500, null)).checked, false, 'nothing to compare with');
});

const page = { url: 'https://salon.example.com/', status: 200, body: '<html><head><title>Lakshmi Salon | Home</title><meta name="description" content="old"><meta http-equiv="Content-Security-Policy" content="x"></head><body><h1>Haircuts and bridal makeup</h1><a href="tel:+919876543210">Call</a><script>evil()</script></body></html>' };

test('a page that is not WordPress can be read, previewed and turned into code', () => {
  const info = pageInfo(page.body, page.url);
  assert.equal(info.name, 'Lakshmi Salon');
  assert.equal(info.phone, '+919876543210');
  assert.match(info.text, /bridal makeup/);
  const details = cleanDetails({ address: '4 Temple Road', city: 'Madurai' }, info);
  const s = siteFromOwner(details, info);
  const analysis = cleanAnalysis({ checks: { whatsapp: 'fail', contact_form: 'fail', map: 'fail', local_schema: 'fail', share_preview: 'fail' }, missing: ['prices', 'faq'] });
  const f = buildFacts(analysis, s);
  const plan = pastePlan(analysis, s, f);
  assert.equal(plan.find((p) => p.id === 'show_prices').auto, false);
  const changes = buildChanges(plan, templateWording(f), f);
  const code = renderBlocks(changes, details, info);
  assert.match(code.body, /wa\.me\/919876543210/);
  assert.match(code.body, /<textarea name="text"/);
  assert.match(code.head, /LocalBusiness/);
  const preview = applyPreview(page.body, page.url, renderBlocks(changes, details, info, { preview: true }));
  assert.ok(!preview.includes('evil()'), 'the page scripts are removed');
  assert.ok(!preview.includes('Content-Security-Policy'));
  assert.match(preview, /<base href="https:\/\/salon\.example\.com\/">/);
  assert.ok(preview.indexOf('llk-enquiry') < preview.indexOf('</body>'));

  // The pasted code must actually fix what the check measures.
  const html = page.body.replace('</head>', `${code.head}</head>`).replace('</body>', `${code.body}</body>`);
  const report = analyzeSite({ inputUrl: page.url, page: { url: page.url, status: 200, headers: {}, body: html, bytes: html.length, totalMs: 100, ttfbMs: 100 }, tlsError: null, httpUpgrade: { checked: false }, contactPage: null, links: [] });
  discover(html, page.url);
  const status = Object.fromEntries(report.checks.map((c) => [c.id, c.status]));
  for (const id of ['whatsapp', 'contact_form', 'map', 'local_schema']) assert.equal(status[id], 'pass', id);
  assert.notEqual(status.form_security, 'warn');
});

test('changes sent back by the browser are bounded before they become HTML', () => {
  const c = cleanChanges({ banner: '<img src=x onerror=alert(1)>Hi', evil: 'yes', sections: [{ heading: 'A', body: 'B', button: 'javascript:' }], faq: [{ q: '', a: 'x' }] });
  assert.deepEqual(c, { banner: 'Hi', faq: [], sections: [{ heading: 'A', body: 'B', button: 'none' }] });
  const blocks = renderBlocks({ banner: '"><script>1</script>' }, { name: 'x' }, { url: 'https://a.example.com/' });
  assert.ok(!blocks.body.includes('<script>'));
});

test('the agent endpoint: code for any site needs no key, and a bad publish is undone', async () => {
  const deps = { readPage: async () => page, aiWording: async (f) => ({ wording: templateWording(f), ai: false, reason: 'templates' }) };
  const out = await run({ action: 'code', site: 'salon.example.com', details: {}, analysis: { checks: { whatsapp: 'fail' }, missing: [] } }, () => { throw new Error('no connector calls'); }, deps);
  assert.match(out.code.body, /WhatsApp/);

  const calls = [];
  const wp = async (o, k, route) => { calls.push(route); return { published_at: 'now', pages: [] }; };
  let n = 0;
  const snapshot = async () => (++n === 1 ? shot(200, 80) : shot(500, null));
  const done = await run({ action: 'publish', site: 'wp.example.com', key: 'llk_abcdefghijklmnopqrstuvwxyz012345' }, wp, { snapshot });
  assert.equal(done.rolledBack, true);
  assert.equal(done.published, false);
  assert.deepEqual(calls, ['publish', 'undo']);
  assert.ok(buildPlan(cleanAnalysis({ checks: {} }), site));
});

test('only models with a key are offered, and the browser never sees a key', async () => {
  const saved = { ...process.env };
  try {
    for (const k of ['LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'OPENCODE_API_KEY', 'OPENCODE_MODEL']) delete process.env[k];
    assert.deepEqual(modelChoices(), []);
    process.env.LLM_BASE_URL = 'http://127.0.0.1:11434/v1';
    process.env.OPENROUTER_API_KEY = 'test-openrouter';
    process.env.OPENCODE_API_KEY = 'test-opencode'; // without a model it is not offered
    const list = modelChoices();
    assert.deepEqual(list.map((m) => m.id), ['leadleak', 'openrouter']);
    assert.ok(!JSON.stringify(list).includes('test-openrouter'));
    assert.deepEqual((await run({ action: 'models' })).models, list);

    // The picked model is used; if it fails, the one on this computer takes over and says so.
    const seen = [];
    const llm = async (system, user, { provider }) => {
      seen.push(provider.id);
      if (provider.id === 'openrouter') throw new Error('OpenRouter answered 429');
      return { actions: [{ type: 'add_faq', q: 'Are you open on Sunday?', a: 'Please call or message to check.' }] };
    };
    const body = { action: 'code_revise', site: 'salon.example.com', model: 'openrouter', instruction: 'add a question about Sunday', changes: {} };
    const out = await run(body, undefined, { llm, readPage: async () => page });
    assert.deepEqual(seen, ['openrouter', 'leadleak']);
    assert.equal(out.modelUsed, 'LeadLeak AI');
    assert.match(out.modelNote, /429/);
    assert.equal(out.done.length, 1);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
});

test('a cloud model is called with fallbacks, retried without the JSON setting, and its answer read', async () => {
  const bodies = [];
  const fetchImpl = async (url, o) => {
    assert.equal(o.headers.Authorization, 'Bearer k');
    bodies.push(JSON.parse(o.body));
    if (bodies.length === 1) return { ok: false, status: 400, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '<think>hmm {</think>```json\n{"actions":[]}\n```' } }] }) };
  };
  const provider = { label: 'OpenRouter', base: 'https://x.test', key: 'k', models: ['a:free', 'b:free'] };
  assert.deepEqual(await llmJson('s', 'u', { provider, fetchImpl }), { actions: [] });
  assert.deepEqual(bodies[0].models, ['a:free', 'b:free']);
  assert.ok(bodies[0].response_format && !bodies[1].response_format);
  assert.throws(() => readJson('no json here'), /expected form/);
});

test('an answer about missing information is kept off the website', () => {
  const facts = { name: 'Salon', categories: [], pages: [], about: 'Haircuts in Chennai.' };
  const item = (q, a) => ({ q, a });
  const raw = { faq: [item('Where is your shop?', 'We operate in Chennai; address not listed.'), item('What do you do here?', 'We do haircuts in Chennai.'), item('How can I book a visit?', 'Call or message us to book a visit.'), item('Which city are you in?', 'We are in Chennai.')] };
  const { wording } = acceptWording(raw, facts, templateWording(facts));
  assert.equal(wording.faq.length, 3);
  assert.ok(!JSON.stringify(wording.faq).includes('not listed'));
});

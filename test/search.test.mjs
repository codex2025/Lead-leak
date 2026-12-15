import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import '../public/pdf.js';
import { cleanKeyword, pickCompetitors, serperSearch } from '../lib/search.js';
import { analyzeSite } from '../lib/analyze.js';
import { compareSites } from '../lib/compare.js';
import { ScanError } from '../lib/safeFetch.js';

const results = [
  { link: 'https://www.justdial.com/Coimbatore/Jewellery', title: 'Jewellery shops in Coimbatore' },
  { link: 'https://someblog.in/list', title: 'Top 10 Jewellery Shops in Coimbatore' },
  { link: 'https://www.rival-one.in/gold', title: 'Rival One Jewellers' },
  { link: 'https://in.pinterest.com/pin/1', title: 'Gold designs' },
  { link: 'https://www.myshop.in/', title: 'My Shop' },
  { link: 'https://rival-one.in/about', title: 'About Rival One' },
  { link: 'https://rival-two.com/', title: 'Rival Two' },
  { link: 'https://tn.gov.in/x', title: 'Government' },
];

test('competitors come from results, without directories or your own site, and your position is reported', () => {
  const r = pickCompetitors(results, 'myshop.in');
  assert.equal(r.yourPosition, 5);
  assert.deepEqual(r.candidates.map((c) => c.host), ['rival-one.in', 'rival-two.com']);
  assert.equal(r.candidates[0].position, 3);
  assert.equal(pickCompetitors(results, 'absent.in').yourPosition, null);
  const directories = [
    { link: 'https://servicebazzar.com/x', title: 'Gold shops' },
    { link: 'https://coimbatore.idbf.in/', title: 'Jewellers in Coimbatore' },
    { link: 'https://newlisting.in/', title: 'Best Gold Jewellery Shops – Reviews & Contact Details' },
  ];
  assert.deepEqual(pickCompetitors(directories, 'myshop.in').candidates, []);
});

test('the city is added to the search words once', () => {
  assert.equal(cleanKeyword('gold shop', 'Coimbatore'), 'gold shop Coimbatore');
  assert.equal(cleanKeyword('gold shop coimbatore', 'Coimbatore'), 'gold shop coimbatore');
  assert.throws(() => cleanKeyword('a'), ScanError);
});

test('the search adapter needs a key and reads organic results from both pages', async () => {
  await assert.rejects(serperSearch('x y z', { apiKey: '' }), (e) => e.code === 'search_not_configured');
  const pages = [];
  const fetchImpl = async (_url, init) => { const { page } = JSON.parse(init.body); pages.push(page); return { ok: true, json: async () => ({ organic: [{ link: `https://p${page}.com/`, title: 't' }] }) }; };
  const list = await serperSearch('gold shop', { apiKey: 'k', fetchImpl });
  assert.deepEqual(pages.sort(), [1, 2]);
  assert.equal(list.length, 2);
});

const site = (host, body) => analyzeSite({ page: { url: `https://${host}/`, status: 200, body, bytes: body.length, truncated: false, ttfbMs: 200, totalMs: 300, chain: [], headers: {} } });
const filler = `<p>${'Fresh gold jewellery made to order in our own workshop. '.repeat(8)}</p>`;

test('offers are detected and split into "they have" and "you have"', () => {
  const mine = site('myshop.in', `<title>My Shop</title><a href="/gallery">Gallery</a>${filler}`);
  const rival = site('rival.in', `<title>Rival</title><a href="/book">Book appointment</a><p>Gold chain Rs 45,000</p><a href="/reviews">Reviews</a>${filler}`);
  assert.equal(mine.offers.booking, false);
  assert.equal(rival.offers.booking, true);
  assert.equal(rival.offers.prices, true);
  const c = compareSites(mine, [rival]);
  assert.ok(c.theyHave.some((f) => f.id === 'booking'));
  assert.ok(c.youHave.some((f) => f.id === 'gallery'));
});

test('a JavaScript-built page reports offers as unknown, not missing', () => {
  const r = site('spa.in', '<div id="root"></div><script src="/a.js"></script>');
  assert.equal(r.offers.booking, null);
});

test('the PDF report builds, including non-Latin names', () => {
  const mine = site('myshop.in', `<title>My Shop ₹ தமிழ்</title>${filler}`);
  const rival = site('rival.in', `<title>Rival</title><a href="/book">Book</a><a href="tel:+919876543210">Call</a>${filler}`);
  const data = { comparison: compareSites(mine, [rival]), comparedAt: new Date().toISOString(), failed: [], search: { query: 'gold shop', yourPosition: null, resultsChecked: 20, candidates: [] } };
  const doc = globalThis.buildLeadLeakPdf(jsPDF, data);
  const bytes = Buffer.from(doc.output('arraybuffer'));
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  assert.ok(doc.getNumberOfPages() >= 2);
  if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, bytes);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSite, discover } from '../lib/analyze.js';
import { isPrivateAddress, normaliseInput, safeFetch, ScanError } from '../lib/safeFetch.js';

const page = (body, extra = {}) => ({
  url: 'https://shop.example.in/', status: 200, body, bytes: body.length, truncated: false,
  ttfbMs: 300, totalMs: 400, chain: ['https://shop.example.in/'],
  headers: { 'content-type': 'text/html' }, ...extra,
});
const byId = (r, id) => r.checks.find((c) => c.id === id);

const GOOD = `<!doctype html><html lang="en"><head>
<title>Best Sweets in Chennai | Sri Lakshmi Sweets</title>
<meta name="description" content="Fresh sweets and savouries made daily in Anna Nagar, Chennai. Order for weddings, festivals and gifting with free delivery.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta property="og:title" content="Sri Lakshmi Sweets"><meta property="og:image" content="https://shop.example.in/og.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Bakery","name":"x"}</script>
<script type="application/ld+json">{"@type":"LocalBusiness"}</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>
</head><body><h1>Sweets made fresh every day</h1>
<a href="tel:+919876543210">Call +91 98765 43210</a> <a href="https://wa.me/919876543210">WhatsApp</a>
<a href="https://maps.app.goo.gl/abc">Directions</a> <a href="/contact">Contact</a>
<form action="https://formspree.io/f/abc" method="post"><input name="name"><input type="tel" name="phone"><textarea name="msg"></textarea><button>Send</button></form>
<img src="/a.jpg" alt="Kaju katli"><footer>© ${new Date().getFullYear()} Sri Lakshmi Sweets</footer></body></html>`;

const GOOD_HEADERS = {
  'content-type': 'text/html', 'strict-transport-security': 'max-age=63072000', 'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin',
};

test('a well-built local business page scores high', () => {
  const r = analyzeSite({ page: page(GOOD, { headers: GOOD_HEADERS }), httpUpgrade: { checked: true, redirectsToHttps: true }, links: [{ url: 'https://shop.example.in/menu', status: 200 }] });
  assert.equal(byId(r, 'contact_form').status, 'pass');
  assert.match(byId(r, 'contact_form').evidence, /Formspree/);
  assert.equal(byId(r, 'click_to_call').status, 'pass');
  assert.equal(byId(r, 'whatsapp').status, 'pass');
  assert.equal(byId(r, 'local_schema').status, 'pass');
  assert.equal(byId(r, 'analytics').status, 'pass');
  assert.ok(r.score >= 90, `score ${r.score}`);
});

const BAD = `<html><head><title>Home</title><meta name="robots" content="noindex"></head><body>
<p>Call us on 98765 43210 or mail sales@shop.example.in</p>
<form action="http://old.example.in/send.php" method="get"><input type="email" name="email"><input name="name"><button>Go</button></form>
<img src="http://cdn.example.in/x.jpg"><p>Copyright 2019</p></body></html>`;

test('a neglected page shows its leaks with evidence', () => {
  const r = analyzeSite({
    page: page(BAD, { headers: { 'content-type': 'text/html', server: 'Apache/2.4.29 (Ubuntu)', 'x-powered-by': 'PHP/7.2.24' } }),
    httpUpgrade: { checked: true, redirectsToHttps: false, finalUrl: 'http://shop.example.in/' },
    links: [{ url: 'https://shop.example.in/about', status: 404 }],
  });
  assert.equal(byId(r, 'indexable').status, 'fail');
  assert.equal(byId(r, 'click_to_call').status, 'fail');
  assert.match(byId(r, 'click_to_call').evidence, /98765 43210/);
  assert.equal(byId(r, 'form_security').status, 'fail');
  assert.equal(byId(r, 'viewport').status, 'fail');
  assert.equal(byId(r, 'mixed_content').status, 'warn');
  assert.equal(byId(r, 'version_leak').status, 'warn');
  assert.equal(byId(r, 'freshness').status, 'warn');
  assert.equal(byId(r, 'broken_links').status, 'fail');
  assert.equal(byId(r, 'email_exposed').status, 'warn');
  assert.equal(byId(r, 'http_redirect').status, 'warn');
  assert.ok(r.score < 50, `score ${r.score}`);
  assert.equal(r.topFixes.length, 3);
});

test('a JavaScript-built page is not accused of missing content it may render later', () => {
  const r = analyzeSite({ page: page('<html><head><title>My Clinic Chennai</title><meta name="viewport" content="width=device-width"></head><body><div id="root"></div><script src="/app.js"></script></body></html>') });
  assert.equal(byId(r, 'js_only').status, 'warn');
  for (const id of ['click_to_call', 'whatsapp', 'map', 'contact_form']) assert.notEqual(byId(r, id).status, 'fail', id);
  assert.ok(r.meta.jsRendered);
});

test('a broken certificate is the first leak', () => {
  const r = analyzeSite({ page: page(GOOD), tlsError: 'CERT_HAS_EXPIRED' });
  assert.equal(byId(r, 'https').status, 'fail');
  assert.equal(r.topFixes[0], 'https');
});

test('search forms are not mistaken for enquiry forms', () => {
  const r = analyzeSite({ page: page('<html><body><form role="search"><input name="q"></form><p>' + 'x'.repeat(300) + '</p></body></html>') });
  assert.equal(byId(r, 'contact_form').status, 'fail');
});

test('discover finds the contact page and same-site links only', () => {
  const d = discover('<a href="/contact-us">Contact</a><a href="https://other.com/x">x</a><a href="/menu">Menu</a><a href="mailto:a@b.c">m</a><a href="/brochure.pdf">pdf</a>', 'https://www.shop.example.in/');
  assert.equal(d.contactUrl, 'https://www.shop.example.in/contact-us');
  assert.deepEqual(d.internalLinks.sort(), ['https://www.shop.example.in/contact-us', 'https://www.shop.example.in/menu']);
});

test('private and internal addresses are refused', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(isPrivateAddress(ip), false, ip);
});

test('input is normalised and unsafe input refused', () => {
  assert.equal(normaliseInput(' example.com '), 'https://example.com/');
  assert.throws(() => normaliseInput('ftp://example.com'), ScanError);
  assert.throws(() => normaliseInput('localhost'), ScanError);
  assert.throws(() => normaliseInput('https://user:pass@example.com'), ScanError);
  assert.throws(() => normaliseInput(''), ScanError);
});

test('the fetcher refuses internal targets, including tricky spellings', async () => {
  for (const u of ['http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data/', 'http://localtest.me/', 'https://example.com:8443/']) {
    await assert.rejects(safeFetch(u, { timeoutMs: 4000 }), (e) => e instanceof ScanError && e.code === 'blocked', u);
  }
});

// For websites that are not WordPress: read the page, work out the same fixes, show them on a copy of
// the page, and hand the owner plain HTML to paste into their website builder. No network in this file.

import { parse } from 'node-html-parser';
import { plain, buildPlan, describeChanges } from './agent.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cut = (s, n) => plain(s).slice(0, n);
const digits = (s) => String(s || '').replace(/\D+/g, '');
const withCountry = (d) => (d.length === 10 ? `91${d}` : d);
const httpUrl = (u, base) => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };

/** What the home page itself says: used to fill the owner's form and to write about this business. */
export function pageInfo(html, url) {
  const doc = parse(String(html || ''), { blockTextElements: { script: false, style: false, noscript: false } });
  const meta = (sel) => doc.querySelector(sel)?.getAttribute('content') || '';
  const title = cut(doc.querySelector('title')?.text, 120);
  const name = cut(meta('meta[property="og:site_name"]') || title.split(/\s+[|–—-]\s+|\s*\|\s*/)[0] || new URL(url).hostname.replace(/^www\./, ''), 80);
  const phone = cut(doc.querySelector('a[href^="tel:"]')?.getAttribute('href')?.slice(4), 20);
  const image = httpUrl(meta('meta[property="og:image"]') || doc.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') || '', url);
  const text = cut(doc.querySelectorAll('h1, h2, h3, p, li').map((e) => e.text.trim()).filter((t) => t.length > 3).join(' · '), 900);
  return { name, title, phone, image, text, url };
}

export function cleanDetails(raw, info) {
  const d = raw && typeof raw === 'object' ? raw : {};
  return {
    name: cut(d.name, 80) || info.name,
    phone: cut(d.phone, 20) || info.phone,
    whatsapp: cut(d.whatsapp, 20),
    address: cut(d.address, 200),
    city: cut(d.city, 60),
  };
}

/** The same shape the WordPress connector returns, built from what the owner typed and the page. */
export function siteFromOwner(details, info) {
  return {
    business: { ...details, map: Boolean(details.address) },
    products: [],
    categories: {},
    pages: info.text ? [{ title: 'Home page', slug: 'home', text: info.text }] : [],
  };
}

const PASTE_WHY = {
  enquiry_form: 'A short box where a visitor types a question and sends it to your WhatsApp.',
  map: 'A map and a directions link.',
  faq: 'A questions and answers section, using only facts from your page and your details.',
  title: 'A better headline for Google. You paste it into your website builder’s search settings.',
  description: 'A better description for Google. You paste it into the same settings.',
};

export function pastePlan(analysis, site, facts) {
  const b = site.business;
  return buildPlan(analysis, site, facts).map((item) => {
    if (item.id === 'enquiry_form' && !(b.whatsapp || b.phone)) return { ...item, auto: false, why: 'Type your WhatsApp or phone number above, so enquiries have somewhere to go.' };
    if (!item.auto && ['call', 'whatsapp', 'map'].includes(item.id)) return { ...item, why: `Type your ${item.id === 'map' ? 'address' : 'phone number'} above and prepare again.` };
    if (item.id === 'show_prices') return { ...item, why: 'Competitors show prices. Add them to your product pages in your website builder.' };
    if (item.id === 'faq') return { ...item, label: 'Questions and answers', why: PASTE_WHY.faq };
    return PASTE_WHY[item.id] ? { ...item, why: PASTE_WHY[item.id] } : item;
  });
}

const PASTE_ROWS = {
  'Call button': 'A button at the bottom of the screen',
  'Map and directions': 'A map and a directions link, at the end of the page',
  'Enquiry form': 'A question box at the end of the page that sends to your WhatsApp',
  'Questions and answers page': (text) => `At the end of the page: ${text}`,
};

/** The same list as for WordPress, worded for pasted code. */
export function pasteRows(changes) {
  return describeChanges(changes).map(([what, text]) => {
    const alt = PASTE_ROWS[what];
    const label = what === 'Questions and answers page' ? 'Questions and answers' : what;
    return [label, typeof alt === 'function' ? alt(text) : alt || text];
  });
}

/** Changes come back from the browser, so they are bounded again before being turned into HTML. */
export function cleanChanges(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const [k, n] of [['title', 70], ['description', 170], ['whatsapp_text', 140], ['banner', 160]]) if (c[k]) out[k] = cut(c[k], n);
  if (c.share) out.share = { title: cut(c.share.title, 90), description: cut(c.share.description, 200) };
  for (const k of ['schema', 'call', 'whatsapp', 'map', 'enquiry_form']) if (c[k]) out[k] = true;
  if (Array.isArray(c.faq)) out.faq = c.faq.slice(0, 8).map((x) => ({ q: cut(x?.q, 150), a: cut(x?.a, 600) })).filter((x) => x.q && x.a);
  if (Array.isArray(c.sections)) {
    out.sections = c.sections.slice(0, 4).map((x) => ({ heading: cut(x?.heading, 80), body: cut(x?.body, 500), button: ['whatsapp', 'call', 'enquiry'].includes(x?.button) ? x.button : 'none' })).filter((x) => x.heading && x.body);
  }
  return out;
}

const CSS = '.llk-banner{position:fixed;top:0;left:0;right:0;z-index:99998;background:#1b2733;color:#fff;padding:.7em 1em;text-align:center;font-weight:700}body.llk-has-banner,body:has(.llk-banner){padding-top:3em}'
  + '.llk-block{max-width:760px;margin:2em auto;padding:0 1em}.llk-block textarea{width:100%;box-sizing:border-box;padding:.6em}.llk-block button{margin-top:.6em;padding:.7em 1.4em;cursor:pointer}'
  + '.llk-bar{position:fixed;left:0;right:0;bottom:0;z-index:99999;display:flex}.llk-bar a{flex:1;text-align:center;padding:.9em 1em;color:#fff;font-weight:700;text-decoration:none}.llk-call{background:#1b2733}.llk-wa{background:#1a7f4b}body:has(.llk-bar){padding-bottom:3.4em}';

/** The HTML to paste: one block for the head, one for the end of the page. */
export function renderBlocks(changes, business, info, { preview = false } = {}) {
  const name = business.name;
  const tel = withCountry(digits(business.phone));
  const wa = withCountry(digits(business.whatsapp || business.phone));
  const waLink = (text) => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;
  const mapQuery = business.address ? [name, business.address, business.city].filter(Boolean).join(' ') : '';
  const mapsLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
  const home = new URL(info.url).origin + '/';

  const head = [];
  if (changes.share) {
    head.push('<meta property="og:type" content="website">', `<meta property="og:site_name" content="${esc(name)}">`,
      `<meta property="og:title" content="${esc(changes.share.title)}">`, `<meta property="og:description" content="${esc(changes.share.description)}">`,
      `<meta property="og:url" content="${esc(home)}">`);
    if (info.image) head.push(`<meta property="og:image" content="${esc(info.image)}">`);
    head.push('<meta name="twitter:card" content="summary_large_image">');
  }
  if (changes.schema) {
    const ld = { '@context': 'https://schema.org', '@type': 'LocalBusiness', name, url: home };
    if (tel) ld.telephone = `+${tel}`;
    if (business.address || business.city) ld.address = { '@type': 'PostalAddress', streetAddress: business.address || undefined, addressLocality: business.city || undefined, addressCountry: 'IN' };
    if (mapQuery) ld.hasMap = mapsLink;
    head.push(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`);
  }

  const body = [];
  if (changes.banner) body.push(`<div class="llk-banner">${esc(changes.banner)}</div>`);
  for (const s of changes.sections || []) {
    const link = s.button === 'whatsapp' && wa ? `<a href="${esc(waLink(s.heading))}">Ask on WhatsApp</a>`
      : s.button === 'call' && tel ? `<a href="tel:+${tel}">Call us</a>`
        : s.button === 'enquiry' && changes.enquiry_form ? '<a href="#llk-enquiry">Send an enquiry</a>' : '';
    body.push(`<section class="llk-block"><h2>${esc(s.heading)}</h2><p>${esc(s.body)}</p>${link ? `<p><strong>${link}</strong></p>` : ''}</section>`);
  }
  if (changes.faq?.length) body.push(`<section class="llk-block"><h2>Frequently asked questions</h2>${changes.faq.map((x) => `<h3>${esc(x.q)}</h3><p>${esc(x.a)}</p>`).join('')}</section>`);
  if (changes.enquiry_form && wa) {
    // A plain form that opens WhatsApp with the message: no server and no script needed.
    body.push(`<section class="llk-block" id="llk-enquiry"><h2>Send us an enquiry</h2><form action="https://wa.me/${wa}" method="get" target="_blank"><label>What are you looking for?<br><textarea name="text" rows="4" required maxlength="600"></textarea></label><br><button type="submit">Send on WhatsApp</button></form></section>`);
  }
  if (changes.map && mapQuery) {
    const frame = preview ? '<p style="border:1px dashed #999;padding:3em 1em;text-align:center">The map appears here on your live site.</p>'
      : `<iframe title="Map" loading="lazy" src="https://www.google.com/maps?q=${esc(encodeURIComponent(mapQuery))}&amp;output=embed" width="100%" height="320" style="border:0"></iframe>`;
    body.push(`<section class="llk-block"><h2>Find us</h2><p><a href="${esc(mapsLink)}">Get directions on Google Maps</a></p>${frame}</section>`);
  }
  const bar = [];
  if (changes.call && tel) bar.push(`<a class="llk-call" href="tel:+${tel}">Call us</a>`);
  if (changes.whatsapp && wa) bar.push(`<a class="llk-wa" href="${esc(waLink(changes.whatsapp_text || 'Hi, I have an enquiry.'))}">WhatsApp</a>`);
  if (bar.length) body.push(`<div class="llk-bar">${bar.join('')}</div>`);

  if (body.length) head.push(`<style>${CSS}</style>`);
  return { head: head.join('\n'), body: body.join('\n'), title: changes.title || '', description: changes.description || '' };
}

/** A copy of the owner's page with the fixes in place. Served with scripts switched off. */
export function applyPreview(html, url, blocks) {
  let out = String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(content-security-policy|refresh)["']?[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '');
  const insert = (re, add, fallback) => { const m = re.exec(out); out = m ? out.slice(0, m.index) + add + out.slice(m.index) : fallback(add); };
  if (blocks.title) out = /<title[^>]*>[\s\S]*?<\/title>/i.test(out) ? out.replace(/<title[^>]*>[\s\S]*?<\/title>/i, () => `<title>${esc(blocks.title)}</title>`) : out;
  const head = `<base href="${esc(url)}">` + (blocks.description ? `<meta name="description" content="${esc(blocks.description)}">` : '');
  if (blocks.description) out = out.replace(/<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/gi, '');
  out = /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, (m) => m + head) : head + out;
  insert(/<\/head>/i, blocks.head, (add) => add + out);
  const ribbon = '<div style="position:fixed;left:0;bottom:4em;z-index:100000;background:#b83c08;color:#fff;padding:.5em 1em;font:600 13px/1.4 system-ui,sans-serif">LeadLeak preview. Not live. New sections are at the bottom of the page.</div>';
  const last = out.toLowerCase().lastIndexOf('</body>');
  const tail = blocks.body + ribbon;
  return last < 0 ? out + tail : out.slice(0, last) + tail + out.slice(last);
}

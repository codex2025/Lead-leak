// The fix agent's brain, kept free of network code so it can be tested.
//
//   analysis (from the comparison report) + site facts (from the connector)  ->  plan
//   plan + wording (language model, or templates)                              ->  changes
//
// Rules the code enforces, whatever the model says:
//  - the agent only produces what the WordPress connector can switch on (see CHANGE_KEYS);
//  - facts about the business (phone, address, prices) come from the site, never from the model;
//  - generated text may contain only numbers that appear in the facts;
//  - nothing is published here: the owner approves a preview first.

import { llmJson, llmConfigured } from './llm.js';
import { ScanError } from './safeFetch.js';

export const CHECK_IDS = ['title', 'description', 'share_preview', 'local_schema', 'click_to_call', 'whatsapp', 'map', 'contact_form', 'analytics'];
export const OFFER_IDS = ['booking', 'chat', 'prices', 'reviews', 'shop', 'services', 'gallery', 'about', 'blog', 'faq', 'social', 'privacy'];
const STATUSES = new Set(['pass', 'warn', 'fail']);

/** Keeps only known ids and statuses from what the browser sent. */
export function cleanAnalysis(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const checks = {};
  for (const id of CHECK_IDS) if (STATUSES.has(a.checks?.[id])) checks[id] = a.checks[id];
  const missing = (Array.isArray(a.missing) ? a.missing : []).filter((id) => OFFER_IDS.includes(id));
  return { checks, missing, keyword: String(a.keyword || '').slice(0, 120).trim(), city: String(a.city || '').slice(0, 60).trim() };
}

export function inr(n) {
  const s = String(Math.round(n));
  if (s.length <= 3) return `₹${s}`;
  return `₹${s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${s.slice(-3)}`;
}

const CATEGORY_WORDS = [[/mobile|phone/i, 'mobiles'], [/laptop|notebook/i, 'laptops'], [/\btvs?\b|television|fridge|refrigerator|washing|\bac\b|air condition|appliance/i, 'appliances']];

/** "laptop under 50,000" -> { category: 'laptops', max: 50000 }; null when there is no budget in the words. */
export function parseBudget(keyword) {
  const m = String(keyword || '').match(/(?:under|below|less than|within|upto|up to|<)\s*(?:rs\.?|₹|inr)?\s*(\d[\d,]*)\s*(k|thousand|lakh|lac)?/i);
  if (!m) return null;
  let max = parseInt(m[1].replace(/,/g, ''), 10);
  if (!max) return null;
  const unit = (m[2] || '').toLowerCase();
  if (unit === 'k' || unit === 'thousand') max *= 1000;
  if (unit === 'lakh' || unit === 'lac') max *= 100000;
  if (max < 1000 || max > 10_000_000) return null;
  const category = (CATEGORY_WORDS.find(([re]) => re.test(keyword)) || [])[1] || '';
  return { category, max };
}

const STEPS = { mobiles: [10000, 20000, 30000], laptops: [40000, 50000, 70000], appliances: [20000, 40000] };

/** Budget landing pages worth creating from the shop's own catalogue: the one the keyword asks for first. */
export function planPages(keyword, site, city = '') {
  const cats = site.categories || {};
  const products = (site.products || []).filter((p) => p.price != null);
  const list = [];
  const push = (category, max) => {
    if (!cats[category] || list.length >= 4) return;
    const slug = `${category}-under-${max}`;
    const count = products.filter((p) => p.category === category && p.price <= max).length;
    if (count < 2 || list.some((p) => p.slug === slug)) return;
    list.push({ slug, category, max_price: max, count, title: `${cats[category]} under ${inr(max)}${city ? ` in ${city}` : ''}` });
  };
  const budget = parseBudget(keyword);
  if (budget) {
    if (budget.category) push(budget.category, budget.max);
    else Object.keys(cats).forEach((c) => push(c, budget.max));
  }
  for (const category of Object.keys(cats)) for (const max of STEPS[category] || []) push(category, max);
  return list;
}

/** Facts the wording may use. Everything here comes from the connected site. */
export function buildFacts(analysis, site) {
  const business = site.business || {};
  const cats = site.categories || {};
  const products = (site.products || []).filter((p) => p.price != null);
  const categories = Object.entries(cats).map(([slug, name]) => {
    const prices = products.filter((p) => p.category === slug).map((p) => p.price);
    return { slug, name, count: prices.length, from: prices.length ? Math.min(...prices) : null, to: prices.length ? Math.max(...prices) : null };
  });
  const city = analysis.city || business.city || '';
  return {
    name: business.name || 'our shop',
    city,
    address: business.address || '',
    phone: business.phone || '',
    keyword: analysis.keyword,
    categories,
    pages: planPages(analysis.keyword, site, city),
  };
}

const OWNER_ONLY = {
  reviews: ['Customer reviews', 'Only real reviews from your customers can go here. Send us a few and we will add them.'],
  booking: ['Online booking', 'Choose which booking tool you use, then we can connect it.'],
  gallery: ['Photo gallery', 'Needs your own photos of the shop and products.'],
  blog: ['Blog or buying guides', 'Needs topics only you can speak about, such as how to choose a phone.'],
};

/**
 * What the agent will do and what it cannot do without the owner.
 * Items with auto: true are made by the connector; auto: false needs something from the owner.
 */
export function buildPlan(analysis, site, facts = buildFacts(analysis, site)) {
  const { checks, missing, keyword } = analysis;
  const business = site.business || {};
  const items = [];
  const add = (id, label, why, extra = {}) => items.push({ id, auto: true, label, why, ...extra });
  const needsOwner = (id, label, why) => items.push({ id, auto: false, label, why });
  const notPass = (id) => checks[id] && checks[id] !== 'pass';

  if (notPass('title') || keyword) add('title', 'Search title', keyword ? `Puts “${keyword}” and your city in the headline people see on Google.` : 'The headline on Google needs the right length and words.');
  if (notPass('description')) add('description', 'Search description', 'Without one, Google shows random text from the page under your link.');
  if (notPass('share_preview')) add('share', 'Preview when the link is shared', 'Links shared on WhatsApp get a proper title, text and picture.');
  if (notPass('local_schema')) add('schema', 'Business details for Google', 'Your name, phone and address in a form Google reads directly.');
  if (notPass('click_to_call')) business.phone ? add('call', 'Tap-to-call button', 'One tap starts a call on a phone.') : needsOwner('call', 'Tap-to-call button', 'Save your phone number in the LeadLeak settings in WordPress first.');
  if (notPass('whatsapp')) business.phone ? add('whatsapp', 'WhatsApp button', 'Customers can message you in one tap, with the message already written.') : needsOwner('whatsapp', 'WhatsApp button', 'Save your phone or WhatsApp number in the LeadLeak settings in WordPress first.');
  if (notPass('map')) business.map ? add('map', 'Map and directions', 'A map on the contact page and a directions link on every page.') : needsOwner('map', 'Map and directions', 'Save your address in the LeadLeak settings in WordPress first.');
  if (notPass('contact_form')) add('enquiry_form', 'Enquiry form', 'People who will not call can leave a message. Enquiries go to your email.');

  const hasPrices = (site.products || []).some((p) => p.price != null);
  if (missing.includes('prices')) {
    if (hasPrices) add('show_prices', 'Show prices', 'Your competitors show prices. Yours are in your catalogue but hidden from the page.');
    else needsOwner('show_prices', 'Show prices', 'Competitors show prices. Add prices to your products and we will show them.');
  }
  if (missing.includes('faq')) add('faq', 'Questions and answers page', 'Answers the questions customers ask before they buy, using only facts from your site.');
  // Budget pages answer how people search ("laptops under 50000"); worth making when the words ask for a budget or competitors show prices.
  if (facts.pages.length && (parseBudget(keyword) || missing.includes('prices'))) {
    const first = facts.pages[0];
    add('pages', `Budget pages such as “${first.title}”`, 'People search by budget. Each page lists your products up to that price, so you can appear for those searches.', { pages: facts.pages.map((p) => p.title) });
  }
  for (const id of missing) if (OWNER_ONLY[id]) needsOwner(id, ...OWNER_ONLY[id]);
  if (checks.analytics && checks.analytics !== 'pass') needsOwner('analytics', 'Visitor measurement', 'Needs your Google Analytics measurement ID.');
  return items;
}

/* --------------------------------------------------------------------------------------------- *
 * Wording
 * --------------------------------------------------------------------------------------------- */

const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '').replace(/[,\s]+$/, '') + '…');
const joinList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const sentence = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function templateWording(f) {
  const names = f.categories.map((c) => c.name.toLowerCase());
  const budget = parseBudget(f.keyword);
  const budgetCat = budget && f.categories.find((c) => c.slug === budget.category);
  const topic = budget && budgetCat ? `${budgetCat.name} under ${inr(budget.max)}`
    : f.keyword ? sentence(f.keyword.replace(/\s+/g, ' ')) : sentence(joinList(names.slice(0, 2)) || 'Shop online');
  const cityIn = f.city && !new RegExp(f.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(topic) ? ` in ${f.city}` : '';
  const place = f.city ? ` in ${f.city}` : '';
  const title = clip(`${topic}${cityIn} | ${f.name}`, 62);
  const from = f.categories.filter((c) => c.from != null).slice(0, 2).map((c) => `${c.name.toLowerCase()} from ${inr(c.from)}`);
  const description = clip(budgetCat && budgetCat.from != null
    ? `${budgetCat.name} under ${inr(budget.max)} at ${f.name}${place}. The price of every model is shown, from ${inr(budgetCat.from)}. Visit us or message to check stock.`
    : `${f.name}: ${joinList(names) || 'products'}${place}. ${from.length ? `${sentence(joinList(from))}. ` : ''}Visit us or message to check stock.`, 158);
  const faq = [];
  if (names.length) faq.push({ q: `What do you sell at ${f.name}?`, a: `We sell ${joinList(names)}. The shop page lists everything we stock.` });
  for (const c of f.categories.filter((x) => x.from != null)) faq.push({ q: `What is the price range for ${c.name.toLowerCase()}?`, a: `${c.name} start at ${inr(c.from)} and go up to ${inr(c.to)}.` });
  if (f.address) faq.push({ q: `Where is ${f.name}?`, a: `We are at ${f.address}${f.city ? `, ${f.city}` : ''}. You are welcome to visit and see products before you buy.` });
  if (f.phone) faq.push({ q: 'How can I check if a product is in stock?', a: `Call us on ${f.phone} or message us on WhatsApp and we will confirm.` });
  const pages = {};
  for (const p of f.pages) pages[p.slug] = `Browse ${p.title.replace(/ in .*$/, '').toLowerCase()} at ${f.name}${place}. The price of every product is shown, so you can compare before you visit.`;
  return {
    title,
    description,
    share: { title: clip(`${f.name}${place}`, 70), description: clip(`${sentence(joinList(names))}${place}. See what we stock.`, 150) },
    whatsapp_text: `Hi ${f.name}, I would like to know more about a product.`,
    faq: faq.slice(0, 6),
    pages,
  };
}

const digitsOf = (s) => (String(s).match(/\d[\d,.]*/g) || []).map((n) => n.replace(/[,.]/g, ''));
const plain = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

/** Accepts model output field by field; any field that is missing, the wrong size or carries a number that is not in the facts falls back to the template. */
export function acceptWording(raw, facts, fallback) {
  const allowed = new Set(digitsOf(JSON.stringify(facts)));
  const fell = [];
  const ok = (text, min, max) => text.length >= min && text.length <= max && digitsOf(text).every((n) => allowed.has(n));
  const pick = (name, value, min, max, fb) => {
    const t = plain(value);
    if (ok(t, min, max)) return t;
    fell.push(name);
    return fb;
  };
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = {
    title: pick('title', r.title, 10, 70, fallback.title),
    description: pick('description', r.description, 50, 170, fallback.description),
    share: {
      title: pick('share title', r.share?.title ?? r.share_title, 10, 90, fallback.share.title),
      description: pick('share description', r.share?.description ?? r.share_description, 30, 200, fallback.share.description),
    },
    whatsapp_text: pick('whatsapp text', r.whatsapp_text, 10, 140, fallback.whatsapp_text),
    faq: [],
    pages: {},
  };
  const faq = (Array.isArray(r.faq) ? r.faq : []).map((x) => ({ q: plain(x?.q), a: plain(x?.a) })).filter((x) => ok(x.q, 10, 150) && ok(x.a, 10, 400)).slice(0, 6);
  if (faq.length >= 3) out.faq = faq;
  else { fell.push('faq'); out.faq = fallback.faq; }
  for (const p of facts.pages) {
    const t = plain(r.pages?.[p.slug] ?? r.page_intros?.[p.slug]);
    if (ok(t, 20, 300)) out.pages[p.slug] = t;
    else { fell.push(`page ${p.slug}`); out.pages[p.slug] = fallback.pages[p.slug]; }
  }
  return { wording: out, fellBack: fell };
}

const SYSTEM = 'You write short, plain website copy for a small local shop in India. Use ONLY the facts you are given. Never invent discounts, offers, warranties, awards, years in business, brand names, stock claims or numbers. Simple English, no hype, no emojis. Reply with one JSON object and nothing else.';

export async function aiWording(facts, { ask = llmJson } = {}) {
  const fallback = templateWording(facts);
  if (!llmConfigured() && ask === llmJson) return { wording: fallback, ai: false, fellBack: [], reason: 'AI wording is not set up, so ready-made templates were used.' };
  try {
    const raw = await ask(SYSTEM, JSON.stringify({
      facts,
      write: {
        title: 'search title, 40-62 characters, include the main keyword and the city if given',
        description: 'search description, 120-155 characters, what is sold, where, and a reason to visit or message',
        share_title: 'title for a shared WhatsApp link, up to 70 characters',
        share_description: 'one short sentence, up to 150 characters',
        whatsapp_text: 'first-person message a customer sends to the shop, up to 100 characters',
        faq: 'array of 4 to 6 {q, a}: questions customers ask before buying; answers up to 300 characters using only the facts',
        page_intros: 'object: page slug -> one or two sentences (up to 220 characters) introducing that budget page; the slugs are in facts.pages',
      },
    }));
    const { wording, fellBack } = acceptWording(raw, facts, fallback);
    return { wording, ai: true, fellBack };
  } catch (e) {
    return { wording: fallback, ai: false, fellBack: [], reason: `The AI model was not available (${e.message}), so ready-made templates were used.` };
  }
}

/** Applies an owner's instruction ("make the title shorter") to the wording in a draft. Needs the model. */
export async function reviseWording(changes, instruction, facts, { ask = llmJson } = {}) {
  if (!llmConfigured() && ask === llmJson) throw new ScanError('ai', 'AI is not set up, so changes cannot be requested in words yet. You can edit the text in WordPress instead.');
  const text = plain(instruction).slice(0, 400);
  if (text.length < 3) throw new ScanError('ai', 'Write what you would like changed.');
  const current = {
    title: changes.title, description: changes.description, share: changes.share, whatsapp_text: changes.whatsapp_text,
    faq: changes.faq, page_intros: Object.fromEntries((changes.pages || []).map((p) => [p.slug, p.intro])),
  };
  const raw = await ask(SYSTEM + ' You are editing existing copy. Change only what the owner asks for and return the same JSON shape with all fields.',
    JSON.stringify({ facts, current, owner_request: text }));
  const base = {
    title: changes.title || '', description: changes.description || '', share: changes.share || { title: '', description: '' },
    whatsapp_text: changes.whatsapp_text || '', faq: changes.faq || [],
    pages: Object.fromEntries((changes.pages || []).map((p) => [p.slug, p.intro || ''])),
  };
  const { wording } = acceptWording(raw, facts, base);
  const next = { ...changes };
  if (changes.title) next.title = wording.title;
  if (changes.description) next.description = wording.description;
  if (changes.share) next.share = wording.share;
  if (changes.whatsapp_text) next.whatsapp_text = wording.whatsapp_text;
  if (changes.faq) next.faq = wording.faq;
  if (changes.pages) next.pages = changes.pages.map((p) => ({ ...p, intro: wording.pages[p.slug] ?? p.intro }));
  return next;
}

/** Turns the plan and wording into the exact request the connector accepts. */
export function buildChanges(plan, wording, facts) {
  const on = new Set(plan.filter((i) => i.auto).map((i) => i.id));
  const changes = {};
  if (on.has('title')) changes.title = wording.title;
  if (on.has('description')) changes.description = wording.description;
  if (on.has('share')) changes.share = wording.share;
  for (const k of ['schema', 'call', 'map', 'enquiry_form', 'show_prices']) if (on.has(k)) changes[k] = true;
  if (on.has('whatsapp')) { changes.whatsapp = true; changes.whatsapp_text = wording.whatsapp_text; }
  if (on.has('faq')) changes.faq = wording.faq;
  if (on.has('pages')) changes.pages = facts.pages.map((p) => ({ slug: p.slug, title: p.title, category: p.category, max_price: p.max_price, intro: wording.pages[p.slug] }));
  return changes;
}

/** Plain-language rows for the preview screen. */
export function describeChanges(changes) {
  const rows = [];
  if (changes.title) rows.push(['Search title', changes.title]);
  if (changes.description) rows.push(['Search description', changes.description]);
  if (changes.share) rows.push(['Shared link', [changes.share.title, changes.share.description].filter(Boolean).join(' — ')]);
  if (changes.schema) rows.push(['Business details for Google', 'Name, phone and address added']);
  if (changes.call) rows.push(['Call button', 'Added at the bottom of every page']);
  if (changes.whatsapp) rows.push(['WhatsApp button', `Added. Opens with: “${changes.whatsapp_text || 'Hi, I have an enquiry'}”`]);
  if (changes.map) rows.push(['Map and directions', 'Map on the contact page, directions link on every page']);
  if (changes.enquiry_form) rows.push(['Enquiry form', 'Added to the home and contact pages']);
  if (changes.show_prices) rows.push(['Prices', 'Shown on the shop, product pages and budget pages']);
  if (changes.faq) rows.push(['Questions and answers page', changes.faq.map((x) => x.q).join(' · ')]);
  if (changes.pages) changes.pages.forEach((p) => rows.push(['New page', `${p.title} (/${p.slug}/)`]));
  return rows;
}

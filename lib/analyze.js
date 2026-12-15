// Turns a fetched homepage (plus its contact page and a sample of its links) into a list of
// evidence-backed checks, grouped by how they cost a business enquiries. Pure: no network.
import { parse } from 'node-html-parser';
import { detectOffers } from './offers.js';

export const CATEGORIES = [
  { id: 'reach', title: 'Can customers contact you?', blurb: 'Every visitor who wants to enquire needs a fast, working way to do it.' },
  { id: 'trust', title: 'Do visitors trust it?', blurb: 'Security warnings, broken pages and signs of neglect make people leave.' },
  { id: 'find', title: 'Can customers find you?', blurb: 'Search engines and shared links decide how many people arrive at all.' },
  { id: 'speed', title: 'Is it fast and mobile-ready?', blurb: 'Most local customers browse on a phone, often on mobile data.' },
  { id: 'measure', title: 'Can you measure enquiries?', blurb: 'Without measurement you cannot tell which fixes worked.' },
];

const ANALYTICS = [
  [/googletagmanager\.com\/gtag\/js|google-analytics\.com\/(analytics|ga)\.js|gtag\(\s*['"]config['"]/i, 'Google Analytics'],
  [/googletagmanager\.com\/gtm\.js|['"]GTM-[A-Z0-9]{4,}['"]/i, 'Google Tag Manager'],
  [/connect\.facebook\.net\/[^"']*fbevents\.js|fbq\(\s*['"]init/i, 'Meta Pixel'],
  [/clarity\.ms\/tag/i, 'Microsoft Clarity'],
  [/plausible\.io\/js/i, 'Plausible'],
  [/static\.hotjar\.com|hotjar\.com\/c\/hotjar/i, 'Hotjar'],
  [/\/_vercel\/insights|va\.vercel-scripts\.com/i, 'Vercel Analytics'],
  [/cloudflareinsights\.com\/beacon/i, 'Cloudflare Web Analytics'],
  [/cdn\.segment\.com|analytics\.js\/v1/i, 'Segment'],
];

const FORM_SERVICES = [
  [/formspree\.io/i, 'Formspree'], [/getform\.io/i, 'Getform'], [/formsubmit\.co/i, 'FormSubmit'],
  [/docs\.google\.com\/forms|forms\.gle/i, 'Google Forms'], [/hsforms\.|js\.hsforms|hbspt\.forms/i, 'HubSpot Forms'],
  [/web3forms/i, 'Web3Forms'], [/data-netlify|netlify-honeypot/i, 'Netlify Forms'], [/wpcf7/i, 'Contact Form 7'],
  [/wpforms/i, 'WPForms'], [/emailjs/i, 'EmailJS'], [/tally\.so/i, 'Tally'], [/typeform\.com/i, 'Typeform'],
  [/forms\.zohopublic|zoho\.com\/.*forms/i, 'Zoho Forms'], [/jotform/i, 'Jotform'], [/elementor-form/i, 'Elementor Forms'],
  [/gform_wrapper|gravityforms/i, 'Gravity Forms'], [/wixforms|wix-forms|static\.wixstatic/i, 'Wix Forms'],
  [/squarespace-form|sqs-block-form/i, 'Squarespace Forms'], [/firebase|firestore/i, 'Firebase'],
];

const LOCAL_TYPES = /LocalBusiness|Organization|Store|Restaurant|Dentist|MedicalBusiness|MedicalClinic|Physician|Hospital|LegalService|Attorney|ProfessionalService|HomeAndConstructionBusiness|AutomotiveBusiness|FoodEstablishment|LodgingBusiness|HealthAndBeautyBusiness|SportsActivityLocation|EducationalOrganization|FinancialService|RealEstateAgent|TravelAgency|Corporation/;

const PHONE_RE = /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b|\+\d{1,3}[\s-]?\(?\d{1,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}\b/;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}\b/g;
const MAPS_RE = /google\.[a-z.]+\/maps|maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl|g\.page\//i;
const WHATSAPP_RE = /wa\.me\/|api\.whatsapp\.com\/send|whatsapp:\/\/|web\.whatsapp\.com\/send|wa\.link\//i;
const CONTACT_RE = /contact|enquir|inquir|get[-\s]?in[-\s]?touch|reach[-\s]?us|book[-\s]?(a|an)?[-\s]?(call|appointment|demo)|quote/i;

function visibleText(html) {
  const stripped = String(html || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<template\b[\s\S]*?<\/template>/gi, ' ');
  const root = parse(stripped);
  const body = root.querySelector('body') || root;
  return body.text.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function sameSite(a, b) {
  const strip = (h) => h.replace(/^www\./, '');
  return strip(a.hostname) === strip(b.hostname);
}

/** Finds the contact page and a sample of internal links on the homepage. */
export function discover(html, pageUrl) {
  const base = new URL(pageUrl);
  const root = parse(html || '');
  let contactUrl = null;
  const internal = new Set();
  for (const a of root.querySelectorAll('a[href]')) {
    const href = (a.getAttribute('href') || '').trim();
    if (!href || /^(#|mailto:|tel:|javascript:|data:|sms:|whatsapp:)/i.test(href)) continue;
    let u;
    try { u = new URL(href, base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || !sameSite(u, base)) continue;
    u.hash = '';
    const key = u.toString();
    if (!contactUrl && (CONTACT_RE.test(u.pathname) || CONTACT_RE.test(a.text || ''))) {
      if (u.pathname !== base.pathname || u.search !== base.search) contactUrl = key;
    }
    if (u.pathname !== base.pathname && !/\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|docx?|xlsx?)$/i.test(u.pathname)) internal.add(key);
  }
  return { contactUrl, internalLinks: [...internal].slice(0, 8) };
}

function looksLikeContactForm(form) {
  const fields = form.querySelectorAll('input, textarea, select').filter((f) => {
    const t = (f.getAttribute('type') || 'text').toLowerCase();
    return !['hidden', 'submit', 'button', 'reset', 'image'].includes(t);
  });
  const isSearch = (form.getAttribute('role') || '') === 'search' ||
    (fields.length === 1 && /^(q|s|search|query|keyword)$/i.test(fields[0].getAttribute('name') || ''));
  if (isSearch) return null;
  const hasTextarea = form.querySelectorAll('textarea').length > 0;
  const hasEmailOrTel = fields.some((f) => /email|tel/i.test(f.getAttribute('type') || '') || /email|phone|mobile/i.test(f.getAttribute('name') || ''));
  if (!hasTextarea && !hasEmailOrTel && fields.length < 2) return null;
  return { fields };
}

function formDestination(form, pageHtml, pageUrl) {
  const outer = form.outerHTML || '';
  for (const [re, name] of FORM_SERVICES) if (re.test(outer)) return { ok: true, label: `sends through ${name}` };
  const action = (form.getAttribute('action') || '').trim();
  if (action && !/^(#|javascript:)/i.test(action)) {
    try {
      const u = new URL(action, pageUrl);
      return { ok: true, label: `posts to ${u.host}${u.pathname}`, url: u };
    } catch { /* fall through */ }
  }
  for (const [re, name] of FORM_SERVICES) if (re.test(pageHtml)) return { ok: true, label: `handled by ${name} (script on the page)` };
  return { ok: false, label: 'no destination found in the page; it may rely on JavaScript' };
}

function statusFromCounts(missing, warnAt, failAt) {
  if (missing >= failAt) return 'fail';
  if (missing >= warnAt) return 'warn';
  return 'pass';
}

/**
 * @param {object} s scan inputs gathered by the API route
 */
export function analyzeSite(s) {
  const now = s.now || new Date();
  const page = s.page;
  const html = page.body || '';
  const finalUrl = new URL(page.url);
  const isHttps = finalUrl.protocol === 'https:';
  const root = parse(html);
  const text = visibleText(html);
  const contactHtml = s.contactPage && s.contactPage.status < 400 ? s.contactPage.body || '' : '';
  const allHtml = html + '\n' + contactHtml;
  const allRoot = parse(allHtml);
  const allText = text + ' ' + (contactHtml ? visibleText(contactHtml) : '');
  const headers = page.headers || {};
  const checks = [];
  const add = (c) => checks.push({ weight: 2, effort: '', ...c });

  const scriptCount = root.querySelectorAll('script').length;
  const jsRendered = text.length < 150 && scriptCount > 0;

  // ---------------------------------------------------------------- reach
  const forms = [];
  for (const [doc, where, srcHtml, srcUrl] of [[root, 'homepage', html, page.url], [contactHtml ? parse(contactHtml) : null, 'contact page', contactHtml, s.contactPage?.url]]) {
    if (!doc) continue;
    for (const f of doc.querySelectorAll('form')) {
      const cf = looksLikeContactForm(f);
      if (cf) forms.push({ form: f, fields: cf.fields, where, dest: formDestination(f, srcHtml, srcUrl) });
    }
  }
  const bestForm = forms.find((f) => f.dest.ok) || forms[0];
  if (!forms.length) {
    add({ id: 'contact_form', category: 'reach', weight: 3, status: jsRendered ? 'warn' : 'fail', unknown: jsRendered || undefined,
      title: 'No enquiry form found',
      evidence: jsRendered ? 'No form in the page HTML; the page is built by JavaScript, so a form may appear later.' : `Checked the homepage${s.contactPage ? ' and the contact page' : ''}: no form with a message, email or phone field.`,
      why: 'Visitors who are not ready to call still want to ask a question. Without a form, many simply leave.',
      fix: 'Add a short enquiry form (name, phone, message) on the homepage and the contact page.', effort: '30 min' });
  } else {
    add({ id: 'contact_form', category: 'reach', weight: 3, status: bestForm.dest.ok ? 'pass' : 'warn',
      title: bestForm.dest.ok ? 'Enquiry form found' : 'Enquiry form found, but where it sends is unclear',
      evidence: `Form on the ${bestForm.where}: ${bestForm.dest.label}.`,
      why: bestForm.dest.ok ? 'A working form captures people who will not call.' : 'A form that posts nowhere looks fine but loses every enquiry silently.',
      fix: bestForm.dest.ok ? 'Send yourself a test enquiry once a month to be sure it still arrives.' : 'Submit a test enquiry yourself right now and confirm it reaches your inbox or WhatsApp.',
      effort: '5 min' });

    const insecure = forms.find((f) => isHttps && f.dest.url && f.dest.url.protocol === 'http:');
    const getWithPersonal = forms.find((f) => (f.form.getAttribute('method') || 'get').toLowerCase() === 'get' && !f.dest.label.startsWith('sends through') && f.dest.url &&
      f.fields.some((x) => /email|tel/i.test(x.getAttribute('type') || '') || /email|phone|mobile/i.test(x.getAttribute('name') || '')));
    if (insecure || getWithPersonal) {
      add({ id: 'form_security', category: 'trust', weight: 2, status: insecure ? 'fail' : 'warn',
        title: insecure ? 'Form sends customer details without encryption' : 'Form puts customer details in the web address',
        evidence: insecure ? `The form posts to ${insecure.dest.url.origin} over plain http.` : 'The form uses method GET, so phone numbers and emails end up in the URL and in server logs.',
        why: 'Customer details can be read or leaked, and browsers may warn people before they submit.',
        fix: insecure ? 'Point the form at an https address.' : 'Change the form to method="post".', effort: '10 min' });
    }

    const n = bestForm.fields.length;
    add({ id: 'form_length', category: 'reach', weight: 1, status: n > 7 ? 'warn' : 'pass',
      title: n > 7 ? `Enquiry form asks for ${n} fields` : `Enquiry form is short (${n} field${n === 1 ? '' : 's'})`,
      evidence: `${n} fields to fill in on the ${bestForm.where} form.`,
      why: 'Every extra field gives people a reason to stop half way.',
      fix: n > 7 ? 'Keep name, phone and message. Ask everything else on the call.' : 'Keep it this short.', effort: n > 7 ? '15 min' : '' });
  }

  const telLinks = allRoot.querySelectorAll('a[href^="tel:"]');
  const phoneInText = allText.match(PHONE_RE);
  add({ id: 'click_to_call', category: 'reach', weight: 2,
    status: telLinks.length ? 'pass' : 'fail',
    title: telLinks.length ? 'Phone number is tap-to-call' : phoneInText ? 'Phone number is not tap-to-call' : 'No phone number found',
    evidence: telLinks.length ? `${telLinks.length} tap-to-call link${telLinks.length > 1 ? 's' : ''}, e.g. ${telLinks[0].getAttribute('href')}.`
      : phoneInText ? `Found “${phoneInText[0].trim()}” as plain text, not as a tel: link.` : 'No phone number on the homepage or contact page.',
    why: 'On a phone, people tap to call. If they have to copy a number by hand, many give up.',
    fix: telLinks.length ? 'Keep the number visible in the header on mobile.'
      : phoneInText ? 'Wrap the number in <a href="tel:+91XXXXXXXXXX"> so one tap starts a call.'
      : 'Add your phone number to the header and footer as a tap-to-call link (<a href="tel:+91XXXXXXXXXX">).',
    effort: telLinks.length ? '' : '5 min' });

  const hasWhatsApp = WHATSAPP_RE.test(allHtml);
  add({ id: 'whatsapp', category: 'reach', weight: 2, status: hasWhatsApp ? 'pass' : 'warn',
    title: hasWhatsApp ? 'WhatsApp chat link found' : 'No WhatsApp chat link',
    evidence: hasWhatsApp ? 'A wa.me / WhatsApp link is on the page.' : 'No wa.me or WhatsApp link on the homepage or contact page.',
    why: 'In India many customers prefer a WhatsApp message to a call or a form.',
    fix: hasWhatsApp ? 'Pre-fill the message (wa.me/91XXXXXXXXXX?text=…) so customers only press send.' : 'Add a WhatsApp button: https://wa.me/91XXXXXXXXXX?text=Hi%2C%20I%20have%20an%20enquiry',
    effort: hasWhatsApp ? '' : '10 min' });

  if (s.contactPage) {
    const broken = s.contactPage.status >= 400 || s.contactPage.error;
    add({ id: 'contact_page', category: 'reach', weight: 2, status: broken ? 'fail' : 'pass',
      title: broken ? 'The contact page is broken' : 'Contact page works',
      evidence: broken ? `${s.contactPage.url} returned ${s.contactPage.error || 'HTTP ' + s.contactPage.status}.` : `${s.contactPage.url} loads (HTTP ${s.contactPage.status}).`,
      why: 'The contact page is where your warmest visitors go. If it is broken, they are gone.',
      fix: broken ? 'Fix or redirect the contact link today.' : '', effort: broken ? '15 min' : '' });
  } else {
    add({ id: 'contact_page', category: 'reach', weight: 2, status: forms.length || telLinks.length ? 'pass' : 'warn',
      title: forms.length || telLinks.length ? 'Contact options are on the homepage' : 'No contact page linked',
      evidence: 'No link to a contact page from the homepage.',
      why: 'People look for “Contact” in the menu. If it is missing they assume you are hard to reach.',
      fix: forms.length || telLinks.length ? 'Consider a “Contact” item in the menu too.' : 'Add a “Contact” link to the menu with phone, WhatsApp, address and a form.',
      effort: forms.length || telLinks.length ? '' : '30 min' });
  }

  const hasMap = MAPS_RE.test(allHtml);
  add({ id: 'map', category: 'reach', weight: 1, status: hasMap ? 'pass' : 'warn',
    title: hasMap ? 'Directions link found' : 'No map or directions link',
    evidence: hasMap ? 'A Google Maps link or embed is on the page.' : 'No Google Maps link or embed found.',
    why: 'Walk-in and local customers want directions in one tap.',
    fix: hasMap ? '' : 'Add your Google Maps business link next to the address.', effort: hasMap ? '' : '5 min' });

  const plainEmails = [...new Set((allText.match(EMAIL_RE) || []).filter((e) => !/\.(png|jpe?g|webp|svg|gif)$/i.test(e)))];
  if (plainEmails.length) {
    add({ id: 'email_exposed', category: 'trust', weight: 1, status: 'warn',
      title: 'Email address shown as plain text',
      evidence: `Visible on the page: ${plainEmails.slice(0, 3).join(', ')}.`,
      why: 'Spam bots collect plain-text addresses, which buries real enquiries under junk mail.',
      fix: 'Keep the form as the main way in, and show the address as a mailto link with a role address (e.g. hello@).', effort: '10 min' });
  }

  // ---------------------------------------------------------------- trust
  if (s.tlsError) {
    add({ id: 'https', category: 'trust', weight: 3, status: 'fail', title: 'Browsers show a security warning',
      evidence: `The certificate check failed (${s.tlsError}).`,
      why: 'A full-page “Your connection is not private” warning stops almost every visitor.',
      fix: 'Renew or reinstall the SSL certificate (most hosts do this free with Let’s Encrypt).', effort: '30 min' });
  } else {
    add({ id: 'https', category: 'trust', weight: 3, status: isHttps ? 'pass' : 'fail',
      title: isHttps ? 'Site uses HTTPS' : 'Site is marked “Not secure”',
      evidence: `Final address: ${finalUrl.origin}`,
      why: 'Chrome labels http pages “Not secure”, right next to your name.',
      fix: isHttps ? '' : 'Turn on HTTPS at your host and redirect http to https.', effort: isHttps ? '' : '30 min' });
  }
  if (s.httpUpgrade && s.httpUpgrade.checked) {
    add({ id: 'http_redirect', category: 'trust', weight: 2, status: s.httpUpgrade.redirectsToHttps ? 'pass' : 'warn',
      title: s.httpUpgrade.redirectsToHttps ? 'http:// visitors are sent to the secure site' : 'http:// version is not redirected to https',
      evidence: s.httpUpgrade.redirectsToHttps ? `http://${finalUrl.host}/ redirects to https.` : `http://${finalUrl.host}/ ended at ${s.httpUpgrade.finalUrl || 'an error'}.`,
      why: 'Old links and typed addresses can land people on the “Not secure” version.',
      fix: s.httpUpgrade.redirectsToHttps ? '' : 'Add a permanent (301) redirect from http to https.', effort: s.httpUpgrade.redirectsToHttps ? '' : '10 min' });
  }
  if (isHttps) {
    const mixed = [];
    for (const el of root.querySelectorAll('img[src], script[src], iframe[src], link[rel~="stylesheet"][href], source[src], video[src], audio[src]')) {
      const v = el.getAttribute('src') || el.getAttribute('href') || '';
      if (/^http:\/\//i.test(v)) mixed.push(v);
    }
    add({ id: 'mixed_content', category: 'trust', weight: 2, status: mixed.length ? 'warn' : 'pass',
      title: mixed.length ? `${mixed.length} insecure resource${mixed.length > 1 ? 's' : ''} on a secure page` : 'No insecure resources',
      evidence: mixed.length ? mixed.slice(0, 3).join(', ') : 'Every image, script and frame loads over https.',
      why: 'Browsers block or flag http content on https pages: images go missing and the padlock disappears.',
      fix: mixed.length ? 'Change those addresses to https://.' : '', effort: mixed.length ? '15 min' : '' });
  }

  const h = (k) => headers[k.toLowerCase()];
  const csp = String(h('content-security-policy') || '');
  const missingHeaders = [
    ['Strict-Transport-Security', isHttps && !h('strict-transport-security')],
    ['X-Content-Type-Options', !h('x-content-type-options')],
    ['X-Frame-Options or CSP frame-ancestors', !h('x-frame-options') && !/frame-ancestors/i.test(csp)],
    ['Referrer-Policy', !h('referrer-policy')],
  ].filter(([, missing]) => missing).map(([n]) => n);
  add({ id: 'security_headers', category: 'trust', weight: 1, status: statusFromCounts(missingHeaders.length, 1, 3),
    title: missingHeaders.length ? `${missingHeaders.length} basic security header${missingHeaders.length > 1 ? 's' : ''} missing` : 'Basic security headers in place',
    evidence: missingHeaders.length ? `Missing: ${missingHeaders.join(', ')}.` : 'HSTS, nosniff, framing protection and referrer policy are all set.',
    why: 'These protect visitors from clickjacking and downgrade attacks, and are a quick sign of a well-kept site.',
    fix: missingHeaders.length ? 'Add them in your host’s settings (Vercel/Netlify headers file, .htaccess or Cloudflare).' : '', effort: missingHeaders.length ? '20 min' : '' });

  const leaks = [];
  const server = String(h('server') || '');
  if (/\d/.test(server)) leaks.push(`Server: ${server}`);
  if (h('x-powered-by')) leaks.push(`X-Powered-By: ${h('x-powered-by')}`);
  const gen = root.querySelector('meta[name="generator"]')?.getAttribute('content') || '';
  if (/\d/.test(gen)) leaks.push(`generator: ${gen}`);
  add({ id: 'version_leak', category: 'trust', weight: 1, status: leaks.length ? 'warn' : 'pass',
    title: leaks.length ? 'Site advertises its software versions' : 'Software versions are not advertised',
    evidence: leaks.length ? leaks.join(' · ') : 'No version numbers in the Server, X-Powered-By or generator fields.',
    why: 'Attackers scan for sites running known-vulnerable versions. A hacked site loses every customer’s trust.',
    fix: leaks.length ? 'Hide version numbers in the server config and keep the software updated.' : '', effort: leaks.length ? '15 min' : '' });

  const yearMatch = text.match(/(?:©|&copy;|\(c\)|copyright)\s*(?:\d{4}\s*[-–]\s*)?((?:19|20)\d{2})/i);
  if (yearMatch) {
    const y = Number(yearMatch[1]);
    const stale = y < now.getFullYear() - 1;
    add({ id: 'freshness', category: 'trust', weight: 1, status: stale ? 'warn' : 'pass',
      title: stale ? `Footer says © ${y}` : 'Footer year is current',
      evidence: `Copyright year on the page: ${y}.`,
      why: 'An old year makes visitors wonder whether the business is still open.',
      fix: stale ? 'Update the year (or set it automatically) and refresh one piece of content.' : '', effort: stale ? '5 min' : '' });
  }

  if (s.links && s.links.length) {
    const bad = s.links.filter((l) => l.error || l.status >= 400);
    add({ id: 'broken_links', category: 'trust', weight: 2, status: bad.length ? 'fail' : 'pass',
      title: bad.length ? `${bad.length} of ${s.links.length} checked links are broken` : `All ${s.links.length} checked links work`,
      evidence: bad.length ? bad.slice(0, 4).map((l) => `${new URL(l.url).pathname} (${l.error || l.status})`).join(', ') : 'Sampled internal links from the homepage menu and body.',
      why: 'A dead link mid-way through someone’s decision ends the visit.',
      fix: bad.length ? 'Fix or redirect each broken link.' : '', effort: bad.length ? '20 min' : '' });
  }

  // ---------------------------------------------------------------- find
  const robots = (root.querySelector('meta[name="robots"]')?.getAttribute('content') || '') + ' ' + String(h('x-robots-tag') || '');
  const noindex = /noindex/i.test(robots);
  add({ id: 'indexable', category: 'find', weight: 3, status: noindex ? 'fail' : 'pass',
    title: noindex ? 'The page tells Google not to list it' : 'Google is allowed to list the page',
    evidence: noindex ? `Found “${robots.trim()}”.` : 'No noindex instruction.',
    why: 'A leftover “noindex” from development hides the whole business from search.',
    fix: noindex ? 'Remove the noindex tag or header now.' : '', effort: noindex ? '5 min' : '' });

  const title = (root.querySelector('title')?.text || '').trim();
  add({ id: 'title', category: 'find', weight: 2,
    status: !title ? 'fail' : title.length < 10 || title.length > 70 ? 'warn' : 'pass',
    title: !title ? 'Page has no title' : title.length > 70 ? 'Page title is too long for Google' : title.length < 10 ? 'Page title is too short' : 'Page title is a good length',
    evidence: title ? `“${title}” (${title.length} characters)` : 'No <title> tag.',
    why: 'The title is the blue headline in Google results: it decides who clicks.',
    fix: !title || title.length < 10 || title.length > 70 ? 'Write “What you do in City | Business name”, under 60 characters.' : '', effort: '5 min' });

  const desc = (root.querySelector('meta[name="description"]')?.getAttribute('content') || '').trim();
  add({ id: 'description', category: 'find', weight: 1,
    status: !desc ? 'warn' : desc.length < 50 || desc.length > 170 ? 'warn' : 'pass',
    title: !desc ? 'No search description' : desc.length < 50 || desc.length > 170 ? 'Search description needs a rewrite' : 'Search description is set',
    evidence: desc ? `“${desc.slice(0, 160)}${desc.length > 160 ? '…' : ''}” (${desc.length} characters)` : 'No meta description.',
    why: 'Without one, Google picks random text from the page for your listing.',
    fix: !desc || desc.length < 50 || desc.length > 170 ? 'Write 1–2 sentences (120–155 characters) with your service, area and a reason to call.' : '', effort: '10 min' });

  const ogTitle = root.querySelector('meta[property="og:title"]');
  const ogImage = root.querySelector('meta[property="og:image"]');
  add({ id: 'share_preview', category: 'find', weight: 2, status: ogTitle && ogImage ? 'pass' : ogTitle || ogImage ? 'warn' : 'fail',
    title: ogTitle && ogImage ? 'Shared links show a preview' : 'Links shared on WhatsApp show no proper preview',
    evidence: `og:title ${ogTitle ? 'set' : 'missing'} · og:image ${ogImage ? 'set' : 'missing'}.`,
    why: 'Word of mouth now travels as WhatsApp links. A link with no image or title gets ignored.',
    fix: ogTitle && ogImage ? '' : 'Add og:title, og:description and og:image (1200×630) tags.', effort: ogTitle && ogImage ? '' : '15 min' });

  let schemaType = null;
  for (const sc of root.querySelectorAll('script[type="application/ld+json"]')) {
    const m = (sc.text || sc.innerHTML || '').match(new RegExp(`"@type"\\s*:\\s*\\[?\\s*"(${LOCAL_TYPES.source})"`));
    if (m) { schemaType = m[1]; break; }
  }
  add({ id: 'local_schema', category: 'find', weight: 1, status: schemaType ? 'pass' : 'warn',
    title: schemaType ? `Business details marked up (${schemaType})` : 'No business details for Google (schema)',
    evidence: schemaType ? `JSON-LD with @type ${schemaType}.` : 'No LocalBusiness / Organization structured data.',
    why: 'Structured data helps Google show your hours, phone and address directly in results.',
    fix: schemaType ? '' : 'Add LocalBusiness JSON-LD with name, address, phone, hours and map link.', effort: schemaType ? '' : '20 min' });

  const h1s = root.querySelectorAll('h1');
  add({ id: 'h1', category: 'find', weight: 1, status: h1s.length ? 'pass' : 'warn',
    title: h1s.length ? 'Page has a main heading' : 'No main heading (H1)',
    evidence: h1s.length ? `“${h1s[0].text.trim().slice(0, 80)}”` : 'No <h1> on the page.',
    why: 'The main heading tells people and search engines what you do within a second.',
    fix: h1s.length ? '' : 'Add one H1 that says what you do and where.', effort: h1s.length ? '' : '5 min' });

  if (jsRendered) {
    add({ id: 'js_only', category: 'find', weight: 2, status: 'warn',
      title: 'Page content only appears after JavaScript runs',
      evidence: `The HTML contains ${text.length} characters of readable text and ${scriptCount} script${scriptCount === 1 ? '' : 's'}.`,
      why: 'Link previews and some search crawlers read the raw HTML and see an almost empty page.',
      fix: 'Pre-render the main pages (static generation) or put the key text and contact details in the HTML.', effort: '1–2 hrs' });
  }

  // ---------------------------------------------------------------- speed
  const viewport = root.querySelector('meta[name="viewport"]')?.getAttribute('content') || '';
  const mobileOk = /width\s*=\s*device-width/i.test(viewport);
  add({ id: 'viewport', category: 'speed', weight: 3, status: mobileOk ? 'pass' : 'fail',
    title: mobileOk ? 'Page is set up for phones' : 'Page is not set up for phones',
    evidence: viewport ? `viewport: “${viewport}”` : 'No viewport meta tag.',
    why: 'Without it, phones show a tiny desktop page that people have to pinch and zoom.',
    fix: mobileOk ? '' : 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> and check the layout on a phone.', effort: mobileOk ? '' : '1 hr' });

  const ttfb = page.ttfbMs;
  add({ id: 'response_time', category: 'speed', weight: 2, status: ttfb < 800 ? 'pass' : ttfb < 1800 ? 'warn' : 'fail',
    title: ttfb < 800 ? 'Server responds quickly' : ttfb < 1800 ? 'Server is slow to respond' : 'Server is very slow to respond',
    evidence: `First byte after ${ttfb} ms (one measurement from our server, not from your city).`,
    why: 'Every extra second before anything appears loses impatient mobile visitors.',
    fix: ttfb < 800 ? '' : 'Turn on page caching or a CDN (Cloudflare is free), or move to a faster host.', effort: ttfb < 800 ? '' : '1 hr' });

  const kb = Math.round(page.bytes / 1024);
  const heavy = page.bytes > 600_000 || scriptCount > 35;
  add({ id: 'page_weight', category: 'speed', weight: 1, status: heavy ? 'warn' : 'pass',
    title: heavy ? 'Homepage is heavy' : 'Homepage HTML is lean',
    evidence: `${kb} KB of HTML${page.truncated ? ' (stopped reading at the limit)' : ''}, ${scriptCount} script tag${scriptCount === 1 ? '' : 's'}.`,
    why: 'Heavy pages load slowly on mobile data and drain prepaid packs.',
    fix: heavy ? 'Remove unused plugins and scripts; compress images.' : '', effort: heavy ? '1 hr' : '' });

  const imgs = root.querySelectorAll('img');
  if (imgs.length) {
    const noAlt = imgs.filter((i) => i.getAttribute('alt') === undefined || i.getAttribute('alt') === null).length;
    const share = noAlt / imgs.length;
    add({ id: 'image_alt', category: 'speed', weight: 1, status: share > 0.3 ? 'warn' : 'pass',
      title: share > 0.3 ? `${noAlt} of ${imgs.length} images have no description` : 'Images are described',
      evidence: `${imgs.length - noAlt} of ${imgs.length} images have alt text.`,
      why: 'Descriptions help Google Images send visitors and help people using screen readers.',
      fix: share > 0.3 ? 'Add short alt text, e.g. “Interior of our Anna Nagar showroom”.' : '', effort: share > 0.3 ? '15 min' : '' });
  }

  // ---------------------------------------------------------------- measure
  const found = ANALYTICS.filter(([re]) => re.test(html)).map(([, n]) => n);
  add({ id: 'analytics', category: 'measure', weight: 2, status: found.length ? 'pass' : 'warn',
    title: found.length ? `Visits are measured (${found.join(', ')})` : 'No visitor measurement found',
    evidence: found.length ? `Detected: ${found.join(', ')}.` : 'No analytics script in the page HTML.',
    why: 'Without numbers you cannot tell how many visitors become enquiries, or whether a fix worked.',
    fix: found.length ? 'Track form submits, WhatsApp taps and call taps as conversions.' : 'Add a free analytics tool (Google Analytics 4 or Microsoft Clarity) and track enquiry clicks.',
    effort: found.length ? '30 min' : '20 min' });

  // A page built by JavaScript hides its content from the raw HTML. Do not claim that content-based
  // items are missing when we simply could not see them: downgrade those fails to warnings and say why.
  if (jsRendered) {
    const contentBased = new Set(['click_to_call', 'whatsapp', 'map', 'contact_page', 'h1', 'freshness']);
    for (const c of checks) {
      if (contentBased.has(c.id) && c.status !== 'pass') {
        c.status = 'warn';
        c.unknown = true; // we could not see it: comparisons leave this check out for everyone
        c.title = c.title.replace(/^No /, 'Could not find ').replace(/is not tap-to-call/, 'may not be tap-to-call');
        c.evidence = 'Not in the page HTML (the content is built by JavaScript, so it may still appear in a browser). ' + c.evidence;
      }
    }
  }

  // ---------------------------------------------------------------- score
  const scored = checks.filter((c) => c.status !== 'info');
  const total = scored.reduce((a, c) => a + c.weight, 0);
  const got = scored.reduce((a, c) => a + c.weight * (c.status === 'pass' ? 1 : c.status === 'warn' ? 0.5 : 0), 0);
  const score = total ? Math.round((got / total) * 100) : 0;
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';

  const categories = CATEGORIES.map((c) => {
    const list = checks.filter((x) => x.category === c.id);
    const t = list.reduce((a, x) => a + x.weight, 0);
    const g = list.reduce((a, x) => a + x.weight * (x.status === 'pass' ? 1 : x.status === 'warn' ? 0.5 : 0), 0);
    return { ...c, score: t ? Math.round((g / t) * 100) : null, issues: list.filter((x) => x.status !== 'pass').length };
  });

  const rank = { fail: 0, warn: 1, pass: 2, info: 3 };
  const issues = checks.filter((c) => c.status === 'fail' || c.status === 'warn')
    .sort((a, b) => rank[a.status] - rank[b.status] || b.weight - a.weight);

  return {
    url: page.url,
    inputUrl: s.inputUrl,
    scannedAt: now.toISOString(),
    title,
    score,
    grade,
    counts: {
      fail: checks.filter((c) => c.status === 'fail').length,
      warn: checks.filter((c) => c.status === 'warn').length,
      pass: checks.filter((c) => c.status === 'pass').length,
    },
    categories,
    checks,
    topFixes: issues.slice(0, 3).map((c) => c.id),
    offers: detectOffers({
      html: allHtml,
      text: allText,
      links: allRoot.querySelectorAll('a').map((a) => `${a.text.replace(/\s+/g, ' ').trim().slice(0, 60)} ${(a.getAttribute('href') || '').slice(0, 120)}`),
      hidden: jsRendered,
    }),
    meta: {
      ttfbMs: page.ttfbMs,
      totalMs: page.totalMs,
      htmlKb: kb,
      redirects: page.chain ? page.chain.length - 1 : 0,
      contactPage: s.contactPage ? s.contactPage.url : null,
      linksChecked: s.links ? s.links.length : 0,
      jsRendered,
    },
  };
}

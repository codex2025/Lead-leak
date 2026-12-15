// Finds competitor websites for a keyword from Google results (through the Serper API) and reports
// where the user's own site appears. Directories, social networks, marketplaces, news and government
// sites are not competitors, so they are skipped.
import { ScanError, normaliseInput } from './safeFetch.js';

const ENDPOINT = 'https://google.serper.dev/search';
export const PAGES = 2; // about the first 20 results; each page costs one Serper credit

// Matched against the host and its parent domains (so "in.pinterest.com" matches "pinterest.com").
const NOT_COMPETITORS = [
  'justdial.com', 'sulekha.com', 'indiamart.com', 'tradeindia.com', 'exportersindia.com', 'yellowpages.com', 'yelp.com',
  'tripadvisor.com', 'tripadvisor.in', 'zomato.com', 'swiggy.com', 'practo.com', 'lybrate.com', 'urbancompany.com',
  'shiksha.com', 'collegedunia.com', 'careers360.com', 'getmyuni.com', 'magicbricks.com', '99acres.com', 'housing.com',
  'nobroker.in', 'cardekho.com', 'carwale.com', 'cartrade.com', 'wedmegood.com', 'weddingwire.in', 'clutch.co', 'goodfirms.co',
  'facebook.com', 'instagram.com', 'youtube.com', 'twitter.com', 'x.com', 'linkedin.com', 'pinterest.com', 'reddit.com',
  'quora.com', 'medium.com', 'blogspot.com', 'wikipedia.org', 'google.com', 'google.co.in',
  'amazon.in', 'amazon.com', 'flipkart.com', 'meesho.com', 'snapdeal.com', 'olx.in', 'ebay.com', 'etsy.com',
  'timesofindia.indiatimes.com', 'indiatimes.com', 'thehindu.com', 'hindustantimes.com', 'ndtv.com', 'indianexpress.com',
  'naukri.com', 'indeed.com', 'glassdoor.co.in', 'glassdoor.com', 'mouthshut.com', 'trustpilot.com',
  'servicebazzar.com', 'idbf.in', 'grotal.com', 'asklaila.com',
];
// Page titles that list many businesses rather than being one.
const LISTICLE = /^\s*(the\s+)?(top|best)\s+\d+\b|\b\d+\s+best\b|reviews?\s*(&|and)\s*contact details/i;

export const bareHost = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, '');

export function isNotCompetitor(host) {
  if (/\.(gov|nic)(\.[a-z]{2})?$/.test(host)) return true;
  return NOT_COMPETITORS.some((d) => host === d || host.endsWith('.' + d));
}

export function cleanKeyword(keyword, city = '') {
  const k = String(keyword || '').replace(/\s+/g, ' ').trim();
  if (k.length < 3) throw new ScanError('bad_url', 'Enter the words customers would search, for example “gold jewellery shop”.');
  if (k.length > 100) throw new ScanError('bad_url', 'Keep the search words under 100 characters.');
  const c = String(city || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return c && !k.toLowerCase().includes(c.toLowerCase()) ? `${k} ${c}` : k;
}

/** Calls Serper and returns organic results in Google's order: [{ link, title }]. */
export async function serperSearch(query, { apiKey, gl = 'in', hl = 'en', fetchImpl = fetch } = {}) {
  if (!apiKey) throw new ScanError('search_not_configured', 'Automatic competitor search is not set up yet. Add competitor websites yourself.');
  const pages = await Promise.all(Array.from({ length: PAGES }, async (_, i) => {
    let res;
    try {
      res = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: query, gl, hl, page: i + 1 }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ScanError('search_failed', 'The search service could not be reached. Try again, or add competitors yourself.');
    }
    if (!res.ok) throw new ScanError('search_failed', 'The search service refused the request. Add competitors yourself for now.', res.status);
    return (await res.json()).organic || [];
  }));
  return pages.flat().map((r) => ({ link: r.link, title: r.title || '' }));
}

/**
 * Turns ordered search results into competitor candidates and the user's own position.
 * @returns {{ yourPosition: number|null, resultsChecked: number, candidates: object[] }}
 */
export function pickCompetitors(results, clientUrl, max = 12) {
  const me = bareHost(normaliseInput(clientUrl));
  const seen = new Set();
  const candidates = [];
  let yourPosition = null;
  results.forEach((r, i) => {
    let host;
    try { host = bareHost(normaliseInput(r.link)); } catch { return; }
    if (host === me || host.endsWith('.' + me) || me.endsWith('.' + host)) { yourPosition ??= i + 1; return; }
    if (seen.has(host) || isNotCompetitor(host) || LISTICLE.test(r.title)) return;
    seen.add(host);
    if (candidates.length < max) candidates.push({ host, url: `https://${new URL(r.link).hostname}/`, title: String(r.title).slice(0, 120), position: i + 1 });
  });
  return { yourPosition, resultsChecked: results.length, candidates };
}

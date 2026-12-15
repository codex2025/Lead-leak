// What a website offers its visitors, detected from the homepage and contact page (text and link
// labels). These are shown as "they have / you don't"; they are not part of the score.

export const OFFERS = [
  { id: 'booking', label: 'Online booking or appointment', link: /book(ing)?\b|appointment|test[-\s]?drive|reserv|schedule[-\s]?(a)?[-\s]?(call|visit|demo)/i, html: /calendly\.com|cal\.com\/|setmore\.com|simplybook|zcal\.co/i },
  { id: 'chat', label: 'Live chat', html: /tawk\.to|widget\.intercom\.io|client\.crisp\.chat|salesiq\.zoho|wchat\.freshchat|js\.hs-scripts\.com|js\.driftt\.com|wati\.io|static\.zdassets\.com/i },
  { id: 'prices', label: 'Prices shown', link: /\bpric(e|es|ing)\b|\brate card\b|\bfees?\b|\bplans\b|\btariff/i, text: /(₹|\brs\.?\s?|\binr\s?|\$|£|\baed\s?)\s?\d[\d,]{2,}/i },
  { id: 'reviews', label: 'Customer reviews or testimonials', link: /testimonial|reviews?\b/i, text: /testimonial|what (our )?(customers|clients|patients|students|parents) say|customer reviews|google reviews|rated \d(\.\d)? (out of|stars)/i, html: /"aggregateRating"|trustpilot\.com|elfsight\.com/i },
  { id: 'shop', label: 'Online shop or cart', link: /add to cart|\bcart\b|\bshop now\b|\bbuy (now|online)\b|checkout/i, html: /woocommerce|cdn\.shopify\.com|razorpay\.com\/v1\/checkout/i },
  { id: 'services', label: 'Services or products page', link: /\bservices\b|\bproducts\b|\bcourses\b|\bcollections?\b|\bmenu\b|\btreatments\b|\bprojects\b|\bmodels\b/i },
  { id: 'gallery', label: 'Photo gallery or portfolio', link: /gallery|portfolio|our work|lookbook|photos/i },
  { id: 'about', label: 'About us page', link: /\babout\b|who we are|our story/i },
  { id: 'blog', label: 'Blog or articles', link: /\bblog\b|\barticles\b|\bnews\b|\binsights\b/i },
  { id: 'faq', label: 'Common questions (FAQ)', link: /\bfaqs?\b|frequently asked/i, text: /frequently asked questions/i },
  { id: 'social', label: 'Social media links', html: /(facebook|instagram|youtube|linkedin)\.com\/[A-Za-z0-9._@-]{2,}/i },
  { id: 'privacy', label: 'Privacy policy', link: /privacy/i },
];

/**
 * @param {{ html: string, text: string, links: string[], hidden: boolean }} page
 *        links are "label href" strings; hidden means the page is built by JavaScript.
 * @returns {Record<string, boolean|null>} true found, false not found, null could not check
 */
export function detectOffers({ html, text, links, hidden }) {
  return Object.fromEntries(OFFERS.map((o) => {
    const found = (o.html && o.html.test(html)) || (o.text && o.text.test(text)) || (o.link && links.some((l) => o.link.test(l)));
    return [o.id, found ? true : hidden ? null : false];
  }));
}

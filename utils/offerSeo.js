const { toSlug } = require('./slugify');

const TITLE_MAX = 60;
const META_MAX = 160;
const META_MIN = 110;

const clip = (text, max) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : cut.length).replace(/[,;:.\- ]+$/, '')}…`;
};

const baseSlugFor = (name) => `${toSlug(name) || 'offer'}-affiliate-program`;

const defaultFocusKeyword = (offer) => `${String(offer.name || '').trim()} affiliate program`;

const defaultSeoTitle = (offer) => {
  const name = String(offer.name || '').trim();
  const full = `${name} Affiliate Program: Payout, Terms & How to Join`;
  if (full.length <= TITLE_MAX) return full;
  const mid = `${name} Affiliate Program: Payout & How to Join`;
  if (mid.length <= TITLE_MAX) return mid;
  return clip(`${name} Affiliate Program`, TITLE_MAX);
};

const defaultMetaDescription = (offer) => {
  const name = String(offer.name || '').trim();
  const facts = [offer.model, offer.payout && offer.payout !== 'See network terms' ? offer.payout : '', offer.country]
    .filter(Boolean)
    .join(' · ');
  const lead = `Join the ${name} affiliate program on Nextag Media.`;
  const body = offer.description ? ` ${offer.description}` : '';
  const tail = facts ? ` ${facts}.` : '';
  const text = `${lead}${tail}${body}`;
  return clip(text.length >= META_MIN ? text : `${text} See payout, traffic rules, tracking and FAQs.`, META_MAX);
};

// Fills only the SEO fields that are empty, so an admin's hand-written values always win.
const withSeoDefaults = (offer) => ({
  focusKeyword: offer.focusKeyword || defaultFocusKeyword(offer),
  seoTitle: offer.seoTitle || defaultSeoTitle(offer),
  metaDescription: offer.metaDescription || defaultMetaDescription(offer),
});

module.exports = { baseSlugFor, withSeoDefaults, defaultSeoTitle, defaultMetaDescription, defaultFocusKeyword, clip, TITLE_MAX, META_MAX };

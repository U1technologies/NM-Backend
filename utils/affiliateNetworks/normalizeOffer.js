const { stripHtml, truncate, safeHttpsUrl } = require('./sanitize');
const { mapCategory } = require('./categoryMap');

const MODELS = ['CPA', 'CPL', 'CPS', 'CPI', 'CPR', 'Rev Share'];
const PLATFORMS = ['App', 'Web', 'App + Web'];
const SHORT_DESCRIPTION_MAX = 220;
const ABOUT_MAX = 2000;

// A payout written as a percentage is a revenue share; anything else defaults to CPA.
const inferModel = (item) => {
  if (MODELS.includes(item.model)) return item.model;
  return /%/.test(item.payout || '') ? 'Rev Share' : 'CPA';
};

// Turns one network item (see utils/affiliateNetworks/index.js) into the Offer fields that the
// network is allowed to own. Never sets rating, review counts, FAQs or other editorial copy.
const normalizeOffer = (network, item) => {
  const name = truncate(stripHtml(item.name), 120);
  const fullText = stripHtml(item.description);
  return {
    externalId: String(item.externalId || '').trim(),
    name,
    description: truncate(fullText.replace(/\s+/g, ' '), SHORT_DESCRIPTION_MAX) || `Promote ${name} through ${network.label}.`,
    about: truncate(fullText, ABOUT_MAX),
    category: mapCategory(item.category, `${name} ${fullText}`),
    country: truncate(stripHtml(item.country), 60) || 'Global',
    platform: PLATFORMS.includes(item.platform) ? item.platform : 'Web',
    model: inferModel(item),
    payout: truncate(stripHtml(item.payout), 80) || 'See network terms',
    previewUrl: safeHttpsUrl(item.website),
    trackingMethod: truncate(stripHtml(item.trackingMethod), 120),
    trackingWindow: truncate(stripHtml(item.trackingWindow), 60),
    logoUrl: safeHttpsUrl(item.logoUrl),
    imageAlt: name ? `${name} logo` : '',
  };
};

module.exports = { normalizeOffer, MODELS, PLATFORMS };

const test = require('node:test');
const assert = require('node:assert/strict');
const { baseSlugFor, withSeoDefaults, TITLE_MAX, META_MAX } = require('../utils/offerSeo');

const offer = { name: 'Salty', model: 'CPS', payout: '20% per sale', country: 'Global', description: 'Pay-per-sale program for creators selling snacks online.' };

test('slug is built from the brand name with the affiliate-program suffix', () => {
  assert.equal(baseSlugFor('Salty Affiliate!'), 'salty-affiliate-affiliate-program');
  assert.equal(baseSlugFor('***'), 'offer-affiliate-program');
});

test('defaults fit search result limits and mention the brand', () => {
  const seo = withSeoDefaults(offer);
  assert.ok(seo.seoTitle.length <= TITLE_MAX && seo.seoTitle.includes('Salty'));
  assert.ok(seo.metaDescription.length <= META_MAX && seo.metaDescription.includes('Salty'));
  assert.equal(seo.focusKeyword, 'Salty affiliate program');
});

test('very long brand names still produce a title within the limit', () => {
  const seo = withSeoDefaults({ ...offer, name: 'The International Association of Extremely Long Brand Names' });
  assert.ok(seo.seoTitle.length <= TITLE_MAX);
});

test('admin-written SEO values are never overwritten', () => {
  const seo = withSeoDefaults({ ...offer, seoTitle: 'Custom', metaDescription: 'Mine', focusKeyword: 'kw' });
  assert.deepEqual(seo, { seoTitle: 'Custom', metaDescription: 'Mine', focusKeyword: 'kw' });
});

test('placeholder payout is not advertised in the meta description', () => {
  assert.ok(!withSeoDefaults({ ...offer, payout: 'See network terms' }).metaDescription.includes('See network terms'));
});

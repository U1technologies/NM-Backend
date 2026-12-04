const test = require('node:test');
const assert = require('node:assert/strict');

const { stripHtml, truncate, safeHttpsUrl } = require('../utils/affiliateNetworks/sanitize');
const { mapCategory } = require('../utils/affiliateNetworks/categoryMap');
const { normalizeOffer } = require('../utils/affiliateNetworks/normalizeOffer');
const { buildUpdate, lockableChanges } = require('../utils/affiliateNetworks/mergeOffer');
const { syncNetwork } = require('../utils/affiliateNetworks/syncService');
const awin = require('../utils/affiliateNetworks/awin');

const network = { id: 'fake', label: 'Fake Net' };

test('stripHtml removes tags and scripts and decodes entities', () => {
  const html = '<p>Hello <b>world</b></p><script>alert(1)</script><p>Fish &amp; chips</p>';
  assert.equal(stripHtml(html), 'Hello world\nFish & chips');
});

test('stripHtml returns an empty string for non-strings', () => {
  assert.equal(stripHtml(undefined), '');
  assert.equal(stripHtml(42), '');
});

test('truncate cuts at a word boundary and adds an ellipsis', () => {
  const out = truncate('one two three four five six seven', 20);
  assert.ok(out.endsWith('…'));
  assert.ok(out.length <= 20);
});

test('safeHttpsUrl accepts normal https URLs only', () => {
  assert.equal(safeHttpsUrl('https://example.com/logo.png'), 'https://example.com/logo.png');
  for (const bad of ['http://example.com/a.png', 'javascript:alert(1)', 'https://user:pw@example.com/', 'https://127.0.0.1/a.png', 'https://localhost/a.png', 'https://intranet/a.png', 'not a url', '']) {
    assert.equal(safeHttpsUrl(bad), '', `should reject ${bad}`);
  }
});

test('mapCategory files network sectors under site categories and keeps unknown ones', () => {
  assert.equal(mapCategory('Web Hosting & Domains'), 'SaaS');
  assert.equal(mapCategory('Health and Beauty'), 'Health & Wellness');
  assert.equal(mapCategory('Travel & Holidays'), 'Travel');
  assert.equal(mapCategory('Pets'), 'Pets');
  assert.equal(mapCategory(''), 'Other');
});

test('normalizeOffer cleans text, validates links and applies safe defaults', () => {
  const out = normalizeOffer(network, {
    externalId: 123,
    name: '  <b>Acme</b> Hosting ',
    description: '<p>Fast hosting for everyone.</p>',
    logoUrl: 'http://insecure.example.com/logo.png',
    website: 'https://acme.example.com',
    category: 'Hosting',
    payout: '5% - 10%',
  });
  assert.equal(out.externalId, '123');
  assert.equal(out.name, 'Acme Hosting');
  assert.equal(out.description, 'Fast hosting for everyone.');
  assert.equal(out.logoUrl, '');
  assert.equal(out.previewUrl, 'https://acme.example.com/');
  assert.equal(out.category, 'SaaS');
  assert.equal(out.model, 'Rev Share');
  assert.equal(out.country, 'Global');
  assert.equal(out.platform, 'Web');
  assert.equal(out.imageAlt, 'Acme Hosting logo');
});

test('normalizeOffer falls back to required-field defaults when the network sends nothing', () => {
  const out = normalizeOffer(network, { externalId: '1', name: 'Bare' });
  assert.equal(out.payout, 'See network terms');
  assert.equal(out.model, 'CPA');
  assert.match(out.description, /Bare/);
});

test('buildUpdate refreshes network fields but never touches locked fields', () => {
  const existing = { name: 'Old', payout: '$5', description: 'Edited by admin', lockedFields: ['description'], trackingFlow: {}, imageAlt: 'x' };
  const { set, changed } = buildUpdate(existing, { name: 'New', payout: '$5', description: 'From network', trackingMethod: 'S2S' });
  assert.deepEqual(set, { name: 'New', 'trackingFlow.method': 'S2S' });
  assert.deepEqual(changed.sort(), ['name', 'trackingFlow.method']);
});

test('buildUpdate never blanks a field when the network sends an empty value', () => {
  const { set } = buildUpdate({ payout: '$5', lockedFields: [], trackingFlow: {}, imageAlt: 'x' }, { payout: '' });
  assert.deepEqual(set, {});
});

test('lockableChanges lists only the fields an admin changed', () => {
  assert.deepEqual(lockableChanges({ name: 'A', payout: '$1', image: '' }, { name: 'A', payout: '$2', image: '' }), ['payout']);
});

// ---- sync engine with an in-memory store -----------------------------------------------------

const makeStore = (initial = []) => {
  const docs = initial.map((d, i) => ({ _id: `id${i}`, ...d }));
  return {
    docs,
    missingCalls: [],
    findBySource: async (net, externalId) => docs.find((d) => d.source.network === net && d.source.externalId === externalId) || null,
    create: async (fields) => { docs.push({ _id: `new${docs.length}`, ...fields }); },
    update: async (id, set) => { docs.find((d) => d._id === id).lastSet = set; },
    markMissing: async (net, seen) => { const list = [...seen]; docs.push; return list.length ? 1 : 0; },
  };
};
const noLogo = async () => ({ url: '', error: '' });
const pages = (...itemPages) => async (creds, { cursor }) => {
  const index = Number(cursor) || 0;
  return { items: itemPages[index], nextCursor: index + 1 < itemPages.length ? String(index + 1) : null };
};

test('syncNetwork creates new offers as pending and imports their logo', async () => {
  const store = makeStore();
  const net = { ...network, listOffers: pages([{ externalId: 'a', name: 'Alpha', logoUrl: 'https://cdn.example.com/a.png' }]) };
  const logos = [];
  const summary = await syncNetwork({ network: net, credentials: {}, deps: { store, ingestLogo: async (url) => { logos.push(url); return { url: 'https://res.cloudinary.com/x/a.png', error: '' }; } } });
  assert.equal(summary.created, 1);
  assert.equal(summary.imagesImported, 1);
  assert.equal(summary.complete, true);
  assert.equal(store.docs[0].status, 'pending');
  assert.equal(store.docs[0].image, 'https://res.cloudinary.com/x/a.png');
  assert.deepEqual(logos, ['https://cdn.example.com/a.png']);
});

test('syncNetwork walks every page', async () => {
  const store = makeStore();
  const net = { ...network, listOffers: pages([{ externalId: '1', name: 'One' }], [{ externalId: '2', name: 'Two' }]) };
  const summary = await syncNetwork({ network: net, credentials: {}, deps: { store, ingestLogo: noLogo } });
  assert.equal(summary.created, 2);
  assert.equal(summary.fetched, 2);
});

test('syncNetwork leaves status alone and counts unchanged offers', async () => {
  const existing = { source: { network: 'fake', externalId: 'a' }, name: 'Alpha', description: 'Promote Alpha through Fake Net.', about: '', category: 'Other', country: 'Global', platform: 'Web', model: 'CPA', payout: 'See network terms', previewUrl: '', lockedFields: [], trackingFlow: {}, imageAlt: 'Alpha logo', image: 'x', status: 'published' };
  const store = makeStore([existing]);
  const net = { ...network, listOffers: pages([{ externalId: 'a', name: 'Alpha' }]) };
  const summary = await syncNetwork({ network: net, credentials: {}, deps: { store, ingestLogo: noLogo } });
  assert.equal(summary.unchanged, 1);
  assert.equal(summary.created, 0);
  assert.equal(store.docs[0].status, 'published');
  assert.equal('status' in store.docs[0].lastSet, false);
});

test('syncNetwork records a failing item and carries on', async () => {
  const store = makeStore();
  store.create = async (fields) => { if (fields.name === 'Bad') throw new Error('db rejected it'); store.docs.push(fields); };
  const net = { ...network, listOffers: pages([{ externalId: '1', name: 'Bad' }, { externalId: '2', name: 'Good' }]) };
  const summary = await syncNetwork({ network: net, credentials: {}, deps: { store, ingestLogo: noLogo } });
  assert.equal(summary.created, 1);
  assert.equal(summary.failed, 1);
  assert.match(summary.errors[0], /Bad: db rejected it/);
});

test('syncNetwork stops on a page failure and does not flag offers as missing', async () => {
  const store = makeStore();
  let markMissingCalled = false;
  store.markMissing = async () => { markMissingCalled = true; return 0; };
  const net = { ...network, listOffers: async () => { throw new Error('Fake Net could not be reached'); } };
  const summary = await syncNetwork({ network: net, credentials: {}, deps: { store, ingestLogo: noLogo } });
  assert.equal(summary.complete, false);
  assert.equal(markMissingCalled, false);
  assert.match(summary.errors[0], /could not be reached/);
});

test('syncNetwork enriches new offers only up to the network budget', async () => {
  const store = makeStore();
  const enriched = [];
  const net = {
    ...network,
    enrichPerRun: 1,
    enrichDelayMs: 0,
    enrich: async (creds, item) => { enriched.push(item.externalId); return { payout: '$10' }; },
    listOffers: pages([{ externalId: '1', name: 'One' }, { externalId: '2', name: 'Two' }]),
  };
  await syncNetwork({ network: net, credentials: {}, deps: { store, ingestLogo: noLogo } });
  assert.deepEqual(enriched, ['1']);
  assert.equal(store.docs[0].payout, '$10');
  assert.equal(store.docs[1].payout, 'See network terms');
});

// ---- Awin adapter against a mocked fetch -----------------------------------------------------

const withFetch = async (handler, run) => {
  const original = global.fetch;
  global.fetch = async (url, options) => handler(String(url), options);
  try { return await run(); } finally { global.fetch = original; }
};
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test('Awin listOffers skips hidden programmes and paginates by offset', async () => {
  const programmes = [{ id: 1, name: 'A', status: 'active' }, { id: 2, name: 'B', status: 'hidden' }, { id: 3, name: 'C', status: 'active' }];
  await withFetch(() => json(programmes), async () => {
    const first = await awin.listOffers({ publisherId: '9', apiToken: 't' }, { limit: 1 });
    assert.deepEqual(first.items.map((i) => i.name), ['A']);
    assert.equal(first.nextCursor, '1');
    const second = await awin.listOffers({ publisherId: '9', apiToken: 't' }, { limit: 1, cursor: '1' });
    assert.deepEqual(second.items.map((i) => i.name), ['C']);
    assert.equal(second.nextCursor, null);
  });
});

test('Awin enrich turns a commission range into a payout string', async () => {
  const body = { commissionRange: [{ min: 5, max: 12.5, type: 'percentage' }], programmeInfo: { currencyCode: 'GBP' }, trackingTransparency: ['Server-to-Server', 'Voucher Code Attribution'] };
  await withFetch((url) => { assert.match(url, /programmedetails\?advertiserId=77/); return json(body); }, async () => {
    const out = await awin.enrich({ publisherId: '9', apiToken: 't' }, { externalId: '77' });
    assert.equal(out.payout, '5% - 12.5%');
    assert.equal(out.trackingMethod, 'Server-to-Server, Voucher Code Attribution');
  });
});

test('Awin enrich formats fixed amounts with the programme currency', async () => {
  await withFetch(() => json({ commissionRange: [{ min: 2, max: 2, type: 'amount' }], programmeInfo: { currencyCode: 'GBP' } }), async () => {
    const out = await awin.enrich({ publisherId: '9', apiToken: 't' }, { externalId: '1' });
    assert.equal(out.payout, 'GBP 2');
  });
});

test('Awin rejected credentials surface as a clear error', async () => {
  await withFetch(() => json({}, 401), async () => {
    await assert.rejects(() => awin.listOffers({ publisherId: '9', apiToken: 'bad' }, { limit: 10 }), /rejected the credentials/);
  });
});

const { parseDraft, draftContent } = require('../utils/affiliateNetworks/draftContent');

const GOOD_DRAFT = JSON.stringify({
  whyPromote: 'It pays per qualified demo.',
  whyPromoteList: ['Recurring payouts', 'Clear audience fit'],
  idealPublisherProfile: 'Marketing bloggers.',
  audienceMatch: 'Brand marketers.',
  promotionalTips: ['Write a review', 'Compare tools', 'Show a demo'],
  faqs: [1, 2, 3].map((n) => ({ question: `Q${n}?`, answer: `A${n}.` })),
});

test('mapCategory infers a category from the description only when the network gave none', () => {
  assert.equal(mapCategory('', 'Acme is an AI-powered reporting platform'), 'SaaS');
  assert.equal(mapCategory('Travel', 'Acme software'), 'Travel');
  assert.equal(mapCategory('', 'Nothing recognisable here'), 'Other');
});

test('parseDraft accepts complete JSON and rejects incomplete drafts', () => {
  assert.equal(parseDraft(`Here you go: ${GOOD_DRAFT}`).faqs.length, 3);
  assert.throws(() => parseDraft(JSON.stringify({ whyPromote: 'x' })), /incomplete/);
});

test('draftContent does nothing without an API key', async () => {
  assert.equal(await draftContent({ name: 'A' }, { apiKey: '' }), null);
});

test('syncNetwork stores an editorial draft on the new pending offer', async () => {
  const store = makeStore();
  const net = { ...network, listOffers: pages([{ externalId: 'a', name: 'Alpha' }]) };
  await syncNetwork({ network: net, credentials: {}, deps: { store, ingestLogo: noLogo, draftContent: async () => parseDraft(GOOD_DRAFT) } });
  assert.equal(store.docs[0].status, 'pending');
  assert.equal(store.docs[0].faqs.length, 3);
});

test('syncNetwork still imports the offer when drafting fails', async () => {
  const store = makeStore();
  const net = { ...network, listOffers: pages([{ externalId: 'a', name: 'Alpha' }]) };
  const summary = await syncNetwork({ network: net, credentials: {}, deps: { store, ingestLogo: noLogo, draftContent: async () => { throw new Error('boom'); } } });
  assert.equal(summary.created, 1);
  assert.match(summary.errors[0], /content draft skipped/);
});

const { importOfferBundle } = require('../utils/affiliateNetworks/importBundle');

const fakeOfferModel = () => {
  const docs = [];
  return {
    docs,
    findOne: async (query) => docs.find((d) => d.source.network === query['source.network'] && d.source.externalId === query['source.externalId']) || null,
    create: async (doc) => { docs.push({ lockedFields: [], ...doc, set(values) { Object.assign(this, values); }, save: async () => {} }); },
  };
};
const importItem = { network: 'partnerstack', externalId: 'p1', name: 'Acme', slug: 'acme-affiliate-program', status: 'published', lockedFields: ['x'], evil: 1 };

test('importOfferBundle files offers as pending and ignores fields outside the whitelist', async () => {
  const Offer = fakeOfferModel();
  const summary = await importOfferBundle([importItem], Offer, { knownNetworks: ['partnerstack'] });
  assert.equal(summary.created, 1);
  assert.equal(Offer.docs[0].status, 'pending');
  assert.equal(Offer.docs[0].evil, undefined);
  assert.deepEqual(Offer.docs[0].lockedFields, []);
});

test('importOfferBundle skips unknown networks and never overwrites locked fields on re-import', async () => {
  const Offer = fakeOfferModel();
  await importOfferBundle([importItem], Offer, { knownNetworks: ['partnerstack'] });
  Offer.docs[0].lockedFields = ['name'];
  const again = await importOfferBundle([{ ...importItem, name: 'Changed', category: 'Sales' }, { ...importItem, network: 'nope', externalId: 'z' }], Offer, { knownNetworks: ['partnerstack'] });
  assert.equal(again.updated, 1);
  assert.equal(again.skipped, 1);
  assert.equal(Offer.docs[0].name, 'Acme');
  assert.equal(Offer.docs[0].category, 'Sales');
});

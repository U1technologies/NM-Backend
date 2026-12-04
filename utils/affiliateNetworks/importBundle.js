// Shared by the admin import endpoint and the CLI script: files reviewed offers as PENDING (never
// published), keyed by network + externalId. Only whitelisted fields are accepted, and admin-locked
// fields on an existing offer are never overwritten.
const IMPORT_FIELDS = [
  'name', 'slug', 'image', 'bannerImage', 'imageAlt', 'bannerImageAlt', 'previewUrl', 'category', 'country', 'platform', 'model',
  'payout', 'description', 'about', 'whyPromote', 'whyPromoteList', 'whoShouldPromote', 'trafficRules', 'complianceNote',
  'trackingFlow', 'promotionalTips', 'paymentMethods', 'faqs', 'seoTitle', 'metaDescription', 'focusKeyword', 'secondaryKeywords',
];
const MAX_ID_LENGTH = 120;

const pickFields = (item) => Object.fromEntries(IMPORT_FIELDS.filter((key) => item[key] !== undefined).map((key) => [key, item[key]]));

const importOfferBundle = async (items, Offer, { knownNetworks }) => {
  const summary = { created: 0, updated: 0, skipped: 0, failed: [] };
  for (const item of items) {
    const network = String(item?.network || '');
    const externalId = String(item?.externalId || '').trim();
    if (!knownNetworks.includes(network) || !externalId || externalId.length > MAX_ID_LENGTH || !item.name) {
      summary.skipped += 1;
      continue;
    }
    try {
      const fields = pickFields(item);
      const existing = await Offer.findOne({ 'source.network': network, 'source.externalId': externalId });
      if (!existing) {
        await Offer.create({ ...fields, status: 'pending', source: { network, externalId, syncedAt: new Date() } });
        summary.created += 1;
        continue;
      }
      const locked = new Set(existing.lockedFields || []);
      const set = Object.fromEntries(Object.entries(fields).filter(([key]) => !locked.has(key) && key !== 'slug'));
      existing.set({ ...set, 'source.syncedAt': new Date() });
      await existing.save();
      summary.updated += 1;
    } catch (error) {
      summary.failed.push(`${item.name}: ${error.message}`);
    }
  }
  return summary;
};

module.exports = { importOfferBundle, IMPORT_FIELDS };

// Imports a reviewed content bundle (network offers + drafted SEO content + logo/banner URLs) as
// PENDING offers, so nothing is public until an admin approves it. Re-runs update by network id
// and never touch fields an admin locked.
// Usage: node scripts/importOfferBundle.js <bundle.json> [--dry-run]
// bundle.json: [{ network, externalId, slug, name, category, country, model, payout, previewUrl,
//   image, imageAlt, bannerImage, bannerImageAlt, about, whyPromote, whyPromoteList,
//   whoShouldPromote, promotionalTips, faqs, focusKeyword, secondaryKeywords, seoTitle,
//   metaDescription, trackingFlow, paymentMethods, trafficRules }]
require('dotenv').config();
const fs = require('fs');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Offer = require('../models/offerModel');

const file = process.argv[2];
const dryRun = process.argv.includes('--dry-run');

const main = async () => {
  if (!file) throw new Error('usage: node scripts/importOfferBundle.js <bundle.json> [--dry-run]');
  const bundle = JSON.parse(fs.readFileSync(file, 'utf8'));
  const summary = { created: 0, updated: 0, skipped: 0, failed: [] };
  if (!dryRun) await connectDB();

  for (const item of bundle) {
    const { network, externalId, ...fields } = item;
    if (!network || !externalId || !fields.name) { summary.skipped += 1; continue; }
    if (dryRun) { summary.created += 1; continue; }
    try {
      const existing = await Offer.findOne({ 'source.network': network, 'source.externalId': externalId });
      if (!existing) {
        await Offer.create({ ...fields, status: 'pending', source: { network, externalId, syncedAt: new Date() } });
        summary.created += 1;
      } else {
        const locked = new Set(existing.lockedFields || []);
        const set = Object.fromEntries(Object.entries(fields).filter(([key]) => !locked.has(key) && key !== 'slug'));
        existing.set({ ...set, 'source.syncedAt': new Date() });
        await existing.save();
        summary.updated += 1;
      }
    } catch (error) {
      summary.failed.push(`${fields.name}: ${error.message}`);
    }
  }
  console.log(JSON.stringify({ ...summary, failed: summary.failed.slice(0, 20), failedCount: summary.failed.length, dryRun }));
  if (!dryRun) await mongoose.disconnect();
};

main().catch((error) => { console.error(`Import failed: ${error.message}`); process.exit(1); });

// One-off: gives every existing offer a slug and SEO defaults (saving runs the model's hook).
// Safe to re-run; offers that already have a slug and SEO fields are left untouched.
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Offer = require('../models/offerModel');

const main = async () => {
  await connectDB();
  await Offer.syncIndexes();
  const offers = await Offer.find({ $or: [{ slug: { $exists: false } }, { slug: '' }, { seoTitle: '' }, { metaDescription: '' }] });
  for (const offer of offers) {
    await offer.save();
    console.log(`${offer.name} -> /offers/${offer.slug}`);
  }
  console.log(`Backfilled ${offers.length} offer(s).`);
  await mongoose.disconnect();
};

main().catch((error) => {
  console.error(`Backfill failed: ${error.message}`);
  process.exit(1);
});

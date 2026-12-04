// Scheduled entry point: syncs every connected affiliate network, then exits.
// Run it as a Render Cron Job (command: node scripts/syncNetworkOffers.js), for example daily.
// Exit code 1 means at least one network failed, so the cron run shows as failed in Render.
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const AffiliateNetworkCredential = require('../models/affiliateNetworkCredentialModel');
const { runNetworkSync } = require('../utils/affiliateNetworks/runner');

const main = async () => {
  await connectDB();
  const connected = await AffiliateNetworkCredential.find({}, 'network');
  let failures = 0;
  for (const { network } of connected) {
    try {
      const { summary, error } = await runNetworkSync(network, 'scheduled');
      if (error) failures += 1;
      console.log(`[${network}]`, error ? `finished with a problem: ${error}` : 'ok', summary ? JSON.stringify({ ...summary, errors: summary.errors.length }) : '');
    } catch (error) {
      failures += 1;
      console.error(`[${network}] not synced: ${error.message}`);
    }
  }
  await mongoose.disconnect();
  process.exit(failures ? 1 : 0);
};

main().catch((error) => {
  console.error('Network offer sync failed:', error.message);
  process.exit(1);
});

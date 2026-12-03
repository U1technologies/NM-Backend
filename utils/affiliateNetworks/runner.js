const AffiliateNetworkCredential = require('../../models/affiliateNetworkCredentialModel');
const { decryptJson } = require('../credentialCipher');
const { findNetwork, NetworkError } = require('./index');
const { syncNetwork } = require('./syncService');
const offerStore = require('./offerStore');
const { ingestLogo } = require('./ingestLogo');

const STALE_LOCK_MS = 30 * 60 * 1000;

// Runs one network sync with a database lock, then stores the result on the credential record
// so the admin screen can show it. Used by both the admin "Sync now" button and the cron script.
const runNetworkSync = async (networkId, trigger) => {
  const network = findNetwork(networkId);
  const lock = await AffiliateNetworkCredential.findOneAndUpdate(
    {
      network: network.id,
      $or: [{ syncing: { $ne: true } }, { syncStartedAt: { $lt: new Date(Date.now() - STALE_LOCK_MS) } }],
    },
    { $set: { syncing: true, syncStartedAt: new Date() } },
    { new: true }
  );
  if (!lock) {
    const exists = await AffiliateNetworkCredential.exists({ network: network.id });
    throw new NetworkError(exists ? `${network.label} is already syncing` : `${network.label} is not connected yet`, exists ? 409 : 400);
  }

  let summary = null;
  let errorMessage = '';
  try {
    const credentials = decryptJson(lock.encryptedCredentials);
    summary = await syncNetwork({ network, credentials, deps: { store: offerStore, ingestLogo } });
    if (!summary.complete) errorMessage = summary.errors[0] || 'Sync stopped before finishing';
  } catch (error) {
    errorMessage = error.message;
  } finally {
    await AffiliateNetworkCredential.updateOne(
      { network: network.id },
      { $set: { syncing: false, lastSyncAt: new Date(), lastSyncTrigger: trigger, lastSyncSummary: summary, lastSyncError: errorMessage } }
    );
  }
  return { summary, error: errorMessage };
};

module.exports = { runNetworkSync };

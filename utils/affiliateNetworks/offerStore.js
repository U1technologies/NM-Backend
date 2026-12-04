const Offer = require('../../models/offerModel');

// Thin persistence layer for the sync engine, kept separate so the engine can be tested with a
// fake store.
const offerStore = {
  findBySource: (network, externalId) => Offer.findOne({ 'source.network': network, 'source.externalId': externalId }).lean(),

  create: (fields) => Offer.create(fields),

  update: (id, set) => Offer.updateOne({ _id: id }, { $set: set }),

  // Flags offers from this network that were not seen in a complete sync. They stay as they
  // are (nothing is unpublished automatically) but show a "no longer on network" warning.
  markMissing: async (network, seenIds, now) => {
    const result = await Offer.updateMany(
      { 'source.network': network, 'source.externalId': { $nin: [...seenIds] }, 'source.missingSince': { $exists: false } },
      { $set: { 'source.missingSince': now } }
    );
    return result.modifiedCount || 0;
  },
};

module.exports = offerStore;

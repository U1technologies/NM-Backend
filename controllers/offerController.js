const mongoose = require('mongoose');
const Offer = require('../models/offerModel');
const logActivity = require('../utils/activityLogger');
const { parsePagination, buildPaginationMeta } = require('../utils/paginate');
const { lockableChanges } = require('../utils/affiliateNetworks/mergeOffer');
const { importOfferBundle } = require('../utils/affiliateNetworks/importBundle');
const { NETWORKS } = require('../utils/affiliateNetworks');

const OFFER_FIELDS = [
  'name', 'image', 'bannerImage', 'previewUrl', 'category', 'country', 'platform', 'model', 'payout', 'description', 'ctaLabel',
  'rating', 'reviewCount', 'about', 'whyPromote', 'whyPromoteList',
  'whoShouldPromote', 'trafficRules', 'complianceNote', 'trackingFlow',
  'promotionalTips', 'paymentMethods', 'faqs', 'imageAlt', 'bannerImageAlt',
  'seoTitle', 'metaDescription', 'focusKeyword', 'secondaryKeywords',
];

const STATUSES = ['published', 'pending', 'rejected', 'archived'];
const MAX_BULK = 100;
// The public site shows everything except offers waiting for review or taken down. Offers saved
// before review states existed have no status and stay visible.
const PUBLIC_FILTER = { status: { $nin: ['pending', 'rejected', 'archived'] } };
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// @desc Create a new offer
const createOffer = async (req, res) => {
  try {
    const requiredFields = {
      name: req.body.name,
      category: req.body.category,
      country: req.body.country,
      platform: req.body.platform,
      model: req.body.model,
      payout: req.body.payout,
      description: req.body.description,
    };

    for (const [key, value] of Object.entries(requiredFields)) {
      if (value === undefined || value === null || value === "") {
        return res.status(400).json({
          success: false,
          message: `Field "${key}" is required and missing!`,
        });
      }
    }

    const offerData = {};
    OFFER_FIELDS.forEach((field) => {
      if (req.body[field] !== undefined) {
        offerData[field] = req.body[field];
      }
    });

    const offer = await Offer.create(offerData);

    return res.status(201).json({
      success: true,
      message: 'Offer created successfully',
      data: offer,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc Update an existing offer
const updateOffer = async (req, res) => {
  try {
    const { id } = req.params;

    const offer = await Offer.findById(id);
    if (!offer) {
      return res.status(404).json({ success: false, message: 'Offer not found' });
    }

    const before = offer.source?.network ? offer.toObject() : null;
    OFFER_FIELDS.forEach((field) => {
      if (req.body[field] !== undefined) {
        offer[field] = req.body[field];
      }
    });

    // On an imported offer, remember which fields an admin changed so the next sync keeps them.
    if (before) {
      const locked = new Set([...(offer.lockedFields || []), ...lockableChanges(before, offer.toObject())]);
      offer.lockedFields = [...locked];
    }

    await offer.save();
    return res.status(200).json({ success: true, message: 'Offer updated successfully', data: offer });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc Delete an offer
const deleteOffer = async (req, res) => {
  try {
    const { id } = req.params;

    const offer = await Offer.findById(id);
    if (!offer) {
      return res.status(404).json({ success: false, message: 'Offer not found' });
    }

    await offer.deleteOne();
    return res.status(200).json({ success: true, message: 'Offer deleted successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Fields the listing, related-offer cards and the sitemap need. Full offer content (about, FAQs,
// tips and so on) is only sent for a single offer, so the list stays small as the catalogue grows.
const OFFER_CARD_FIELDS = 'name slug image imageAlt description country category platform model payout ctaLabel rating reviewCount createdAt updatedAt';

// @desc Get all public offers as lightweight cards (add ?view=full for complete documents)
const getOffers = async (req, res) => {
  try {
    const query = Offer.find(PUBLIC_FILTER).sort({ createdAt: -1 });
    const offers = req.query.view === 'full' ? await query : await query.select(OFFER_CARD_FIELDS).lean();
    res.set('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).json({ success: true, data: offers });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc Get a single offer by slug (preferred, SEO URL) or by id (legacy links)
const getOfferById = async (req, res) => {
  try {
    const { id } = req.params;
    const query = mongoose.isValidObjectId(id) ? { _id: id } : { slug: String(id).toLowerCase() };
    const offer = await Offer.findOne({ ...query, ...PUBLIC_FILTER });
    if (!offer) {
      return res.status(404).json({ success: false, message: 'Offer not found' });
    }
    return res.status(200).json({ success: true, data: offer });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc Upload an offer banner/logo image to Cloudinary and return its URL
const uploadOfferImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Image file is required' });
    }
    return res.status(201).json({ success: true, data: { url: req.file.path } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc Admin list of all offers in every status, with filters (status, network, q) and pagination
const getOffersForAdmin = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const { status, network, q, missing } = req.query;
    const filter = {};
    if (status !== undefined) {
      if (!STATUSES.includes(status)) return res.status(400).json({ success: false, message: `status must be one of: ${STATUSES.join(', ')}` });
      filter.status = status === 'published' ? { $nin: ['pending', 'rejected', 'archived'] } : status;
    }
    if (network === 'manual') filter['source.network'] = { $in: ['', null] };
    else if (typeof network === 'string' && /^[a-z0-9_-]{1,32}$/.test(network)) filter['source.network'] = network;
    if (missing === 'true') filter['source.missingSince'] = { $exists: true, $ne: null };
    if (typeof q === 'string' && q.trim()) filter.name = new RegExp(escapeRegex(q.trim().slice(0, 80)), 'i');

    const [offers, total, counts] = await Promise.all([
      Offer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Offer.countDocuments(filter),
      Offer.aggregate([{ $group: { _id: { $ifNull: ['$status', 'published'] }, count: { $sum: 1 } } }]),
    ]);
    const statusCounts = Object.fromEntries(counts.map(({ _id, count }) => [_id, count]));
    return res.status(200).json({ success: true, data: { offers, pagination: buildPaginationMeta(page, limit, total), statusCounts } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc Admin fetch of one offer in any status (needed to edit pending offers)
const getOfferForAdmin = async (req, res) => {
  try {
    const offer = mongoose.isValidObjectId(req.params.id) ? await Offer.findById(req.params.id) : null;
    if (!offer) return res.status(404).json({ success: false, message: 'Offer not found' });
    return res.status(200).json({ success: true, data: offer });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc Change the review status of one offer (approve, reject, archive, restore)
const setOfferStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!STATUSES.includes(status)) return res.status(400).json({ success: false, message: `status must be one of: ${STATUSES.join(', ')}` });
    const offer = mongoose.isValidObjectId(req.params.id) ? await Offer.findByIdAndUpdate(req.params.id, { $set: { status } }, { new: true }) : null;
    if (!offer) return res.status(404).json({ success: false, message: 'Offer not found' });
    logActivity({ req, action: 'offer.status_changed', targetType: 'Offer', targetId: offer._id, targetLabel: offer.name, metadata: { status } });
    return res.status(200).json({ success: true, message: `Offer marked ${status}`, data: offer });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc Change the status of several offers at once (review queue bulk approve/reject)
const setOfferStatusBulk = async (req, res) => {
  try {
    const { ids, status } = req.body;
    if (!STATUSES.includes(status)) return res.status(400).json({ success: false, message: `status must be one of: ${STATUSES.join(', ')}` });
    if (!Array.isArray(ids) || !ids.length || ids.length > MAX_BULK || !ids.every((id) => mongoose.isValidObjectId(id))) {
      return res.status(400).json({ success: false, message: `ids must be a list of 1 to ${MAX_BULK} valid offer ids` });
    }
    const result = await Offer.updateMany({ _id: { $in: ids } }, { $set: { status } });
    logActivity({ req, action: 'offer.status_changed_bulk', targetType: 'Offer', metadata: { status, count: result.modifiedCount } });
    return res.status(200).json({ success: true, message: `${result.modifiedCount} offers marked ${status}`, data: { modified: result.modifiedCount } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc Import reviewed network offers as pending (admin only). Small batches keep each request under the JSON body limit.
const MAX_IMPORT_BATCH = 20;
const importOffers = async (req, res) => {
  try {
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_IMPORT_BATCH) {
      return res.status(400).json({ success: false, message: `items must be an array of 1 to ${MAX_IMPORT_BATCH} offers` });
    }
    const summary = await importOfferBundle(items, Offer, { knownNetworks: NETWORKS.map((n) => n.id) });
    logActivity({ req, action: 'offer.imported', targetType: 'Offer', metadata: { created: summary.created, updated: summary.updated, skipped: summary.skipped } });
    return res.status(200).json({ success: true, message: 'Import finished', data: summary });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { importOffers, createOffer, updateOffer, deleteOffer, getOffers, getOfferById, uploadOfferImage, getOffersForAdmin, getOfferForAdmin, setOfferStatus, setOfferStatusBulk };

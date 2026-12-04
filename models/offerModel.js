const mongoose = require("mongoose");
const { uniqueSlug } = require("../utils/slugify");
const { baseSlugFor, withSeoDefaults } = require("../utils/offerSeo");

const offerSchema = mongoose.Schema(
  {
    name: { type: String, required: true },
    image: { type: String, default: "" }, // square logo — used in listings, avatars, related cards
    bannerImage: { type: String, default: "" }, // wide banner — used at the top of the offer detail page
    previewUrl: { type: String, default: "" },
    category: { type: String, required: true },
    country: { type: String, required: true },
    platform: {
      type: String,
      required: true,
      enum: ["App", "Web", "App + Web"],
    },
    model: {
      type: String,
      required: true,
      enum: ["CPA", "CPL", "CPS", "CPI", "CPR", "Rev Share"],
    },
    payout: { type: String, required: true },
    description: { type: String, required: true },
    ctaLabel: { type: String, default: "View Offer" },
    rating: { type: Number, min: 0, max: 5, default: 0 },
    reviewCount: { type: Number, min: 0, default: 0 },
    about: { type: String, default: "" },
    whyPromote: { type: String, default: "" },
    whyPromoteList: { type: [String], default: [] },
    whoShouldPromote: {
      idealPublisherProfile: { type: String, default: "" },
      audienceMatch: { type: String, default: "" },
    },
    trafficRules: {
      allowed: { type: [String], default: [] },
      notAllowed: { type: [String], default: [] },
    },
    complianceNote: { type: String, default: "" },
    trackingFlow: {
      steps: { type: [String], default: [] },
      window: { type: String, default: "" },
      attribution: { type: String, default: "" },
      method: { type: String, default: "" },
      deduplication: { type: String, default: "" },
    },
    promotionalTips: { type: [String], default: [] },
    paymentMethods: { type: String, default: "" },
    faqs: [
      {
        question: { type: String, required: true },
        answer: { type: String, required: true },
      },
    ],
    // SEO. Slug is generated once ("<name>-affiliate-program") and kept stable so URLs never break.
    slug: { type: String, trim: true, lowercase: true },
    seoTitle: { type: String, default: "", maxlength: 70 },
    metaDescription: { type: String, default: "", maxlength: 200 },
    focusKeyword: { type: String, default: "" },
    secondaryKeywords: { type: [String], default: [] },
    imageAlt: { type: String, default: "" }, // alt text for the logo (defaults to "<name> logo" for imports)
    bannerImageAlt: { type: String, default: "" },
    // Review state. Existing offers default to "published" so nothing changes for them; offers
    // imported from an affiliate network start as "pending" and only show once approved.
    status: {
      type: String,
      enum: ["published", "pending", "rejected", "archived"],
      default: "published",
      index: true,
    },
    // Set only for offers imported from an affiliate network.
    source: {
      network: { type: String, default: "" },
      externalId: { type: String, default: "" },
      syncedAt: { type: Date },
      missingSince: { type: Date }, // set when a sync no longer finds the offer on the network
    },
    // Fields an admin edited by hand on an imported offer. Syncs never overwrite these.
    lockedFields: { type: [String], default: [] },
  },
  { timestamps: true }
);

// One imported document per network offer (manual offers have no externalId and are excluded).
offerSchema.index(
  { "source.network": 1, "source.externalId": 1 },
  { unique: true, partialFilterExpression: { "source.externalId": { $type: "string", $gt: "" } } }
);

offerSchema.index({ slug: 1 }, { unique: true, partialFilterExpression: { slug: { $type: "string", $gt: "" } } });

// Every offer gets a unique slug and complete SEO defaults on save (admin-entered values are kept).
offerSchema.pre("validate", async function assignSeo(next) {
  try {
    const Offer = this.constructor;
    if (!this.slug && this.name) {
      const base = baseSlugFor(this.name);
      this.slug = await uniqueSlug(base, (candidate) => Offer.exists({ slug: candidate, _id: { $ne: this._id } }));
    }
    Object.assign(this, withSeoDefaults(this));
    next();
  } catch (error) {
    next(error);
  }
});

module.exports = mongoose.model("Offer", offerSchema);

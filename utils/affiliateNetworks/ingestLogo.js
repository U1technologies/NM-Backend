const cloudinary = require('../cloudinary');
const { safeHttpsUrl } = require('./sanitize');

const ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'webp'];

// Copies a network logo into our own Cloudinary folder so the site never hot-links a partner's
// image. Cloudinary downloads the file itself, so our server never fetches a remote URL.
// Returns { url, error }; a failure leaves the offer without a logo (it shows initials).
const ingestLogo = async (logoUrl, slugHint) => {
  const safe = safeHttpsUrl(logoUrl);
  if (!safe) return { url: '', error: '' };
  try {
    const result = await cloudinary.uploader.upload(safe, {
      folder: 'offers',
      resource_type: 'image',
      allowed_formats: ALLOWED_FORMATS,
      public_id: `offer-${String(slugHint).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${Date.now()}`,
      timeout: 30000,
    });
    return { url: result.secure_url || '', error: '' };
  } catch (error) {
    return { url: '', error: `logo upload failed: ${error.message}` };
  }
};

module.exports = { ingestLogo };

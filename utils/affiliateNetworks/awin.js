const { requestJson } = require('./errors');

const BASE_URL = 'https://api.awin.com';

// Field names follow Awin's published docs for GET /publishers/{id}/programmes and
// /programmedetails. The list call has no commission data, so payout and tracking details come
// from `enrich`, one call per programme. Awin limits API calls to roughly 20 a minute, so only a
// few programmes are enriched per sync and the rest are picked up by later syncs.
const normalize = (programme) => ({
  externalId: String(programme.id),
  name: programme.name || '',
  description: programme.description || '',
  logoUrl: programme.logoUrl || '',
  website: programme.displayUrl || programme.clickThroughUrl || '',
  category: programme.primarySector || '',
  country: programme.primaryRegion?.name || programme.primaryRegion?.countryCode || '',
  currency: programme.currencyCode || '',
  hidden: programme.status === 'hidden',
  payout: '',
});

const formatNumber = (value) => String(Number(value.toFixed(2)));

// commissionRange items are { min, max, type: 'percentage' | 'amount' }, amounts in the programme currency.
const formatCommission = (ranges = [], currency = '') => {
  const range = ranges.find((r) => typeof r?.max === 'number');
  if (!range) return '';
  const isPercent = String(range.type).toLowerCase().startsWith('percent');
  const unit = (value) => (isPercent ? `${formatNumber(value)}%` : `${currency} ${formatNumber(value)}`.trim());
  return range.min === range.max || typeof range.min !== 'number' ? unit(range.max) : `${unit(range.min)} - ${unit(range.max)}`;
};

module.exports = {
  id: 'awin',
  label: 'Awin',
  fields: [
    { name: 'publisherId', label: 'Publisher ID' },
    { name: 'apiToken', label: 'API token' },
  ],
  enrichPerRun: 15,
  enrichDelayMs: 3500,

  // Awin returns every programme at once, so the cursor is a numeric offset into that list.
  async listOffers({ publisherId, apiToken }, { limit, cursor }) {
    const list = await requestJson('Awin', `${BASE_URL}/publishers/${encodeURIComponent(publisherId)}/programmes?relationship=joined`, {
      headers: { Authorization: `Bearer ${apiToken}` },
    });
    const visible = list.filter((programme) => programme.status !== 'hidden');
    const offset = Number(cursor) || 0;
    const next = offset + limit;
    return { items: visible.slice(offset, next).map(normalize), nextCursor: next < visible.length ? String(next) : null };
  },

  async enrich({ publisherId, apiToken }, item) {
    const params = new URLSearchParams({ advertiserId: item.externalId, relationship: 'joined' });
    const body = await requestJson('Awin', `${BASE_URL}/publishers/${encodeURIComponent(publisherId)}/programmedetails?${params}`, {
      headers: { Authorization: `Bearer ${apiToken}` },
    });
    const transparency = Array.isArray(body.trackingTransparency) ? body.trackingTransparency.join(', ') : '';
    return {
      payout: formatCommission(body.commissionRange, body.programmeInfo?.currencyCode || item.currency),
      trackingMethod: transparency,
    };
  },
};

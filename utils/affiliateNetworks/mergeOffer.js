// Decides what a sync may change on an offer that already exists.
// Network-owned fields are refreshed unless an admin locked them by editing them by hand.
// The logo is only filled when missing, so a logo an admin uploaded is never replaced.
const NETWORK_FIELDS = ['name', 'description', 'about', 'category', 'country', 'platform', 'model', 'payout', 'previewUrl'];
const TRACKING_FIELDS = { trackingMethod: 'method', trackingWindow: 'window' };

// Returns { set, changed } where `set` is a Mongo $set-style object and `changed` lists fields.
const buildUpdate = (existing, normalized) => {
  const locked = new Set(existing.lockedFields || []);
  const set = {};
  const changed = [];

  NETWORK_FIELDS.forEach((field) => {
    const next = normalized[field];
    if (!next || locked.has(field) || existing[field] === next) return;
    set[field] = next;
    changed.push(field);
  });

  Object.entries(TRACKING_FIELDS).forEach(([key, nested]) => {
    const next = normalized[key];
    const field = `trackingFlow.${nested}`;
    if (!next || locked.has(field) || existing.trackingFlow?.[nested] === next) return;
    set[field] = next;
    changed.push(field);
  });

  if (!existing.imageAlt && normalized.imageAlt) set.imageAlt = normalized.imageAlt;
  return { set, changed };
};

// Fields to lock after an admin edits an imported offer: those whose value actually changed.
const lockableChanges = (before, after) =>
  [...NETWORK_FIELDS, 'image'].filter((field) => before[field] !== after[field]);

module.exports = { buildUpdate, lockableChanges, NETWORK_FIELDS };

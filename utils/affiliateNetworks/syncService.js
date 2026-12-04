const { normalizeOffer } = require('./normalizeOffer');
const { buildUpdate } = require('./mergeOffer');
const { draftContent: defaultDraftContent } = require('./draftContent');

const PAGE_SIZE = 50;
const MAX_PAGES = 100;
const MAX_RECORDED_ERRORS = 20;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Pulls every offer from one connected network and files it in our database.
//  - New offers are created as "pending" so an admin approves them before they show on the site.
//  - Existing offers get their network-owned fields refreshed (never admin-locked fields,
//    status, rating or editorial copy).
//  - A page failure stops the run without flagging anything as missing, so a network outage can
//    never make good offers look removed.
// `deps` are injected for testing: store, ingestLogo, now.
const syncNetwork = async ({ network, credentials, deps }) => {
  const { store, ingestLogo, now = () => new Date(), draftContent = defaultDraftContent } = deps;
  const summary = { fetched: 0, created: 0, updated: 0, unchanged: 0, skipped: 0, failed: 0, missing: 0, imagesImported: 0, complete: false, errors: [] };
  const seen = new Set();
  const addError = (message) => {
    if (summary.errors.length < MAX_RECORDED_ERRORS) summary.errors.push(message);
  };

  let enrichBudget = network.enrichPerRun || 0;
  const enrich = async (item) => {
    if (!network.enrich || enrichBudget <= 0) return item;
    enrichBudget -= 1;
    try {
      await sleep(network.enrichDelayMs || 0);
      return { ...item, ...(await network.enrich(credentials, item)) };
    } catch (error) {
      addError(`${item.name || item.externalId}: could not load details (${error.message})`);
      return item;
    }
  };

  let cursor;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    let result;
    try {
      result = await network.listOffers(credentials, { limit: PAGE_SIZE, cursor });
    } catch (error) {
      addError(`page ${page + 1}: ${error.message}`);
      return summary;
    }

    for (const rawItem of result.items) {
      summary.fetched += 1;
      try {
        let normalized = normalizeOffer(network, rawItem);
        if (!normalized.externalId || !normalized.name) {
          summary.skipped += 1;
          continue;
        }
        seen.add(normalized.externalId);

        const existing = await store.findBySource(network.id, normalized.externalId);
        const needsDetails = !existing || !existing.payout || existing.payout === 'See network terms';
        if (needsDetails) normalized = normalizeOffer(network, await enrich(rawItem));

        if (!existing) {
          const logo = await ingestLogo(normalized.logoUrl, normalized.name);
          if (logo.error) addError(`${normalized.name}: ${logo.error}`);
          if (logo.url) summary.imagesImported += 1;
          const { externalId, logoUrl, trackingMethod, trackingWindow, ...fields } = normalized;
          // Optional editorial draft (needs ANTHROPIC_API_KEY); a failure never blocks the import.
          let draft = null;
          try {
            draft = await draftContent(normalized);
          } catch (error) {
            addError(`${normalized.name}: content draft skipped (${error.message})`);
          }
          await store.create({
            ...fields,
            ...(draft || {}),
            image: logo.url,
            status: 'pending',
            trackingFlow: { method: trackingMethod, window: trackingWindow },
            source: { network: network.id, externalId, syncedAt: now() },
          });
          summary.created += 1;
          continue;
        }

        const { set, changed } = buildUpdate(existing, normalized);
        if (!existing.image && normalized.logoUrl) {
          const logo = await ingestLogo(normalized.logoUrl, normalized.name);
          if (logo.error) addError(`${normalized.name}: ${logo.error}`);
          if (logo.url) {
            set.image = logo.url;
            changed.push('image');
            summary.imagesImported += 1;
          }
        }
        set['source.syncedAt'] = now();
        const hadMissingFlag = Boolean(existing.source?.missingSince);
        if (hadMissingFlag) set['source.missingSince'] = null;
        await store.update(existing._id, set);
        if (changed.length || hadMissingFlag) summary.updated += 1;
        else summary.unchanged += 1;
      } catch (error) {
        summary.failed += 1;
        addError(`${rawItem.name || rawItem.externalId}: ${error.message}`);
      }
    }

    if (!result.nextCursor) {
      summary.complete = true;
      break;
    }
    cursor = result.nextCursor;
  }

  if (summary.complete && summary.failed === 0) summary.missing = await store.markMissing(network.id, seen, now());
  return summary;
};

module.exports = { syncNetwork };

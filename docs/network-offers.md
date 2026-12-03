# Affiliate network offer sync

Imports offers from affiliate networks into the Offers module, behind an admin review queue.

## How it works
1. An admin connects a network in the admin panel (credentials are verified with a test call and stored AES-256-GCM encrypted).
2. A sync pulls every offer, cleans the text (HTML is stripped), maps the network's category onto the site's categories, copies the logo into our Cloudinary `offers` folder and saves the offer as **pending**.
3. Pending offers do **not** appear on `/offers`. An admin approves or rejects them (single or bulk).
4. Later syncs refresh network-owned fields only: name, description, about, category, country, platform, model, payout, preview link, tracking method and window. They never change status, rating, review count, FAQs or other editorial copy, and they never overwrite a field an admin edited by hand (those are remembered in `lockedFields`) or a logo that is already set.
5. An offer that disappears from the network is flagged (`source.missingSince`), not unpublished. A failed or partial sync never flags anything.

## Networks
| Network | Status |
|---|---|
| Awin | List and per-programme details built from Awin's published docs (payout from `commissionRange`, tracking from `trackingTransparency`). Awin allows about 20 calls a minute, so up to 15 programmes get details per sync and the rest on later syncs. |
| PartnerStack | List built earlier; field names to be verified against a live account. |
| Impact | List built earlier; logos need authenticated access so none are imported; field names to be verified against a live account. |
| CJ Affiliate, Rakuten Advertising, admitad | Not built yet. Their docs could not be read, and the adapters should not be built against guessed response shapes. Add one by creating `utils/affiliateNetworks/<name>.js` (see `index.js` for the contract) and registering it. |

## API (all require the `settings.manage` permission)
- `GET /api/affiliate-networks` networks, connection and last sync result
- `PUT|DELETE /api/affiliate-networks/:network/credentials`
- `POST /api/affiliate-networks/:network/sync` starts a sync (returns 202; poll the list for progress)
- `GET /api/offers/admin?status=&network=&q=&missing=&page=&limit=` all offers in every status
- `GET /api/offers/admin/:id`
- `PATCH /api/offers/:id/status` body `{ "status": "published|pending|rejected|archived" }`
- `POST /api/offers/bulk-status` body `{ "ids": [...], "status": "..." }` (max 100)

The public `GET /api/offers` and `GET /api/offers/:id` return only offers that are not pending, rejected or archived. Offers created before this feature have no status and stay visible.

## Scheduled sync (Render)
Create a **Cron Job** on Render from this repo with the same environment variables as the web service:
- Command: `node scripts/syncNetworkOffers.js` (or `npm run sync:offers`)
- Schedule: for example `0 2 * * *` (daily, 02:00 UTC)

The script syncs every connected network and exits with code 1 if any failed. A database lock stops a cron run and a manual sync from overlapping.

## Environment variables
`MONGODB_URI`, `JWT_SECRET` (or `CREDENTIALS_ENCRYPTION_KEY`, 64 hex chars, recommended), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. Rotating the encryption key makes saved network credentials unreadable; reconnect the networks afterwards.

## Tests
`npm test` (Node's built-in runner; no database or network needed).

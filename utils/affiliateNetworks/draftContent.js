// Drafts the editorial sections networks never provide (why promote, audience, tips, FAQs) from
// an imported offer's own description. Drafts are saved on a PENDING offer, so an admin reviews
// them before anything is public. The step is skipped entirely when ANTHROPIC_API_KEY is unset.
const { stripHtml, truncate } = require('./sanitize');

const MODEL = 'claude-sonnet-5-5';
const API_URL = 'https://api.anthropic.com/v1/messages';
const LIST_MAX = 6;

const buildPrompt = (offer) => `You write factual affiliate-program page copy for a publisher audience.
Use ONLY facts stated in the brand data below. Never invent payouts, cookie windows, approval rules, statistics, awards or customer names. Never make comparative or market claims ("one of the best", "high demand", "popular") and never say what people search for. Do not call a payout flat, per referral or recurring unless the data says so. When quoting a brand's terms, say they are the brand's own stated terms. If something is unknown, leave it out. Plain, specific sentences. No hype, no em dashes.

Brand: ${offer.name}
Category: ${offer.category}
Payout: ${offer.payout}
Description: ${offer.about || offer.description}

Return ONLY JSON with this shape:
{"whyPromote": "2-3 sentences",
 "whyPromoteList": ["3 to ${LIST_MAX} short reasons grounded in the data"],
 "idealPublisherProfile": "1-2 sentences",
 "audienceMatch": "1-2 sentences",
 "promotionalTips": ["3 to ${LIST_MAX} practical tips"],
 "faqs": [{"question": "...", "answer": "..."}] }
Give 4 to 5 FAQs a publisher would really ask about this brand.`;

const cleanList = (value) => (Array.isArray(value) ? value.map((v) => truncate(stripHtml(String(v)), 240)).filter(Boolean).slice(0, LIST_MAX) : []);

// Rejects malformed model output so nothing half-formed is stored.
const parseDraft = (text) => {
  const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  const faqs = (Array.isArray(json.faqs) ? json.faqs : [])
    .map((f) => ({ question: truncate(stripHtml(String(f?.question || '')), 200), answer: truncate(stripHtml(String(f?.answer || '')), 600) }))
    .filter((f) => f.question && f.answer)
    .slice(0, 6);
  const draft = {
    whyPromote: truncate(stripHtml(String(json.whyPromote || '')), 700),
    whyPromoteList: cleanList(json.whyPromoteList),
    whoShouldPromote: {
      idealPublisherProfile: truncate(stripHtml(String(json.idealPublisherProfile || '')), 400),
      audienceMatch: truncate(stripHtml(String(json.audienceMatch || '')), 400),
    },
    promotionalTips: cleanList(json.promotionalTips),
    faqs,
  };
  if (!draft.whyPromote || draft.whyPromoteList.length < 2 || faqs.length < 3) throw new Error('draft was incomplete');
  return draft;
};

const draftContent = async (offer, { apiKey = process.env.ANTHROPIC_API_KEY, fetchImpl = fetch } = {}) => {
  if (!apiKey) return null;
  const response = await fetchImpl(API_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, messages: [{ role: 'user', content: buildPrompt(offer) }] }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`content drafting failed (${response.status})`);
  const body = await response.json();
  return parseDraft(body.content?.[0]?.text || '');
};

module.exports = { draftContent, parseDraft, buildPrompt };

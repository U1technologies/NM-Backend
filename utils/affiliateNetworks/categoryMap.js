// Maps a network's own sector/category text onto the site's offer categories so imported offers
// are filed consistently. Order matters: the first matching rule wins. Anything unmatched is
// kept as the network's own label (cleaned), or "Other" when the network gave none.
const RULES = [
  [/saas|software|cloud|hosting|domain|vpn|web ?tools?|technology|apps?\b/i, 'SaaS'],
  [/health|wellness|supplement|nutrition|fitness|beauty|personal care|medical/i, 'Health & Wellness'],
  [/broadband|telecom|mobile network|internet service|utilities|energy/i, 'Broadband & Telecom'],
  [/trading|invest|forex|broker|crypto|stock/i, 'Trading & Investment'],
  [/fintech|finance|financial|bank|credit|loan|insurance|payment|wallet/i, 'Fintech'],
  [/edu|learning|course|school|training|university/i, 'EdTech'],
  [/travel|hotel|flight|holiday|vacation|tour|airline|car rental/i, 'Travel'],
  [/retail|shop|fashion|apparel|e-?commerce|electronics|home|garden|gifts?|marketplace|food|grocery/i, 'E-commerce'],
];

const mapCategory = (raw) => {
  const label = typeof raw === 'string' ? raw.trim() : '';
  if (!label) return 'Other';
  const hit = RULES.find(([pattern]) => pattern.test(label));
  return hit ? hit[1] : label.slice(0, 60);
};

module.exports = { mapCategory };

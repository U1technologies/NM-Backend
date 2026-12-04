// Maps a network's own sector/category text onto the site's offer categories so imported offers
// are filed consistently. Order matters: the first matching rule wins. Anything unmatched is
// kept as the network's own label (cleaned), or "Other" when the network gave none.
const RULES = [
  [/saas|software|cloud|hosting|domain|vpn|web ?tools?|technology|apps?\b|platform|automation|analytics|accounting|erp\b|crm\b|artificial intelligence|\bai\b|ai-powered|recruit|hiring|talent|marketing tool|creator marketing|reporting/i, 'SaaS'],
  [/health|wellness|supplement|nutrition|fitness|beauty|personal care|medical/i, 'Health & Wellness'],
  [/broadband|telecom|mobile network|internet service|utilities|energy/i, 'Broadband & Telecom'],
  [/trading|invest|forex|broker|crypto|stock/i, 'Trading & Investment'],
  [/fintech|finance|financial|bank|credit|loan|insurance|payment|wallet/i, 'Fintech'],
  [/edu|learning|course|school|training|university/i, 'EdTech'],
  [/travel|hotel|flight|holiday|vacation|tour|airline|car rental/i, 'Travel'],
  [/retail|shop|fashion|apparel|e-?commerce|electronics|home|garden|gifts?|marketplace|food|grocery/i, 'E-commerce'],
];

const firstMatch = (text) => RULES.find(([pattern]) => pattern.test(text));

// `fallbackText` (brand name + description) is only used when the network gave no category, or
// one that matches no rule, so a network's own label always wins when it is recognisable.
const mapCategory = (raw, fallbackText = '') => {
  const label = typeof raw === 'string' ? raw.trim() : '';
  const hit = label && firstMatch(label);
  if (hit) return hit[1];
  const inferred = fallbackText && firstMatch(fallbackText);
  if (inferred) return inferred[1];
  return label ? label.slice(0, 60) : 'Other';
};

module.exports = { mapCategory };

// Rule-based Terraa assistant.
//
// This intentionally uses only the public properties already loaded from
// /api/properties. It never calls an external AI service and strips any
// admin-only rate fields before returning property summaries, even if a
// caller accidentally passes an admin-shaped object.

export const CHATBOT_SUGGESTIONS = [
  'Show open plots under 1 crore',
  'Agricultural land near Shadnagar',
  'East-facing plots above 200 sq.yd',
  'How do I request a site visit?',
  'What is the Customer Panel?',
  'I want to sell my property',
];

const CATEGORY_RULES = [
  {
    category: 'Open Plots',
    patterns: [/\bopen plots?\b/, /\bresidential plots?\b/, /\bplots?\b/],
  },
  {
    category: 'Agricultural Lands',
    patterns: [
      /\bagricultural lands?\b/, /\bagriculture lands?\b/, /\bagri\b/,
      /\bfarm lands?\b/, /\bfarmland\b/, /\bfarms?\b/,
    ],
  },
  {
    category: 'Commercial',
    patterns: [
      /\bcommercial\b/, /\boffice(?: space)?\b/, /\bshops?\b/,
      /\bretail\b/, /\bwarehouse\b/, /\bshowroom\b/,
    ],
  },
  {
    category: 'Residential',
    patterns: [
      /\bresidential\b/, /\bapartments?\b/, /\bflats?\b/, /\bvillas?\b/,
      /\bhouses?\b/, /\bhomes?\b/, /\bbhk\b/,
    ],
  },
];

const FACINGS = [
  'North-East', 'North-West', 'South-East', 'South-West',
  'East', 'West', 'North', 'South',
];

const ROAD_RULES = [
  {
    key: 'outer_ring_road_distance',
    label: 'Outer Ring Road (ORR)',
    patterns: [/\borr\b/, /\bouter ring road\b/],
  },
  {
    key: 'regional_ring_road_distance',
    label: 'Regional Ring Road (RRR)',
    patterns: [/\brrr\b/, /\bregional ring road\b/],
  },
  {
    key: 'national_highway_distance',
    label: 'National Highway',
    patterns: [/\bnational highway\b/, /\bnh(?:\s|-)?\d*\b/, /\bhighway\b/],
  },
  {
    key: 'service_road_distance',
    label: 'Service Road',
    patterns: [/\bservice road\b/],
  },
];

function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/₹/g, ' rs ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCase(value) {
  return String(value || '').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function publicProperty(property) {
  if (!property) return property;
  const {
    owner_rate_per_sq_yard: _ownerRate,
    final_negotiable_rate_per_sq_yard: _finalRate,
    ...safe
  } = property;
  return safe;
}

function formatBudget(value) {
  if (value >= 10000000) {
    const crores = value / 10000000;
    return `₹${Number(crores.toFixed(2))} crore`;
  }
  if (value >= 100000) {
    const lakhs = value / 100000;
    return `₹${Number(lakhs.toFixed(2))} lakh`;
  }
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const saved = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = saved;
    }
  }
  return previous[b.length];
}

function wordMatches(queryWord, candidateWord) {
  if (queryWord === candidateWord) return 100;
  if (queryWord.length >= 4 && candidateWord.startsWith(queryWord)) return 88;
  if (candidateWord.length >= 4 && queryWord.startsWith(candidateWord)) return 84;
  if (queryWord.length >= 5 && candidateWord.length >= 5) {
    const distance = levenshtein(queryWord, candidateWord);
    if (distance === 1) return 82;
    if (distance === 2 && queryWord.length >= 7) return 72;
  }
  return 0;
}

function locationCandidates(properties) {
  const fields = [
    ['location_name', 'location'],
    ['village', 'village'],
    ['mandal', 'mandal'],
    ['district', 'district'],
    ['venture_name', 'venture'],
    ['area', 'area'],
    ['city', 'city'],
  ];
  const candidates = new Map();
  for (const property of properties) {
    for (const [field, label] of fields) {
      const value = String(property[field] || '').trim();
      if (!value) continue;
      const key = `${field}:${normalize(value)}`;
      if (!candidates.has(key)) {
        candidates.set(key, {
          field,
          label,
          value,
          normalized: normalize(value),
          propertyIds: new Set(),
        });
      }
      candidates.get(key).propertyIds.add(property.id);
    }
  }
  return [...candidates.values()];
}

function matchLocations(query, properties) {
  const normalizedQuery = ` ${normalize(query)} `;
  const queryWords = normalize(query).split(' ').filter(Boolean);
  const matches = [];

  for (const candidate of locationCandidates(properties)) {
    let score = 0;
    if (normalizedQuery.includes(` ${candidate.normalized} `)) {
      score = 100 + candidate.normalized.length;
    } else {
      const candidateWords = candidate.normalized.split(' ').filter((word) => word.length >= 3);
      if (candidateWords.length) {
        const wordScores = candidateWords.map((candidateWord) => (
          Math.max(0, ...queryWords.map((queryWord) => wordMatches(queryWord, candidateWord)))
        ));
        if (wordScores.every((value) => value >= 72)) {
          score = Math.min(...wordScores) + candidateWords.length;
        }
      }
    }
    if (score) matches.push({ ...candidate, score });
  }

  return matches.sort((a, b) => b.score - a.score || b.normalized.length - a.normalized.length);
}

function parseAmount(rawNumber, rawUnit) {
  const number = Number(String(rawNumber).replace(/,/g, ''));
  if (!Number.isFinite(number)) return null;
  const unit = String(rawUnit || '').toLowerCase();
  if (['cr', 'crore', 'crores'].includes(unit)) return number * 10000000;
  if (['l', 'lakh', 'lakhs', 'lac', 'lacs'].includes(unit)) return number * 100000;
  if (['k', 'thousand'].includes(unit)) return number * 1000;
  return number;
}

function amountPattern() {
  return String.raw`(?:rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|l|thousand|k)?`;
}

function parseBudget(query) {
  const text = normalize(query);
  const filters = {};
  let ambiguous = false;

  const between = text.match(new RegExp(
    String.raw`\bbetween\s+${amountPattern()}\s+(?:and|to|-)\s+${amountPattern()}`,
  ));
  if (between) {
    const first = parseAmount(between[1], between[2]);
    const second = parseAmount(between[3], between[4] || between[2]);
    if (first && second) {
      filters.minPrice = Math.min(first, second);
      filters.maxPrice = Math.max(first, second);
      return { filters, ambiguous };
    }
  }

  const range = text.match(new RegExp(
    String.raw`\b${amountPattern()}\s*(?:-|to)\s*${amountPattern()}\b`,
  ));
  if (range && (range[2] || range[4] || /budget|price|under|below|above/.test(text))) {
    const first = parseAmount(range[1], range[2] || range[4]);
    const second = parseAmount(range[3], range[4] || range[2]);
    if (first && second && first !== second) {
      filters.minPrice = Math.min(first, second);
      filters.maxPrice = Math.max(first, second);
      return { filters, ambiguous };
    }
  }

  const max = text.match(new RegExp(
    String.raw`\b(?:under|below|within|upto|up to|max(?:imum)?|less than|cheaper than)\s+${amountPattern()}`,
  ));
  if (max) {
    if (!max[2] && Number(max[1].replace(/,/g, '')) < 10000) ambiguous = true;
    else filters.maxPrice = parseAmount(max[1], max[2]);
  }

  const min = text.match(new RegExp(
    String.raw`\b(?:above|over|more than|at least|min(?:imum)?|starting from)\s+${amountPattern()}`,
  ));
  // Avoid treating "above 200 sq yd" as a price.
  if (min && !/^\s*(?:sq|square)/.test(text.slice(min.index + min[0].length))) {
    if (!min[2] && Number(min[1].replace(/,/g, '')) < 10000) ambiguous = true;
    else filters.minPrice = parseAmount(min[1], min[2]);
  }

  if (!filters.minPrice && !filters.maxPrice && !ambiguous) {
    const budget = text.match(new RegExp(
      String.raw`\b(?:budget|price|cost)\s*(?:is|of|:)?\s*${amountPattern()}`,
    ));
    if (budget) {
      if (!budget[2] && Number(budget[1].replace(/,/g, '')) < 10000) ambiguous = true;
      else filters.maxPrice = parseAmount(budget[1], budget[2]);
    }
  }

  return { filters, ambiguous };
}

function parseSquareYards(query) {
  const text = normalize(query);
  const unit = String.raw`(?:sq\.?\s*(?:yd|yds|yards?)|square yards?)`;
  const filters = {};

  const between = text.match(new RegExp(
    String.raw`\bbetween\s+(\d[\d,]*(?:\.\d+)?)\s+(?:and|to|-)\s+(\d[\d,]*(?:\.\d+)?)\s*${unit}`,
  ));
  if (between) {
    const first = Number(between[1].replace(/,/g, ''));
    const second = Number(between[2].replace(/,/g, ''));
    filters.minSquareYards = Math.min(first, second);
    filters.maxSquareYards = Math.max(first, second);
    return filters;
  }

  const max = text.match(new RegExp(
    String.raw`\b(?:under|below|within|up to|upto|max(?:imum)?|less than)\s+(\d[\d,]*(?:\.\d+)?)\s*${unit}`,
  ));
  if (max) filters.maxSquareYards = Number(max[1].replace(/,/g, ''));

  const min = text.match(new RegExp(
    String.raw`\b(?:above|over|more than|at least|min(?:imum)?)\s+(\d[\d,]*(?:\.\d+)?)\s*${unit}`,
  ));
  if (min) filters.minSquareYards = Number(min[1].replace(/,/g, ''));

  if (!filters.minSquareYards && !filters.maxSquareYards) {
    const exactish = text.match(new RegExp(
      String.raw`\b(\d[\d,]*(?:\.\d+)?)\s*${unit}`,
    ));
    if (exactish) filters.minSquareYards = Number(exactish[1].replace(/,/g, ''));
  }
  return filters;
}

function parseRoadSize(query) {
  const text = normalize(query);
  const match = text.match(
    /\b(under|below|within|up to|max(?:imum)?|above|over|at least|min(?:imum)?)?\s*(\d+(?:\.\d+)?)\s*(?:ft|feet|foot)\s*(?:wide\s*)?road\b/,
  ) || text.match(
    /\broad\s*(?:size\s*)?(under|below|within|up to|max(?:imum)?|above|over|at least|min(?:imum)?)?\s*(\d+(?:\.\d+)?)\s*(?:ft|feet|foot)\b/,
  );
  if (!match) return {};
  const value = Number(match[2]);
  if (['under', 'below', 'within', 'up to', 'max', 'maximum'].includes(match[1])) {
    return { maxRoadSize: value };
  }
  return { minRoadSize: value };
}

function distanceInKm(value) {
  const text = normalize(value);
  if (!text) return null;
  if (/adjacent|on road|frontage|touching/.test(text)) return 0;
  const match = text.match(/(\d+(?:\.\d+)?)\s*(km|kilometers?|kilometres?|m|meters?|metres?)?/);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  if (['m', 'meter', 'meters', 'metre', 'metres'].includes(match[2])) return amount / 1000;
  return amount;
}

function parseFilters(query, properties) {
  const text = normalize(query);
  const filters = {};
  const categories = CATEGORY_RULES
    .filter((rule) => rule.patterns.some((pattern) => pattern.test(text)))
    .map((rule) => rule.category);

  // "land" alone can mean an open plot or agricultural land.
  const ambiguousLand = /\blands?\b/.test(text)
    && !categories.includes('Open Plots')
    && !categories.includes('Agricultural Lands');
  if (categories.length === 1) filters.category = categories[0];
  if (categories.length > 1) filters.categories = categories;

  const wantsSellListings = /\bsell\b/.test(text)
    && /\b(show|find|search|list|browse|properties|property|plots?|listings?)\b/.test(text)
    && !/\b(my|our)\b|\bi want to sell\b|\bsell with\b/.test(text);
  if (/\binvest(?:ment|ing)?\b/.test(text)) filters.purpose = 'invest';
  else if (wantsSellListings) filters.purpose = 'sell';
  else if (/\bbuy\b|\bpurchase\b|\bfor sale\b/.test(text)) filters.purpose = 'buy';

  const facing = FACINGS.find((value) => {
    const normalized = normalize(value);
    return new RegExp(`\\b${normalized.replace(' ', '[- ]')}(?: facing)?\\b`).test(text)
      && (text.includes('facing') || ['east', 'west', 'north', 'south'].includes(normalized));
  });
  if (facing && (text.includes('facing') || /\b(?:only|show|find|plot|property|land|house|villa|flat)\b/.test(text))) {
    filters.roadFacing = facing;
  }

  const bedrooms = text.match(/\b(\d+)\s*(?:bhk|bedrooms?|beds?)\b/);
  if (bedrooms) filters.bedrooms = Number(bedrooms[1]);

  const road = ROAD_RULES.find((rule) => rule.patterns.some((pattern) => pattern.test(text)));
  if (road && /\bnear|close|distance|from|access|beside|around\b/.test(text)) {
    filters.roadAccess = road.key;
    filters.roadAccessLabel = road.label;
    filters.maxRoadDistanceKm = 5;
  }

  Object.assign(filters, parseBudget(query).filters);
  Object.assign(filters, parseSquareYards(query));
  Object.assign(filters, parseRoadSize(query));

  const locationMatches = matchLocations(query, properties);
  let ambiguousLocations = [];
  if (locationMatches.length) {
    const best = locationMatches[0];
    // Different fields can describe the same place/property. Only ask when
    // similarly strong matches point to different property sets.
    const rivals = locationMatches.filter((match) => (
      match.score >= best.score - 3
      && normalize(match.value) !== normalize(best.value)
      && ![...match.propertyIds].some((id) => best.propertyIds.has(id))
    ));
    if (rivals.length && best.score < 100) {
      ambiguousLocations = [best, rivals[0]];
    } else {
      filters.location = {
        field: best.field,
        label: best.label,
        value: best.value,
        normalized: best.normalized,
        score: best.score,
      };
    }
  }

  return {
    filters,
    ambiguousLand,
    ambiguousBudget: parseBudget(query).ambiguous,
    ambiguousLocations,
    hasEntity: Object.keys(filters).length > 0,
  };
}

function mergeFilters(previous, next) {
  const merged = { ...previous, ...next };
  if (next.category) delete merged.categories;
  if (next.categories) delete merged.category;
  if (next.maxPrice && !next.minPrice && previous.minPrice && previous.maxPrice) {
    // A follow-up such as "under 80 lakh" replaces the old upper bound but
    // keeps a previously stated lower bound only if it is still sensible.
    if (previous.minPrice >= next.maxPrice) delete merged.minPrice;
  }
  return merged;
}

function describeFilters(filters) {
  const parts = [];
  if (filters.category) parts.push(filters.category);
  if (filters.categories?.length) parts.push(filters.categories.join(' or '));
  if (filters.purpose) parts.push({ buy: 'Buy', sell: 'Sell', invest: 'Invest' }[filters.purpose]);
  if (filters.location) parts.push(`${filters.location.label}: ${filters.location.value}`);
  if (filters.minPrice && filters.maxPrice) {
    parts.push(`between ${formatBudget(filters.minPrice)} and ${formatBudget(filters.maxPrice)}`);
  } else if (filters.maxPrice) parts.push(`under ${formatBudget(filters.maxPrice)}`);
  else if (filters.minPrice) parts.push(`above ${formatBudget(filters.minPrice)}`);
  if (filters.minSquareYards && filters.maxSquareYards) {
    parts.push(`${filters.minSquareYards}–${filters.maxSquareYards} sq.yd`);
  } else if (filters.minSquareYards) parts.push(`at least ${filters.minSquareYards} sq.yd`);
  else if (filters.maxSquareYards) parts.push(`up to ${filters.maxSquareYards} sq.yd`);
  if (filters.roadFacing) parts.push(`${filters.roadFacing} facing`);
  if (filters.minRoadSize) parts.push(`road at least ${filters.minRoadSize} ft`);
  if (filters.maxRoadSize) parts.push(`road up to ${filters.maxRoadSize} ft`);
  if (filters.bedrooms) parts.push(`${filters.bedrooms} BHK`);
  if (filters.roadAccessLabel) parts.push(`near ${filters.roadAccessLabel} (within 5 km where known)`);
  return parts;
}

function propertyMatches(property, filters) {
  const checks = [];
  const add = (key, ok) => checks.push([key, Boolean(ok)]);

  if (filters.category) add('category', property.category === filters.category);
  if (filters.categories) add('category', filters.categories.includes(property.category));
  if (filters.purpose) add('purpose', property.purpose === filters.purpose);
  if (filters.location) {
    const value = normalize(property[filters.location.field]);
    add('location', value === filters.location.normalized
      || value.includes(filters.location.normalized)
      || filters.location.normalized.includes(value));
  }
  if (filters.minPrice) add('minPrice', Number(property.price) >= filters.minPrice);
  if (filters.maxPrice) add('maxPrice', Number(property.price) <= filters.maxPrice);
  if (filters.minSquareYards) {
    add('minSquareYards', Number(property.total_square_yards) >= filters.minSquareYards);
  }
  if (filters.maxSquareYards) {
    add('maxSquareYards', Number(property.total_square_yards) > 0
      && Number(property.total_square_yards) <= filters.maxSquareYards);
  }
  if (filters.roadFacing) {
    add('roadFacing', normalize(property.road_facing) === normalize(filters.roadFacing));
  }
  if (filters.minRoadSize || filters.maxRoadSize) {
    const roadSize = Number(String(property.road_size || '').match(/\d+(?:\.\d+)?/)?.[0]);
    if (filters.minRoadSize) add('minRoadSize', roadSize >= filters.minRoadSize);
    if (filters.maxRoadSize) add('maxRoadSize', roadSize > 0 && roadSize <= filters.maxRoadSize);
  }
  if (filters.bedrooms) add('bedrooms', Number(property.bedrooms) === filters.bedrooms);
  if (filters.roadAccess) {
    const distance = distanceInKm(property[filters.roadAccess]);
    add('roadAccess', distance !== null && distance <= (filters.maxRoadDistanceKm || 5));
  }
  return checks;
}

function rankProperties(properties, filters) {
  return properties
    .map((property) => {
      const checks = propertyMatches(property, filters);
      const passed = checks.filter(([, ok]) => ok).length;
      const distance = filters.roadAccess
        ? distanceInKm(property[filters.roadAccess])
        : null;
      return {
        property: publicProperty(property),
        checks,
        passed,
        total: checks.length,
        exact: checks.every(([, ok]) => ok),
        distance,
      };
    })
    .sort((a, b) => (
      Number(b.exact) - Number(a.exact)
      || b.passed - a.passed
      || Number(b.property.featured || 0) - Number(a.property.featured || 0)
      || ((a.distance ?? 999) - (b.distance ?? 999))
      || Number(a.property.price || 0) - Number(b.property.price || 0)
    ));
}

function actionsFor(user, extra = []) {
  const panelAction = user && user.role !== 'admin'
    ? { label: 'Customer Panel', to: '/customer-panel' }
    : user?.role === 'admin'
      ? { label: 'Admin', to: '/admin' }
      : { label: 'Log in', to: '/login' };
  return [...extra, panelAction, { label: 'Contact Terraa', to: '/contact' }];
}

function infoAnswer(text, user, context) {
  const normalized = normalize(text);

  if (/\b(owner rate|final rate|negotiable rate|final negotiable|admin rate|secret price)\b/.test(normalized)) {
    return {
      text: 'Owner and final negotiable rates are private Admin-only details, so I cannot show them. I can show the public price, or you can send an enquiry for the latest offer.',
      properties: [],
      actions: actionsFor(user, [{ label: 'Browse properties', to: '/properties' }]),
      context,
    };
  }

  if (/\b(sell|selling)\b.*\b(my|our|property|plot|land|house|flat|villa)\b|\bi want to sell\b|\bsell with\b/.test(normalized)) {
    return {
      text: 'To sell with Terraa Real.in, open Sell and share your property location, size, expected price and phone number. The team will review it and contact you. If you are logged in, the enquiry will also appear in your Customer Panel.',
      properties: [],
      actions: actionsFor(user, [
        { label: 'Sell your property', to: '/sell' },
        { label: 'Browse Sell listings', to: '/properties?purpose=sell' },
      ]),
      context,
    };
  }

  if (/\b(site visit|visit the site|visit property|book a visit|schedule.*visit)\b/.test(normalized)
    && !/\b(show|find|search|near|under|below|above)\b/.test(normalized)) {
    return {
      text: user && user.role !== 'admin'
        ? 'Open any property and use “Request a site visit”, or go to Customer Panel → Site Visits and choose the property, date, time and phone number. You can track or cancel pending/confirmed requests there.'
        : 'Please log in as a customer first. Then open a property and use “Request a site visit”, or use Customer Panel → Site Visits.',
      properties: [],
      actions: actionsFor(user, [
        { label: 'Browse properties', to: '/properties' },
        ...(user && user.role !== 'admin'
          ? [{ label: 'Request site visit', to: '/customer-panel#site-visits' }]
          : []),
      ]),
      context,
    };
  }

  if (/\b(customer panel|my panel|my account|profile|my enquiries|my favourites|my favorites)\b/.test(normalized)) {
    return {
      text: 'The Customer Panel is for logged-in customers. It has your profile, favourite properties, your enquiries and site-visit requests. Admin is separate and only for Terraa staff to manage properties, enquiries and visit statuses.',
      properties: [],
      actions: actionsFor(user),
      context,
    };
  }

  if (/\b(admin panel|admin login|who.*admin|difference.*admin)\b/.test(normalized)) {
    return {
      text: 'Admin is only for Terraa Real.in staff: adding/editing properties and managing enquiries and site visits. Customers use the Customer Panel for profile, favourites, enquiries and site visits.',
      properties: [],
      actions: actionsFor(user),
      context,
    };
  }

  if (/\b(favourite|favorite|save.*property|saved properties|wishlist)\b/.test(normalized)) {
    return {
      text: 'Tap the heart on any property card or property page to save it. Saved properties appear in Customer Panel → Favourites, where you can open or remove them.',
      properties: [],
      actions: actionsFor(user, [{ label: 'Browse properties', to: '/properties' }]),
      context,
    };
  }

  if (/\b(enquir|enquiry|contact|phone number|call you|talk to)\b/.test(normalized)
    && !/\b(show|find|search)\b/.test(normalized)) {
    return {
      text: 'You can send a message from Contact, Sell, or “Enquire about this property” on a property page. If you are logged in, your enquiry is saved in Customer Panel → My Enquiries and Admin can update its status.',
      properties: [],
      actions: actionsFor(user, [{ label: 'Send enquiry', to: '/contact' }]),
      context,
    };
  }

  if (/\b(how.*search|how.*filter|search filter|filters? work)\b/.test(normalized)) {
    return {
      text: 'On Properties, filter by Buy/Sell/Invest, category, village, mandal, district, venture, road facing, square yards, type, bedrooms and budget. You can also ask me, for example: “East-facing open plots near Tellapur under 1 crore”.',
      properties: [],
      actions: actionsFor(user, [{ label: 'Search properties', to: '/properties' }]),
      context,
    };
  }

  if (/\b(categories|category|types of propert|what.*properties.*have)\b/.test(normalized)) {
    return {
      text: 'Terraa Real.in has four categories: Open Plots, Agricultural Lands, Commercial and Residential. Services are Buy, Sell and Invest.',
      properties: [],
      actions: actionsFor(user, [{ label: 'Browse properties', to: '/properties' }]),
      context,
    };
  }

  if (/\b(buy|sell|invest)\b/.test(normalized)
    && /\b(what|how|difference|services?|offer)\b/.test(normalized)) {
    return {
      text: 'Buy: browse properties for sale. Sell: browse Sell listings, or send your own property details through the Sell enquiry. Invest: browse plots, land and properties marked for investment. There is no Rent service.',
      properties: [],
      actions: actionsFor(user, [
        { label: 'Buy', to: '/properties?purpose=buy' },
        { label: 'Sell listings', to: '/properties?purpose=sell' },
        { label: 'Sell your property', to: '/sell' },
        { label: 'Invest', to: '/properties?purpose=invest' },
      ]),
      context,
    };
  }

  if (/^(hi|hello|hey|namaste)\b/.test(normalized)) {
    return {
      text: 'Hello! Ask me to find properties, or ask about Buy, Sell, Invest, favourites, enquiries, site visits or the Customer Panel.',
      properties: [],
      actions: actionsFor(user, [{ label: 'Browse properties', to: '/properties' }]),
      context,
    };
  }

  return null;
}

export function answerChatQuery(query, properties = [], user = null, previousContext = {}) {
  const rawQuery = String(query || '').trim();
  const normalized = normalize(rawQuery);
  const safeProperties = (properties || []).map(publicProperty);
  const context = {
    filters: { ...(previousContext.filters || {}) },
    offset: Number(previousContext.offset || 0),
    lastSearch: Boolean(previousContext.lastSearch),
  };

  if (!rawQuery) {
    return {
      text: 'Please type a question or a property search.',
      properties: [],
      actions: actionsFor(user),
      context,
    };
  }

  if (/^(reset|clear|start again|new search)$/.test(normalized)) {
    return {
      text: 'Search cleared. Tell me the category, location and budget you want.',
      properties: [],
      actions: actionsFor(user, [{ label: 'Browse properties', to: '/properties' }]),
      context: { filters: {}, offset: 0, lastSearch: false },
    };
  }

  const parsed = parseFilters(rawQuery, safeProperties);
  const isShowMore = /\b(show more|more results|next|see more)\b/.test(normalized);
  const isFollowUp = isShowMore
    || /^(only|also|and|near|under|below|above|within|east|west|north|south)\b/.test(normalized)
    || (context.lastSearch && parsed.hasEntity && !/\b(show|find|search|looking for|i want|need)\b/.test(normalized));

  if (isShowMore && context.lastSearch) {
    const ranked = rankProperties(safeProperties, context.filters);
    const exact = ranked.filter((item) => item.exact);
    const pool = exact.length ? exact : ranked.filter((item) => item.passed > 0);
    const nextOffset = context.offset + 3;
    const page = pool.slice(nextOffset, nextOffset + 3);
    if (!page.length) {
      return {
        text: `There are no more ${exact.length ? 'exact matches' : 'closest alternatives'} for: ${describeFilters(context.filters).join(', ') || 'your search'}.`,
        properties: [],
        actions: actionsFor(user, [{ label: 'All properties', to: '/properties' }]),
        context: { ...context, offset: nextOffset },
      };
    }
    return {
      text: `Showing ${nextOffset + 1}–${nextOffset + page.length} of ${pool.length} ${exact.length ? 'exact matches' : 'closest alternatives'} for: ${describeFilters(context.filters).join(', ')}.`,
      properties: page.map((item) => item.property),
      actions: actionsFor(user, [{ label: 'All properties', to: '/properties' }]),
      context: { ...context, offset: nextOffset },
    };
  }

  const info = !isFollowUp ? infoAnswer(rawQuery, user, context) : null;
  if (info && !parsed.hasEntity) return info;
  if (info && /\b(owner rate|final rate|negotiable rate|sell my|i want to sell)\b/.test(normalized)) {
    return info;
  }

  if (parsed.ambiguousBudget) {
    return {
      text: 'Just to be accurate: did you mean lakh or crore? For example, “under 50 lakh” or “under 1 crore”.',
      properties: [],
      actions: actionsFor(user),
      context,
      suggestions: ['Under 50 lakh', 'Under 1 crore'],
    };
  }

  if (parsed.ambiguousLand && !context.filters.category) {
    return {
      text: 'By “land”, do you mean Open Plots or Agricultural Lands?',
      properties: [],
      actions: actionsFor(user),
      context: { ...context, pendingQuery: rawQuery },
      suggestions: ['Open plots', 'Agricultural lands'],
    };
  }

  if (parsed.ambiguousLocations.length) {
    const [first, second] = parsed.ambiguousLocations;
    return {
      text: `I found two similar places. Did you mean ${first.value} (${first.label}) or ${second.value} (${second.label})?`,
      properties: [],
      actions: actionsFor(user),
      context,
      suggestions: [first.value, second.value],
    };
  }

  const wantsSearch = parsed.hasEntity
    || /\b(show|find|search|looking for|properties|property|plots?|lands?|house|flat|villa|commercial|residential)\b/.test(normalized);

  if (!wantsSearch) {
    if (info) return info;
    return {
      text: 'I could not understand that fully. I can help find properties by category, location, budget, square yards and facing, or explain enquiries, site visits and the Customer Panel. For anything complex, please send a Contact enquiry.',
      properties: [],
      actions: actionsFor(user, [
        { label: 'Send enquiry', to: '/contact' },
        { label: 'Browse properties', to: '/properties' },
      ]),
      context,
      suggestions: CHATBOT_SUGGESTIONS.slice(0, 3),
    };
  }

  let filters;
  if (previousContext.pendingQuery && parsed.filters.category) {
    const pending = parseFilters(previousContext.pendingQuery, safeProperties).filters;
    filters = mergeFilters(pending, parsed.filters);
  } else if (isFollowUp && context.lastSearch) {
    filters = mergeFilters(context.filters, parsed.filters);
  } else {
    filters = parsed.filters;
  }

  const ranked = rankProperties(safeProperties, filters);
  const exact = ranked.filter((item) => item.exact);
  const filterText = describeFilters(filters).join(', ') || 'all public properties';

  if (exact.length) {
    const page = exact.slice(0, 3);
    return {
      text: `I understood: ${filterText}. I found ${exact.length} exact match${exact.length === 1 ? '' : 'es'}. Showing ${page.length}${exact.length > page.length ? ' — ask “show more” for the next ones' : ''}.`,
      properties: page.map((item) => item.property),
      actions: actionsFor(user, [{ label: 'Open property search', to: '/properties' }]),
      context: { filters, offset: 0, lastSearch: true },
    };
  }

  const closest = ranked.filter((item) => item.passed > 0).slice(0, 3);
  if (closest.length) {
    return {
      text: `I understood: ${filterText}. I found no exact match in the current public listings. These are the closest alternatives only — they do not match every filter. You can broaden the search or send an enquiry and Terraa can help.`,
      properties: closest.map((item) => item.property),
      actions: actionsFor(user, [
        { label: 'Send enquiry', to: '/contact' },
        { label: 'All properties', to: '/properties' },
      ]),
      context: { filters, offset: 0, lastSearch: true },
    };
  }

  return {
    text: `I understood: ${filterText}. I found no exact match and no close alternative in the current public listings. Please try a nearby location or a wider budget, or send a Contact enquiry.`,
    properties: [],
    actions: actionsFor(user, [
      { label: 'Send enquiry', to: '/contact' },
      { label: 'All properties', to: '/properties' },
    ]),
    context: { filters, offset: 0, lastSearch: true },
  };
}

export const __chatbotTest = {
  normalize,
  parseFilters,
  describeFilters,
  distanceInKm,
  formatBudget,
  titleCase,
};

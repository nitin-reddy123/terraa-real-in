// Shared property serialization.
//
// Owner and final negotiable rates are commercially sensitive. Public
// responses are built by explicitly omitting those columns; only the
// admin serializer includes them.

const { normalizeImageUrl, splitImageValues } = require('./imageUrls');

const ADMIN_ONLY_FIELDS = [
  'owner_rate_per_sq_yard',
  'final_negotiable_rate_per_sq_yard',
];

function parseImageUrls(row) {
  const urls = [];
  const add = (value) => {
    const url = normalizeImageUrl(value);
    if (url && !urls.includes(url)) urls.push(url);
  };

  if (Array.isArray(row.image_urls)) {
    row.image_urls.forEach(add);
  } else if (typeof row.image_urls === 'string' && row.image_urls.trim()) {
    try {
      const parsed = JSON.parse(row.image_urls);
      if (Array.isArray(parsed)) splitImageValues(parsed).forEach(add);
      else splitImageValues(row.image_urls).forEach(add);
    } catch {
      splitImageValues(row.image_urls).forEach(add);
    }
  }
  add(row.image_url);
  return urls;
}

function categoryForType(type) {
  const normalized = String(type || '').trim().toLowerCase();
  if (normalized.includes('agricultur') || normalized.includes('farm')) return 'Agricultural Lands';
  if (normalized.includes('plot') || normalized.includes('land')) return 'Open Plots';
  if (['commercial', 'office', 'shop', 'retail', 'warehouse'].some((word) => normalized.includes(word))) {
    return 'Commercial';
  }
  return 'Residential';
}

function serializeProperty(row, { admin = false } = {}) {
  if (!row) return row;
  const property = { ...row };
  if (!admin) {
    for (const field of ADMIN_ONLY_FIELDS) delete property[field];
  }

  const images = parseImageUrls(row);
  property.category = property.category || categoryForType(property.type);
  property.location_name = property.location_name || property.area || '';
  property.images = images;
  property.image_urls = images;
  property.image_url = images[0] || '';
  return property;
}

function serializePublicProperty(row) {
  return serializeProperty(row, { admin: false });
}

function serializeAdminProperty(row) {
  return serializeProperty(row, { admin: true });
}

module.exports = {
  ADMIN_ONLY_FIELDS,
  categoryForType,
  parseImageUrls,
  serializeAdminProperty,
  serializePublicProperty,
};

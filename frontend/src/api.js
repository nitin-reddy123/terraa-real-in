// Small helper for talking to the backend API.
// The login token is kept in localStorage and sent with each request.
const TOKEN_KEY = 'terraa_token';
const USER_KEY = 'terraa_user';

export const authStore = {
  getToken: () => localStorage.getItem(TOKEN_KEY),
  getUser: () => {
    try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; }
  },
  save: (token, user) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  saveUser: (user) => {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
};

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export async function api(path, options = {}) {
  const token = authStore.getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

export const PROPERTY_CATEGORIES = [
  'Open Plots',
  'Agricultural Lands',
  'Commercial',
  'Residential',
];

// Google Drive share links open an HTML preview page, not the image.
// Convert them to Drive's thumbnail image endpoint (file must be shared
// as "Anyone with the link") so cards/gallery can display them.
export function normalizeImageUrl(value) {
  const url = String(value || '').trim().replace(/^["'[\(]+|["'\]),]+$/g, '');
  if (!url) return '';
  let parsed;
  try { parsed = new URL(url); } catch { return url; }
  const host = parsed.hostname.toLowerCase();
  if (!['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com'].includes(host)) return url;
  const id = parsed.pathname.match(/\/file\/d\/([A-Za-z0-9_-]+)/)?.[1]
    || parsed.searchParams.get('id');
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return url;
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1600`;
}

export function parseImageInput(value) {
  const values = [];
  const add = (item) => {
    if (Array.isArray(item)) item.forEach(add);
    else if (item !== undefined && item !== null && String(item).trim()) {
      String(item).split(/[\s,]+/).forEach((part) => {
        const url = normalizeImageUrl(part);
        if (url && !values.includes(url)) values.push(url);
      });
    }
  };
  add(value);
  return values;
}

export function propertyImages(property) {
  const values = [];
  [property?.images, property?.image_urls, property?.image_url].forEach((value) => {
    parseImageInput(value).forEach((url) => {
      if (!values.includes(url)) values.push(url);
    });
  });
  return values;
}

export const PROPERTY_PURPOSES = [
  { value: 'buy', label: 'Buy' },
  { value: 'sell', label: 'Sell' },
  { value: 'invest', label: 'Invest' },
];

export function propertyPurposeLabel(property) {
  return PROPERTY_PURPOSES.find((item) => item.value === property?.purpose)?.label || 'Buy';
}

export function propertyMapsQuery(property) {
  return [
    property?.venture_name,
    property?.location_name || property?.area,
    property?.area,
    property?.village,
    property?.mandal,
    property?.district,
    property?.city,
    property?.state,
  ].map((value) => String(value || '').trim()).filter(Boolean)
    .filter((value, index, all) => all.findIndex(
      (item) => item.toLowerCase() === value.toLowerCase(),
    ) === index)
    .join(', ');
}

export function propertyMapsUrl(property) {
  const query = propertyMapsQuery(property);
  return query
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    : '';
}

export function propertyLocation(property) {
  return [
    property?.location_name || property?.area,
    property?.village,
    property?.mandal,
    property?.district,
    property?.state,
  ].filter(Boolean).filter((value, index, all) => all.indexOf(value) === index).join(', ');
}

export function formatMoney(value) {
  const amount = Number(value) || 0;
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1).replace(/\.0$/, '')} Lakh`;
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatPrice(property) {
  return formatMoney(property?.price);
}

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

export function propertyImages(property) {
  const values = [];
  const add = (value) => {
    if (Array.isArray(value)) value.forEach(add);
    else if (value && !values.includes(value)) values.push(value);
  };
  add(property?.images);
  add(property?.image_urls);
  add(property?.image_url);
  return values;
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

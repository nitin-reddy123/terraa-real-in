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

export function formatPrice(property) {
  const price = Number(property.price);
  if (property.purpose === 'rent') {
    return `₹${price.toLocaleString('en-IN')} / month`;
  }
  if (price >= 10000000) return `₹${(price / 10000000).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  if (price >= 100000) return `₹${(price / 100000).toFixed(1).replace(/\.0$/, '')} Lakh`;
  return `₹${price.toLocaleString('en-IN')}`;
}

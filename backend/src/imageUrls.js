// Normalize pasted image links so customer pages can display them.
// Google Drive share/view links return an HTML page, not image bytes;
// Drive's thumbnail endpoint serves the image itself (the file must be
// shared as "Anyone with the link").
function normalizeImageUrl(value) {
  const url = String(value || '').trim().replace(/^["'\[(]+|["'\]),]+$/g, '');
  if (!url) return '';
  let parsed;
  try { parsed = new URL(url); } catch { return url; }
  const host = parsed.hostname.toLowerCase();
  if (!['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com'].includes(host)) {
    return url;
  }
  const pathMatch = parsed.pathname.match(/\/file\/d\/([A-Za-z0-9_-]+)/);
  const id = pathMatch?.[1] || parsed.searchParams.get('id');
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return url;
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1600`;
}

function splitImageValues(value, out = []) {
  if (Array.isArray(value)) value.forEach((item) => splitImageValues(item, out));
  else if (value !== undefined && value !== null && String(value).trim()) {
    String(value).split(/[\s,]+/).forEach((part) => { if (part.trim()) out.push(part.trim()); });
  }
  return out;
}

module.exports = { normalizeImageUrl, splitImageValues };

const PUBLIC_R2_BASE = 'https://cdn.unismusic.com';

const API_BASE_URL = typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
  ? import.meta.env.VITE_API_BASE_URL
  : 'http://localhost:8080';

/**
 * Safely encode a URL — handles spaces and special chars in filenames
 * without double-encoding URLs that are already partially encoded.
 */
function safeEncode(url) {
  // Decode first to avoid double-encoding (e.g. %20 → %2520),
  // then re-encode the whole thing.
  try {
    return encodeURI(decodeURI(url));
  } catch {
    // decodeURI can throw on malformed percent sequences — just encode raw
    return encodeURI(url);
  }
}

export function buildUrl(url) {
  if (!url || typeof url !== 'string') return null;

  const cleaned = url.trim();
  if (!cleaned) return null;

  // ── Private R2 → rewrite to public CDN ──
  if (cleaned.includes('r2.cloudflarestorage.com')) {
    // Pattern 3: .../unis-media/<folder>/filename.ext — uploads/, motion/
    //   (motion covers) or any folder the backend adds later. The CDN serves
    //   the bucket's contents at its root, so the bucket name is dropped.
    const unisBucketIndex = cleaned.indexOf('/unis-media/');
    if (unisBucketIndex !== -1) {
      const relativePath = cleaned.slice(unisBucketIndex + '/unis-media'.length);
      return safeEncode(`${PUBLIC_R2_BASE}${relativePath}`);
    }

    // Pattern 4: .../uploads/filename.ext (no unis-media prefix)
    const uploadsIndex = cleaned.indexOf('/uploads/');
    if (uploadsIndex !== -1) {
      const relativePath = cleaned.slice(uploadsIndex);
      return safeEncode(`${PUBLIC_R2_BASE}${relativePath}`);
    }

    // Fallback: unknown private R2 structure
    try {
      const urlObj = new URL(cleaned);
      return safeEncode(`${PUBLIC_R2_BASE}${urlObj.pathname}`);
    } catch {
      return safeEncode(cleaned);
    }
  }

  // ── Already a full URL (public R2 or any other CDN) → encode and pass through ──
  if (cleaned.startsWith('http')) return safeEncode(cleaned);

  // ── Relative path → prepend API origin ──
  // The API base may end in /api (axios sends its request paths under it),
  // but static media is served at the server root (/uploads/...), NOT under
  // /api. Stripping a trailing /api here prevents 404s on every relative
  // media path in production, where VITE_API_BASE_URL includes it.
  const mediaBase = API_BASE_URL.replace(/\/api\/?$/, '');
  const separator = cleaned.startsWith('/') ? '' : '/';
  return safeEncode(`${mediaBase}${separator}${cleaned}`);
}

export default buildUrl;
// src/utils/lyricSearch.js
// ─────────────────────────────────────────────────────────────
// Find a song by a line of its lyrics: GET /v1/search/lyrics.
//
// Kept apart from the normal search calls on purpose. Title, artist and
// place results come from /v1/search as before; lyric matches are fetched
// on their own and shown in their own "From the lyrics" section under them,
// so a lyric match never pushes the song someone named down the list.
//
//   lyricWords(text)               → how many words were typed (same clean-up
//                                    as the server: punctuation doesn't count)
//   canSearchLyrics(text)          → true at 3 words or more (Spotify's rule)
//   fetchLyricMatches(text, opts)  → [{ songId, title, artistId, artistName,
//                                    artworkUrl, jurisdiction, line,
//                                    matchStart, matchEnd }]
//                                    or [] for short text or any failure.
// ─────────────────────────────────────────────────────────────
import { apiCall } from '../components/axiosInstance';

export const LYRIC_MIN_WORDS = 3;

export function lyricWords(text) {
  const clean = String(text || '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return clean ? clean.split(' ').length : 0;
}

export function canSearchLyrics(text) {
  return lyricWords(text) >= LYRIC_MIN_WORDS;
}

export async function fetchLyricMatches(text, { jurisdictionId = null, limit = 6 } = {}) {
  const q = String(text || '').trim();
  if (!canSearchLyrics(q)) return [];
  const params = new URLSearchParams({ q, limit: String(limit) });
  if (jurisdictionId) params.set('jurisdictionId', jurisdictionId);
  try {
    const res = await apiCall({ method: 'get', url: `/v1/search/lyrics?${params.toString()}`, useCache: false });
    return Array.isArray(res?.data) ? res.data : [];
  } catch (err) {
    // An extra on top of normal search: fail quietly with no lyric matches.
    console.warn('[LyricSearch] action=fetch status=fail', err?.message);
    return [];
  }
}

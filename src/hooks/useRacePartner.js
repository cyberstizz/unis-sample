// ─────────────────────────────────────────────────────────────────────────────
// A race with one entry in it shares the screen with whoever goes with it: a
// song with the artist who made it, an artist with their song. The names from
// the standings show right away; the photo, bio and followers fill in after.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { apiCall } from '../components/axiosInstance';
import { buildUrl } from '../utils/buildUrl';
import { nameOf } from '../utils/displayName';

/** The first sentence (or line) of a bio. */
export const firstLine = (bio) => {
  const text = String(bio || '').trim();
  if (!text) return '';
  const line = text.split(/\n+/)[0];
  const sentence = line.match(/^.*?[.!?](\s|$)/);
  return (sentence ? sentence[0] : line).trim();
};

/** The artist behind a song: { id, name, photo, area, bio, followers }. */
export function useRaceArtist(artistId, name = '') {
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (!artistId) return undefined;
    let alive = true;
    Promise.all([
      apiCall({ method: 'get', url: `/v1/users/profile/${artistId}` }),
      apiCall({ method: 'get', url: `/v1/users/${artistId}/followers/count` }).catch(() => null),
    ])
      .then(([profile, followers]) => {
        if (!alive) return;
        const a = profile?.data || {};
        setFound({
          id: artistId,
          name: nameOf(a),
          photo: a.photoUrl ? buildUrl(a.photoUrl) : null,
          area: a.jurisdiction?.name || '',
          bio: firstLine(a.bio),
          followers: followers?.data?.count ?? null,
        });
      })
      .catch((err) => console.error('[race] artist load failed (name only):', err?.message || err));
    return () => { alive = false; };
  }, [artistId]);

  if (!artistId) return null;
  const base = { id: artistId, name: name || 'Artist', photo: null, area: '', bio: '', followers: null };
  return found?.id === artistId ? { ...base, ...found, name: found.name || base.name } : base;
}

const toEntry = (s, artistId, artistName) => ({
  id: s.songId || s.id,
  type: 'song',
  name: s.title || 'Untitled',
  artistName,
  artistId,
  artwork: s.artworkUrl ? buildUrl(s.artworkUrl) : null,
  fileUrl: s.fileUrl ? buildUrl(s.fileUrl) : null,
});

/** An artist's song: the one they feature, else their most played. */
export function useArtistSong(artistId, artistName = '') {
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (!artistId) return undefined;
    let alive = true;
    const mostPlayed = () => apiCall({ method: 'get', url: `/v1/media/songs/artist/${artistId}` })
      .then((res) => (Array.isArray(res.data) ? res.data : []).filter((s) => s?.fileUrl)
        .sort((a, b) => (b.playCount || 0) - (a.playCount || 0))[0] || null);
    apiCall({ method: 'get', url: `/v1/users/${artistId}/default-song` })
      .then((res) => (res.data?.songId ? res.data : mostPlayed()))
      .catch(mostPlayed)                                  // 404: they haven't picked one
      .then((song) => { if (alive) setFound({ forId: artistId, song: song ? toEntry(song, artistId, artistName) : null }); })
      .catch((err) => {
        console.error('[race] artist song load failed:', err?.message || err);
        if (alive) setFound({ forId: artistId, song: null });
      });
    return () => { alive = false; };
  }, [artistId, artistName]);
  return found?.forId === artistId ? found.song : null;
}

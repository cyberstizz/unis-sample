// Small facts about songs and playlists, worded the same on Home and the Feed.
import { buildUrl } from './buildUrl';

/**
 * A song's length for the screen: 150000 → "2:30".
 *
 * The server stores and sends song lengths in milliseconds (Song.duration), and
 * the player, the queue and the song page all read them that way. Should a
 * length ever arrive in seconds it still reads right: no song is shorter than
 * ten seconds, so 10,000 or less can only be seconds.
 */
export function songLength(duration) {
  const n = Number(duration) || 0;
  const secs = Math.round(n > 10000 ? n / 1000 : n);
  if (secs <= 0) return '';
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

/** "1,204 followers", or nothing at all when there are none. */
export const followersLine = (n) => (n ? `${Number(n).toLocaleString('en-US')} follower${Number(n) === 1 ? '' : 's'}` : '');

/** A playlist's own cover, else its first songs' covers (four make a mosaic). */
export const playlistArts = (p) => {
  const own = buildUrl(p?.coverImageUrl);
  if (own) return [own];
  const arts = (p?.firstFourArtworks || []).map((u) => buildUrl(u)).filter(Boolean);
  return arts.length >= 4 ? arts.slice(0, 4) : arts.slice(0, 1);
};

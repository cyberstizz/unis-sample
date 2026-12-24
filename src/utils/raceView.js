// ─────────────────────────────────────────────────────────────────────────────
// raceView.js: what a race shows right now. One set of rules for Home and the
// Feed (Dec 2026).
//
//   • A race is never empty. Until someone scores, the server sends the last
//     finished race (state PREVIOUS_FINAL), in full order: points first, then
//     the tiebreaks, all the way down to seniority. Its top three show as they
//     are, even when nobody scored in that race either.
//   • One entry with points: that song beside the artist who made it. No
//     percentage and no paint. A race never shows one title by itself.
//   • Two or three: the painted race. The paint is wet while the race is live
//     and dry once it's final.
//   • A share is only ever shown when at least two entries have points, and
//     never on an entry with none.
//   • A place with no songs yet shows Harlem's race instead of a blank.
// ─────────────────────────────────────────────────────────────────────────────
import { fetchStandings } from './standings';
import { JURISDICTION_IDS } from './idMappings';

/** The widest open place: what a place without songs of its own falls back to. */
export const WIDEST_PLACE = { id: JURISDICTION_IDS.harlem, name: 'Harlem', key: 'harlem' };

// Without any points to go by, first place still gets the biggest share of the card.
const EVEN_WEIGHTS = { 2: [0.58, 0.42], 3: [0.46, 0.3, 0.24] };

/**
 * A place's standings, or Harlem's when that place has nobody to rank yet.
 * The board comes back with `place`: the one it is really about.
 */
export async function fetchRace({ type, place, period = 'daily', limit = 50 }) {
  const ask = (p) => fetchStandings({ type, jurisdictionId: p.id, genre: 'all', period, limit });
  const board = await ask(place);
  if (board.entries.length || place.id === WIDEST_PLACE.id) return { ...board, place };
  try {
    const wider = await ask(WIDEST_PLACE);
    if (wider.entries.length) return { ...wider, place: WIDEST_PLACE };
  } catch (err) {
    console.error('[race] the Harlem-wide race could not load either:', err?.message || err);
  }
  return { ...board, place };
}

/**
 * Board → what to draw.
 *   mode     'race' two or three entries · 'solo' one · 'none' nobody to rank
 *   entries  at most three, in the server's order
 *   live     false once this is the last finished race
 *   shares   each entry's share of every point in the race, in percent (null
 *            for an entry without points); null when shares would mean nothing
 *   weights  how much of the card each one gets, adding up to 1; first place
 *            never gets less than second
 */
export function raceView(board, size = 3) {
  const all = board?.entries || [];
  const live = (board?.state || 'LIVE') === 'LIVE';
  const scored = all.filter((e) => e.points > 0);
  const entries = (live && scored.length ? scored : all).slice(0, size);
  const mode = entries.length === 0 ? 'none' : entries.length === 1 ? 'solo' : 'race';

  const shownWithPoints = entries.filter((e) => e.points > 0).length;
  const total = scored.reduce((sum, e) => sum + e.points, 0);
  const shares = mode === 'race' && shownWithPoints >= 2
    ? entries.map((e) => (e.points > 0 ? Math.max(1, Math.round((e.points / total) * 100)) : null))
    : null;

  let weights = [];
  if (mode === 'race') {
    // The recorded winner stays first even if someone below has more points
    // now, so nobody is drawn bigger than the entry above them.
    const drawn = entries.map((_, i) => Math.max(...entries.slice(i).map((e) => e.points || 0)));
    const sum = drawn.reduce((a, b) => a + b, 0);
    weights = sum > 0 ? drawn.map((p) => p / sum) : EVEN_WEIGHTS[entries.length] || entries.map(() => 1 / entries.length);
  }

  return { mode, live, entries, shares, weights };
}

/**
 * How much room a name needs, in letters: capitals and digits count for more,
 * thin letters for less. `word` is the longest word, `line` the whole name.
 */
export function nameSize(name) {
  const letters = (s) => [...s].reduce((n, ch) => {
    if (/[A-Z0-9@#&%WMwm]/.test(ch)) return n + 1.22;
    if (/[iljtfr1.,'’!:;|()\s]/.test(ch)) return n + 0.62;
    return n + 1;
  }, 0);
  const text = String(name || '').trim() || '?';
  return {
    word: Math.max(1, Math.round(Math.max(...text.split(/\s+/).map(letters)) * 10) / 10),
    line: Math.max(1, Math.round(letters(text) * 10) / 10),
  };
}

/** The type size (px) that keeps a name inside `width` on at most `lines` lines. */
export function fitName(name, { width, max, min, lines = 2 }) {
  const { word, line } = nameSize(name);
  const letter = 0.54;                                  // one letter, as a share of the type size
  const byWord = width / (word * letter);
  const byLines = (width * lines * 0.84) / (line * letter);  // lines never break perfectly full
  return Math.round(Math.max(min, Math.min(max, byWord, byLines)));
}

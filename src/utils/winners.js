// ─────────────────────────────────────────────────────────────────────────────
// winners.js — past winners for the Charts page's Winners tab.
//
//   fetchWinners   GET /v1/awards/past, one row per closed period, newest first
//   fetchFinalTop  GET /v1/awards/period-leaderboard, a closed period's top 5
//
// PERIOD SAFETY (see periodBounds.js)
//   period-leaderboard writes an Award row when one is missing, so asking it
//   about an open period would lock in a winner from partial data.
//   fetchFinalTop refuses any period that hasn't closed. The rows it is given
//   come from /past, which only holds closed periods, so this is the backstop.
// ─────────────────────────────────────────────────────────────────────────────

import { apiCall } from '../components/axiosInstance';
import { buildUrl } from './buildUrl';
import { GENRE_IDS, INTERVAL_IDS } from './idMappings';
import { getPeriodRange, isPeriodComplete, toLocalISO, fromLocalISO } from './periodBounds';
import { nameOf } from './displayName';

// How many periods back one request covers, per interval.
const FETCH_PERIODS = { daily: 45, weekly: 52, monthly: 24, quarterly: 12, midterm: 8, annual: 6 };
const STEP_DAYS = { daily: 1, weekly: 7, monthly: 30, quarterly: 91, midterm: 182, annual: 365 };

const PLACES = new Set(['harlem', 'uptown-harlem', 'downtown-harlem']);

/** "Downtown Harlem" → "downtown-harlem", the Charts page's place key; null for places it doesn't cover. */
export const placeKey = (name) => {
  const key = String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return PLACES.has(key) ? key : null;
};

/** Words for each interval: "Song of the Week", "2 weeks running", "Earlier weeks". */
export const PERIOD_WORDS = {
  daily:     { name: 'Day',       noun: 'day',       nouns: 'days' },
  weekly:    { name: 'Week',      noun: 'week',      nouns: 'weeks' },
  monthly:   { name: 'Month',     noun: 'month',     nouns: 'months' },
  quarterly: { name: 'Quarter',   noun: 'quarter',   nouns: 'quarters' },
  midterm:   { name: 'Half-year', noun: 'half-year', nouns: 'half-years' },
  annual:    { name: 'Year',      noun: 'year',      nouns: 'years' },
};
export const wordsFor = (period) => PERIOD_WORDS[period] || PERIOD_WORDS.weekly;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A closed period as people say it. award_date is the period's last day.
 *   weekly "Nov 30 – Dec 6", monthly "November 2026", quarterly "Q4 2026".
 * The current year is left off day and week labels.
 */
export function periodLabel(period, awardDate, now = new Date()) {
  const end = fromLocalISO(awardDate);
  if (!end) return '';
  const thisYear = end.getFullYear() === now.getFullYear();
  const day = (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  const yr = thisYear ? '' : `, ${end.getFullYear()}`;
  switch (period) {
    case 'daily':
      return `${day(end)}${yr}`;
    case 'weekly': {
      const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6);
      const tail = start.getMonth() === end.getMonth() ? String(end.getDate()) : day(end);
      return `${day(start)} – ${tail}${yr}`;
    }
    case 'monthly':
      return end.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    case 'quarterly':
      return `Q${Math.floor(end.getMonth() / 3) + 1} ${end.getFullYear()}`;
    case 'midterm':
      return `${end.getMonth() < 6 ? 'First' : 'Second'} half ${end.getFullYear()}`;
    case 'annual':
      return String(end.getFullYear());
    default:
      return '';
  }
}

/** Award row → what the Winners tab renders. null when the song or artist was deleted. */
export function normalizeAward(award, period) {
  if (!award) return null;
  const type = award.targetType === 'artist' ? 'artist' : 'song';
  const base = {
    id: award.awardId,
    awardDate: award.awardDate,
    label: periodLabel(period, award.awardDate),
    type,
    votes: award.votesCount || 0,
    points: award.totalPoints || 0,
    genreId: award.genre?.genreId || null,
    genre: award.genre?.name || '',
    quiet: award.determinationMethod === 'NO_ACTIVITY',
  };
  if (type === 'song') {
    if (!award.song) return null;
    return {
      ...base,
      targetId: award.song.songId,
      name: award.song.title || 'Untitled',
      artistName: nameOf(award.song.artist) || '',
      artistId: award.song.artist?.userId || null,
      artwork: buildUrl(award.song.artworkUrl) || null,
      fileUrl: buildUrl(award.song.fileUrl) || null,
    };
  }
  if (!award.user) return null;
  return {
    ...base,
    targetId: award.user.userId,
    name: award.user.username || 'Unknown artist',
    artistName: '',
    artistId: award.user.userId,
    artwork: buildUrl(award.user.photoUrl) || null,
    fileUrl: null,
  };
}

/**
 * Back-to-back wins. Rows are newest first; the newest row of each run gets
 * `streak` = how many periods in a row it covers (0 when it's a single win).
 */
export function withStreaks(rows) {
  const runs = new Array(rows.length).fill(1);
  for (let i = rows.length - 2; i >= 0; i -= 1) {
    if (rows[i].targetId === rows[i + 1].targetId) runs[i] = runs[i + 1] + 1;
  }
  return rows.map((r, i) => ({
    ...r,
    streak: runs[i] > 1 && (i === 0 || rows[i - 1].targetId !== r.targetId) ? runs[i] : 0,
  }));
}

/**
 * Closed-period winners, newest first.
 *   genre 'all' → one winner per period (the most-voted genre's winner)
 *   before      'YYYY-MM-DD' — start the list at the period holding this date
 */
export async function fetchWinners({ type, jurisdictionId, genre = 'all', period = 'weekly', before = null, now = new Date() }) {
  const end = (before && fromLocalISO(before)) || now;
  const start = new Date(end);
  start.setDate(start.getDate() - (FETCH_PERIODS[period] || 52) * (STEP_DAYS[period] || 7));

  const params = new URLSearchParams();
  params.set('type', type);
  params.set('startDate', toLocalISO(start));
  params.set('endDate', before ? getPeriodRange(before, period).endDate || toLocalISO(end) : toLocalISO(end));
  params.set('jurisdictionId', jurisdictionId);
  params.set('intervalId', INTERVAL_IDS[period] || INTERVAL_IDS.weekly);
  const genreId = genre && genre !== 'all' ? GENRE_IDS[genre] : null;
  if (genreId) params.set('genreId', genreId);

  const res = await apiCall({ method: 'get', url: `/v1/awards/past?${params.toString()}` });

  // With no genre, each period can come back once per genre. Rows arrive
  // date DESC, votes DESC, so the first row for a date is the one to keep.
  const byDate = new Map();
  (Array.isArray(res.data) ? res.data : []).forEach((a) => {
    if (a?.awardDate && !byDate.has(a.awardDate)) byDate.set(a.awardDate, a);
  });
  const rows = [...byDate.values()]
    .map((a) => normalizeAward(a, period))
    .filter(Boolean)
    .filter((r) => isPeriodComplete(r.awardDate, period, now));
  return withStreaks(rows);
}

/**
 * A closed period's final top 5. Returns null for an open period (never
 * requested) or when there's no genre to ask about.
 */
export async function fetchFinalTop({ winner, period, jurisdictionId, genre = 'all', now = new Date() }) {
  if (!winner?.awardDate || !isPeriodComplete(winner.awardDate, period, now)) return null;
  const genreId = winner.genreId || (genre !== 'all' ? GENRE_IDS[genre] : null);
  if (!genreId) return null;
  const { startDate, endDate } = getPeriodRange(winner.awardDate, period);
  if (!startDate || !endDate) return null;

  const params = new URLSearchParams({
    type: winner.type,
    startDate,
    endDate,
    jurisdictionId,
    genreId,
    intervalId: INTERVAL_IDS[period] || INTERVAL_IDS.weekly,
    limit: '5',
  });
  const res = await apiCall({ method: 'get', url: `/v1/awards/period-leaderboard?${params.toString()}` });
  const rows = res.data?.leaderboard || [];
  return rows.slice(0, 5).map((r, i) => ({
    rank: r.rank || i + 1,
    id: r.targetId,
    name: r.title || r.artist || 'Unknown',
    points: Number(r.totalPoints ?? r.weightedPoints ?? 0),
  }));
}

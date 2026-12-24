// src/utils/awardText.js — an award's words, the same everywhere a card shows.

const UNITS = { daily: 'Day', weekly: 'Week', monthly: 'Month', quarterly: 'Quarter', midterm: 'Half-Year', annual: 'Year' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const short = (m) => MONTHS[m].slice(0, 3);
const key = (interval) => String(interval || '').toLowerCase();

/** "Artist of the Week", "Song of the Half-Year". */
export const awardName = (type, interval) =>
  `${String(type).toLowerCase() === 'song' ? 'Song' : 'Artist'} of the ${UNITS[key(interval)] || 'Day'}`;

/** "Harlem", "Harlem Rap" for a genre's own race. */
export const awardPlace = (place, genre) =>
  [place, genre ? genre.charAt(0).toUpperCase() + genre.slice(1) : ''].filter(Boolean).join(' ');

/**
 * When it was won, from the last day of the winning period:
 *   "Dec 9" · "Dec 7 to 13" · "December" · "Oct to Dec" · "2026"
 * year: true adds the year; otherwise it shows only once it isn't this year's.
 */
export function awardPeriod(interval, isoDate, { year = false } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate || '');
  if (!m) return '';
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const showYear = year || y !== new Date().getFullYear();
  const withYear = (text, comma) => (showYear ? `${text}${comma ? ',' : ''} ${y}` : text);
  switch (key(interval)) {
    case 'weekly': {
      const end = new Date(Date.UTC(y, mo, d));
      const start = new Date(end.getTime() - 6 * 86400000);
      const from = `${short(start.getUTCMonth())} ${start.getUTCDate()}`;
      return withYear(`${from} to ${start.getUTCMonth() === mo ? d : `${short(mo)} ${d}`}`, true);
    }
    case 'monthly': return withYear(MONTHS[mo], false);
    case 'quarterly': return withYear(`${short(Math.floor(mo / 3) * 3)} to ${short(Math.floor(mo / 3) * 3 + 2)}`, false);
    case 'midterm': return withYear(mo < 6 ? 'Jan to Jun' : 'Jul to Dec', false);
    case 'annual': return String(y);
    default: return withYear(`${short(mo)} ${d}`, true);
  }
}

/** "", ", won twice", ", won 3 times". */
export const timesWon = (count) => (count > 2 ? `, won ${count} times` : count === 2 ? ', won twice' : '');

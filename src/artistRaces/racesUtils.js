// src/artistRaces/racesUtils.js
// Shared by the dashboard's Races tab (Dec 2026 craft pass, Drop 4).
import { fmt } from '../artistFans/fansUtils';

// `vote` is what one vote in that race is worth (RankingService VOTE_WEIGHTS);
// a like is always 5 points and a play 1.
export const RACES = [
  { key: 'daily', label: 'Today', small: 'Today', vote: 10, now: 'today', last: 'yesterday' },
  { key: 'weekly', label: 'Week', small: 'Week', vote: 20, now: 'this week', last: 'last week' },
  { key: 'monthly', label: 'Month', small: 'Month', vote: 25, now: 'this month', last: 'last month' },
  { key: 'quarterly', label: 'Quarter', small: 'Qtr', vote: 60, now: 'this quarter', last: 'last quarter' },
  { key: 'midterm', label: 'Half', small: 'Half', vote: 200, now: 'this half', last: 'last half' },
  { key: 'annual', label: 'Year', small: 'Year', vote: 250, now: 'this year', last: 'last year' },
];
export const LIKE = 5;

export function ordinal(n) {
  const v = n % 100;
  const end = v >= 11 && v <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
  return `${fmt(n)}${end}`;
}

/** What it takes to pass someone `gap` points ahead, one way at a time. */
export const toPass = (gap, vote) => {
  const need = Math.max(0, gap) + 1;
  return { votes: Math.ceil(need / vote), likes: Math.ceil(need / LIKE), plays: need };
};

/** "6 hours left", "3 days left". */
export function timeLeft(iso) {
  const ms = new Date(iso || '').getTime() - Date.now();
  if (!(ms > 0)) return '';
  const minutes = Math.ceil(ms / 60000);
  const say = (n, one) => `${n} ${one}${n === 1 ? '' : 's'} left`;
  if (minutes < 60) return say(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  return hours < 48 ? say(hours, 'hour') : say(Math.round(hours / 24), 'day');
}

/** The night a race is decided: "tonight", "Sunday night", "January 31". */
export function decidedOn(iso) {
  const close = new Date(iso || '');
  if (Number.isNaN(close.getTime())) return '';
  const night = new Date(close.getTime() - 60000); // midnight belongs to the day it ends
  const days = Math.round((new Date(night).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return 'tonight';
  if (days < 7) return `${night.toLocaleDateString('en-US', { weekday: 'long' })} night`;
  return night.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}
export const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1);

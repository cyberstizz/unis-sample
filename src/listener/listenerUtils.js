// src/listener/listenerUtils.js
// Words and numbers for the listener's own page (/profile, Dec 2026 craft pass).
import { PERIODS, INTERVAL_KEY } from '../utils/ballot';

// Points and levels: ScoreUpdateService (backend) decides both.
export const LEVELS = [
  { id: 'silver', name: 'Silver', from: 0, light: '#f4f7fb', dark: '#7d8797' },
  { id: 'gold', name: 'Gold', from: 100, light: '#ffe9a6', dark: '#a87412' },
  { id: 'platinum', name: 'Platinum', from: 500, light: '#eaf6ff', dark: '#6c8fae' },
  { id: 'diamond', name: 'Diamond', from: 1000, light: '#d9f3ff', dark: '#5a7de0' },
];
export const levelIndex = (score) => LEVELS.reduce((at, l, i) => (score >= l.from ? i : at), 0);
export const RING = { silver: '#c3ccda', gold: '#e9be54', platinum: '#b9d8ee', diamond: '#8fb4ff' };

const dayOf = (iso) => {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};

// "2026-12-02" → "Today", "Yesterday", "Dec 2"
export const shortDay = (iso) => {
  const day = dayOf(iso);
  if (!day) return '';
  const today = new Date();
  const back = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - day) / 86400000);
  if (back <= 0) return 'Today';
  if (back === 1) return 'Yesterday';
  return day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(day.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
};

// How long a race stays open: "until 12:00 AM", "until Sunday", "until Dec 31".
export const untilText = (key, periodEnd) => {
  if (key === 'daily') return 'until 12:00 AM';
  const day = dayOf(periodEnd);
  if (!day) return '';
  const left = (day - new Date()) / 86400000;
  if (left < 0) return 'until 12:00 AM';
  return `until ${day.toLocaleDateString('en-US', left < 6 ? { weekday: 'long' } : { month: 'short', day: 'numeric' })}`;
};

// "Artist of the week, Harlem"
export const raceName = (pick) => {
  const key = INTERVAL_KEY[pick.interval] || String(pick.interval || '').toLowerCase();
  const race = PERIODS.find((p) => p.key === key)?.race.toLowerCase();
  const what = pick.targetType === 'artist' ? 'Artist' : 'Song';
  return [race ? `${what} of the ${race}` : what, pick.place].filter(Boolean).join(', ');
};

// "tonight" from 5 PM, "today" before.
export const todayWord = () => (new Date().getHours() >= 17 ? 'tonight' : 'today');

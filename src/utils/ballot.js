// src/utils/ballot.js
// The Vote tab's ballot: the six periods, the server's ballot rows, and the
// small time words the page uses (Dec 2026 Vote tab redesign).

import { buildUrl } from './buildUrl';

export const PERIODS = [
  { key: 'daily',     chip: 'Today',      panel: 'Today',        race: 'Day',       noun: 'today',          possessive: 'today’s' },
  { key: 'weekly',    chip: 'This week',  panel: 'This week',    race: 'Week',      noun: 'this week',      possessive: 'this week’s' },
  { key: 'monthly',   chip: 'This month', panel: 'This month',   race: 'Month',     noun: 'this month',     possessive: 'this month’s' },
  { key: 'quarterly', chip: 'Quarter',    panel: 'This quarter', race: 'Quarter',   noun: 'this quarter',   possessive: 'this quarter’s' },
  { key: 'midterm',   chip: 'Half year',  panel: 'Half year',    race: 'Half-Year', noun: 'this half-year', possessive: 'this half-year’s' },
  { key: 'annual',    chip: 'Year',       panel: 'This year',    race: 'Year',      noun: 'this year',      possessive: 'this year’s' },
];
export const periodOf = (key) => PERIODS.find((p) => p.key === key) || PERIODS[0];

export const INTERVAL_KEY = {
  Daily: 'daily', Weekly: 'weekly', Monthly: 'monthly',
  Quarterly: 'quarterly', Midterm: 'midterm', Annual: 'annual',
};

// GET /v1/vote/ballot → { daily: { periodEnd, votes: [...] }, ... }
export function normalizeBallot(rows) {
  const out = {};
  (Array.isArray(rows) ? rows : []).forEach((r) => {
    const key = INTERVAL_KEY[r?.interval] || String(r?.interval || '').toLowerCase();
    if (!key) return;
    out[key] = {
      periodEnd: r.periodEnd || null,
      votes: (Array.isArray(r.votes) ? r.votes : []).map((v) => ({
        targetType: String(v.targetType || '').toLowerCase(),
        targetId: v.targetId,
        genreId: v.genreId || null,
        nomineeName: v.nomineeName || '',
        nomineeArtwork: v.nomineeArtworkUrl ? buildUrl(v.nomineeArtworkUrl) : null,
      })),
    };
  });
  return out;
}

// "at midnight" for a day; "on Monday" inside a week; "on Jan 1" further out.
export function reopensLabel(periodKey, periodEnd, now = new Date()) {
  if (periodKey === 'daily') return 'at midnight';
  if (!periodEnd) return 'when this period ends';
  const [y, m, d] = String(periodEnd).split('-').map(Number);
  if (!y || !m || !d) return 'when this period ends';
  const next = new Date(y, m - 1, d + 1);
  const days = (next.getTime() - now.getTime()) / 86400000;
  if (days <= 6.5) return `on ${next.toLocaleDateString('en-US', { weekday: 'long' })}`;
  return `on ${next.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

// When the period a vote goes into right now ends: the next local midnight
// after its last day. Used when the server's board is still showing the period
// before (nobody has scored in the new one yet), so the clock never disappears.
export function periodClosesAt(periodKey, now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  switch (periodKey) {
    case 'weekly': return new Date(y, m, d + 7 - ((now.getDay() + 6) % 7)).getTime(); // next Monday
    case 'monthly': return new Date(y, m + 1, 1).getTime();
    case 'quarterly': return new Date(y, Math.floor(m / 3) * 3 + 3, 1).getTime();
    case 'midterm': return new Date(y, m < 6 ? 6 : 12, 1).getTime();
    case 'annual': return new Date(y + 1, 0, 1).getTime();
    default: return new Date(y, m, d + 1).getTime();
  }
}

// "5h 27m", "3d 4h", "12m".
export function formatLeft(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const mins = Math.floor(ms / 60000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

// src/utils/ballot.js
// The Vote tab's ballot: the six periods, the server's ballot rows, and the
// small time words the page uses (Dec 2026 Vote tab redesign).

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

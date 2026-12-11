import React from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { placeKey } from './utils/winners';

// ─────────────────────────────────────────────────────────────────────────────
// Old addresses for rankings, all now one Charts page (/charts).
//
//   /leaderboards                       → /charts
//   /milestones                         → /charts?tab=winners
//   /jurisdiction/:jurisdiction/winners → /charts?tab=winners&place=…
//                                         (?interval=week&category=song carried over)
//
// Links in old emails and shares keep working.
// ─────────────────────────────────────────────────────────────────────────────

const PERIOD_FROM_INTERVAL = {
  day: 'daily', week: 'weekly', month: 'monthly', quarter: 'quarterly', midterm: 'midterm', year: 'annual',
};
const CATEGORIES = new Set(['song', 'artist']);

export const LeaderboardsRedirect = () => <Navigate to="/charts" replace />;

export const MilestonesRedirect = () => <Navigate to="/charts?tab=winners" replace />;

export const WinnersArchiveRedirect = () => {
  const { jurisdiction } = useParams();
  const [params] = useSearchParams();
  const next = new URLSearchParams({ tab: 'winners' });

  let name = jurisdiction || '';
  try { name = decodeURIComponent(name); } catch { /* keep as is */ }
  const place = placeKey(name);
  if (place) next.set('place', place);

  const period = PERIOD_FROM_INTERVAL[params.get('interval')];
  if (period) next.set('period', period);
  const category = params.get('category');
  if (CATEGORIES.has(category)) next.set('type', category);

  return <Navigate to={`/charts?${next.toString()}`} replace />;
};

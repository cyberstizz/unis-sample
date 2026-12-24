import { useCallback, useEffect, useState } from 'react';
import { fetchStandings, formatCloseTime } from './utils/standings';

// =============================================================================
// useLiveStanding — where the artist is in today's Artist of the Day race, read
// from the same board as Charts and the vote pages (GET /v1/awards/standings).
// The dashboard Home's race card uses it. (The Races tab is artistRaces/.)
// =============================================================================

export function useLiveStanding(artistId, jurisdictionId) {
  const [state, setState] = useState({ loading: Boolean(artistId && jurisdictionId), error: false, board: null });

  const load = useCallback(() => {
    if (!artistId || !jurisdictionId) return undefined;
    let active = true;
    setState((s) => ({ ...s, loading: true, error: false }));
    fetchStandings({ type: 'artist', jurisdictionId, genre: 'all', period: 'daily', limit: 50 })
      .then((board) => {
        if (active) setState({ loading: false, error: false, board });
      })
      .catch((err) => {
        console.error('Live standing failed:', err);
        if (active) setState({ loading: false, error: true, board: null });
      });
    return () => {
      active = false;
    };
  }, [artistId, jurisdictionId]);

  useEffect(() => load(), [load]);

  const entries = state.board?.entries || [];
  const index = entries.findIndex((e) => e.id === artistId || e.artistId === artistId);
  const entry = index >= 0 ? entries[index] : null;
  const above = index > 0 ? entries[index - 1] : null;
  const below = index >= 0 ? entries[index + 1] || null : null;
  const live = (state.board?.state || 'LIVE') === 'LIVE';

  return {
    ...state,
    retry: load,
    live,
    entries,
    index,
    entry,
    above,
    below,
    rank: entry?.rank ?? null,
    points: entry?.points ?? 0,
    gap: entry && above ? Math.max(0, above.points - entry.points) : null,
    lead: entry && below ? Math.max(0, entry.points - below.points) : null,
    aboveRank: above?.rank ?? null,
    closes: state.board?.closesAt ? formatCloseTime(state.board.closesAt) : '',
  };
}

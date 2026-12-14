// src/hooks/useMixShowing.js
// Whether a Unis Mix is close enough (or under way) to show on Now Playing.
// One rule, used by the full transition card (NowPlayingMix.jsx) and by the
// short line under the cover that opens it (MixLine).
import { useEngineSnapshot } from '../utils/playbackEngine';

export const MIX_SHOW_BEFORE = 20; // seconds before the mix it shows

export function mixShowing(snap) {
  if (!snap?.plan || snap.phase === 'idle') return false;
  if (snap.mode !== 'mix') return false;
  if (snap.phase === 'armed' && snap.countdown > MIX_SHOW_BEFORE) return false;
  return true;
}

export default function useMixShowing() {
  return mixShowing(useEngineSnapshot());
}

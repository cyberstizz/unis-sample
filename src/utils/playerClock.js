// src/utils/playerClock.js
// ─────────────────────────────────────────────────────────────
// The player's live playback time, kept OUT of the Player's React state.
//
// The media element fires `timeupdate` about 4 times a second. Before, each
// one set state in player.jsx and redrew the whole Player (mini player, dock
// and the always-mounted Now Playing). Now player.jsx writes the time here,
// and only the few small things that show it (components/PlayerClock.jsx:
// progress bars, time labels, the lyrics views) redraw, each only when what
// it shows actually changes.
//
//   const clock = createPlayerClock();
//   clock.set(seconds); clock.get();
//   useClock(clock, (t) => Math.floor(t))   // redraws once a second
// ─────────────────────────────────────────────────────────────
import { useCallback, useSyncExternalStore } from 'react';

export function createPlayerClock() {
  let t = 0;
  const subs = new Set();
  return {
    get: () => t,
    set(value) {
      const next = Number.isFinite(value) && value > 0 ? value : 0;
      if (next === t) return;
      t = next;
      subs.forEach((fn) => fn());
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

const same = (t) => t;

/**
 * The clock's time, passed through `select`. The component redraws only when
 * the selected value changes, so a label that shows whole seconds selects
 * Math.floor and redraws once a second. `select` must return a number,
 * string or boolean.
 */
export function useClock(clock, select = same) {
  const read = useCallback(() => select(clock.get()), [clock, select]);
  return useSyncExternalStore(clock.subscribe, read, read);
}

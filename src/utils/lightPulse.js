// src/utils/lightPulse.js — Pulse: the light breathes with the drums
//
// Scout → Sketch → Ship (canvas "Unis — The Wow Layer", row 3).
//
// One number, 0–1, that swells on each kick (and, a little less, each snare)
// and eases back. It reaches the page as the CSS variable --pulse, set only on
// elements marked data-pulse (never on <html>, so a hit doesn't restyle the
// whole app):
//   • Now Playing: the colour blooms, a halo behind the art, the art itself,
//     the progress bar (player.jsx / player.scss)
//   • the song page's glow, while that song is the one playing (songPage)
//
// ★ Dec 6 2026 (speed): the app-wide theme glow is gone. It sat behind every
//   frosted-glass panel, so each swell made the header, bottom bar and mini
//   player re-blur their backgrounds many times a second, which slowed the
//   whole app on mid-range phones while music played. The pulse now runs
//   only while something that pulses is on screen: Now Playing open, or the
//   playing song's own page (usePulseSpot below). Anywhere else it does no
//   work at all.
//
// Rules (from the research and the signed-off canvas):
//   • ★ Dec 2026: the same drums the logo moves to (bassReactor's drumKick /
//     drumSnare): no pulsing to a piano intro, vocals or hi-hats. It no
//     longer waits for a "steady beat" first; that kept it dark on real songs.
//   • Never more than ~3 swells a second (WCAG 2.3.1): at least MIN_GAP_MS
//     between swells, even at 180 BPM.
//   • A quick swell and a soft fall, never a flash: colours only, at a
//     brightness far below the WCAG flash threshold.
//   • Off when paused, muted, with Reduce Motion, or when the listener turns
//     "Light pulse" off in Playback settings. Phones that can't analyse audio
//     (iPhones before iOS 17) just keep a steady light.

import { useEffect, useSyncExternalStore } from 'react';
import { attachMediaElement, ensureRunning, subscribeBeat } from './bassReactor';

// ── Places that want the pulse right now (besides Now Playing) ──
// A page with something that pulses calls usePulseSpot(true) while it's
// showing; components/LightPulse.jsx runs the pulse only while Now Playing is
// open or at least one spot is on.
let spots = 0;
const spotSubs = new Set();
const setSpots = (n) => { spots = n; spotSubs.forEach((fn) => fn()); };

export function usePulseSpot(active) {
  useEffect(() => {
    if (!active) return undefined;
    setSpots(spots + 1);
    return () => setSpots(Math.max(0, spots - 1));
  }, [active]);
}

export function usePulseSpotsOn() {
  return useSyncExternalStore(
    (fn) => { spotSubs.add(fn); return () => spotSubs.delete(fn); },
    () => spots > 0,
    () => false,
  );
}

export const PULSE = {
  minGapMs: 340,    // ≤ ~3 swells a second
  snareShare: 0.6,  // a snare swells to 60% of a kick
  rise: 0.035,      // seconds to swell
  fall: 0.35,       // seconds to ease back
};

let current = 0;

function paint(v) {
  const value = v < 0.002 ? 0 : v;
  if (Math.abs(value - current) < 0.003 && !(value === 0 && current !== 0)) return;
  current = value;
  const text = value.toFixed(3);
  document.querySelectorAll('[data-pulse]').forEach((el) => {
    if (value === 0) el.style.removeProperty('--pulse');
    else el.style.setProperty('--pulse', text);
  });
}

/**
 * Start following the music on `media` (the player's <audio>/<video>).
 * Returns a stop function. Returns a no-op when this device can't listen.
 */
export function startLightPulse(media) {
  if (!media || !attachMediaElement(media)) return () => {};

  let env = 0;
  let out = 0;
  let lastSwell = -Infinity;
  let t = 0;

  const unsubscribe = subscribeBeat((beat) => {
    const dt = beat.dt || 1 / 60;
    t += dt * 1000;

    if (media.muted || media.volume === 0) {
      env = 0;
    } else {
      env *= Math.exp(-dt / PULSE.fall);
      const hit = beat.drumKick > 0 ? 1 : beat.drumSnare > 0 ? PULSE.snareShare : 0;
      if (hit > 0 && t - lastSwell >= PULSE.minGapMs) {
        env = Math.max(env, hit);
        lastSwell = t;
      }
    }

    const tau = env > out ? PULSE.rise : PULSE.fall;
    out += (env - out) * (1 - Math.exp(-dt / tau));
    paint(out);
  });
  ensureRunning();

  return () => {
    unsubscribe();
    paint(0);
  };
}

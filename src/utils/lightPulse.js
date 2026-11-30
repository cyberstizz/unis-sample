// src/utils/lightPulse.js — Pulse: the light breathes with the kick (Nov 30 2026)
//
// Scout → Sketch → Ship (canvas "Unis — The Wow Layer", row 3).
//
// One number, 0–1, that swells on each kick drum and eases back. It reaches
// the page as the CSS variable --pulse, set only on elements marked
// data-pulse (never on <html>, so a kick doesn't restyle the whole app):
//   • Now Playing: the colour blooms, a halo behind the art, the art itself,
//     the progress bar (player.jsx / player.scss)
//   • the song page's glow, while that song is the one playing (songPage)
//   • the app's theme glow (components/LightPulse.jsx)
//
// Rules (from the research and the signed-off canvas):
//   • Kick drum only, and only once a steady beat is going (bassReactor's
//     `groove` / `onBeatKick`, utils/beatLock.js): no pulsing to a piano intro.
//   • Never more than ~3 pulses a second (WCAG 2.3.1): at least MIN_GAP_MS
//     between swells, even at 180 BPM.
//   • A soft swell, not a flash: each surface brightens by about 10–18%.
//   • Off when paused, muted, with Reduce Motion, or when the listener turns
//     "Light pulse" off in Playback settings. Phones that can't analyse audio
//     (iPhones before iOS 17) just keep a steady light.

import { attachMediaElement, ensureRunning, subscribeBeat } from './bassReactor';

export const PULSE = {
  minGapMs: 340,  // ≤ ~3 swells a second
  rise: 0.07,     // seconds to swell
  fall: 0.45,     // seconds to ease back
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
      if (beat.onBeatKick > 0 && t - lastSwell >= PULSE.minGapMs) {
        env = 1;
        lastSwell = t;
      }
    }

    const target = env * (beat.groove || 0);
    const tau = target > out ? PULSE.rise : PULSE.fall;
    out += (target - out) * (1 - Math.exp(-dt / tau));
    paint(out);
  });
  ensureRunning();

  return () => {
    unsubscribe();
    paint(0);
  };
}

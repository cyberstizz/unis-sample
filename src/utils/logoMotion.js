// src/utils/logoMotion.js
//
// Turns beat events from bassReactor into the header logo's pulse.
//
// ★ Nov 30 2026 — moves to the BEAT, not to every sound.
//   Before: every kick, snare or hi-hat made the logo pop to full size. A
//   piano intro (every key is an onset) made it jitter, and a busy drop (hats
//   on every 8th or 16th note) made it look out of control.
//   Now (research: rhythm games like Hi-Fi Rush move the world to the song's
//   metronome, not to every sound):
//     • Kick and snare only. Hats never move it.
//     • Only once a steady kick-and-snare beat is going (bassReactor's
//       `groove`, utils/beatLock.js), and only on hits that land on it. Through
//       a piano intro, a breakdown or a fill the logo stays still.
//     • It eases in when the beat starts and out when it stops (groove 0→1).
//     • Kick = the full pop, snare = a smaller one: big–small reads like a
//       head nod instead of a flicker.
//     • A short soft attack instead of a one-frame jump, then it eases back
//       and sits still before the next beat.
//
// Pure functions (no DOM, no Web Audio). header.jsx applies the result to the
// <img> style every frame.

// ─── TUNING ─────────────────────────────────────────────────────────────
export const LOGO_MOTION = {
  popScale: 0.09,   // kick: how much bigger the logo gets (+9%)
  snareShare: 0.6,  // snare pop as a share of a kick pop
  glowPx: 12,       // glow radius at the top of a kick
  attack: 0.03,     // seconds to swell into a pop (soft, not a jump)
  decay: 0.13,      // seconds to ease back (~95% settled in ~0.4s)
};

export function createLogoMotionState() {
  return { env: 0, pulse: 0 };
}

/**
 * Advance the pulse by one frame.
 * beat = bassReactor's frame: { onBeatKick, onBeatSnare, groove, dt, … }.
 */
export function stepLogoMotion(m, beat) {
  const dt = beat.dt || 1 / 60;
  const groove = beat.groove || 0;

  m.env *= Math.exp(-dt / LOGO_MOTION.decay);
  if (beat.onBeatKick > 0) m.env = Math.max(m.env, 1);
  else if (beat.onBeatSnare > 0) m.env = Math.max(m.env, LOGO_MOTION.snareShare);

  const target = m.env * groove;
  m.pulse += (target - m.pulse) * (1 - Math.exp(-dt / LOGO_MOTION.attack));
  if (m.env < 0.002) m.env = 0;
  if (m.pulse < 0.002 && target === 0) m.pulse = 0;
  return m;
}

/** CSS values for the current state. */
export function logoStyle(m) {
  if (m.pulse === 0) return { transform: '', filter: '' };
  return {
    transform: `scale(${(1 + m.pulse * LOGO_MOTION.popScale).toFixed(4)})`,
    filter: `drop-shadow(0 0 ${(m.pulse * LOGO_MOTION.glowPx).toFixed(1)}px var(--unis-primary-glow))`,
  };
}

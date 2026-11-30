// src/utils/logoMotion.js
//
// Turns beat events from bassReactor into the header logo's pulse.
//
// ★ Dec 2026 — moves to the DRUMS, clearly.
//   History: first it popped on every kick, snare or hi-hat, so a piano intro
//   made it jitter and hats on every 8th made a drop look out of control.
//   Then it waited for a "steady beat" before moving, and on real songs that
//   meant it barely moved at all.
//   Now:
//     • Kick and snare only (bassReactor's drumKick / drumSnare). Hats, piano,
//       bass lines and vocals never move it.
//     • Every counted hit is a full, snappy pop: it jumps on the hit and eases
//       back in about a quarter second, so each drum is its own visible bump.
//     • Kick = the big pop, snare = a slightly smaller one: boom–tap reads like
//       a head nod.
//     • Hits closer together than minGapMs (a flam, a kick and snare landing
//       together) make one pop, not a stutter.
//
// Pure functions (no DOM, no Web Audio). header.jsx applies the result to the
// <img> style every frame.

// ─── TUNING ─────────────────────────────────────────────────────────────
export const LOGO_MOTION = {
  popScale: 0.14,   // kick: how much bigger the logo gets (+14%)
  snareShare: 0.8,  // snare pop as a share of a kick pop
  glowPx: 14,       // glow radius at the top of a kick
  decay: 0.1,       // seconds to ease back (~95% settled in 0.3s)
  minGapMs: 100,    // a hit this soon after the last pop doesn't pop again
};

export function createLogoMotionState() {
  return { pulse: 0, sinceMs: Infinity };
}

/**
 * Advance the pulse by one frame.
 * beat = bassReactor's frame: { drumKick, drumSnare, dt, … }.
 */
export function stepLogoMotion(m, beat) {
  const dt = beat.dt || 1 / 60;
  m.sinceMs += dt * 1000;
  m.pulse *= Math.exp(-dt / LOGO_MOTION.decay);

  const hit = beat.drumKick > 0 ? 1 : beat.drumSnare > 0 ? LOGO_MOTION.snareShare : 0;
  if (hit > 0 && m.sinceMs >= LOGO_MOTION.minGapMs) {
    m.pulse = Math.max(m.pulse, hit);
    m.sinceMs = 0;
  }

  if (m.pulse < 0.002) m.pulse = 0;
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

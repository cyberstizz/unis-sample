// src/utils/beatLock.js — "is there a steady beat right now?" (Nov 30 2026)
//
// Why this exists: the logo used to pop on anything the detector heard, so a
// piano intro (every key is an onset) made it jitter, and a busy drop (hats on
// every 8th or 16th note) made it look out of control. The fix follows how
// rhythm games make a world move to music (Hi-Fi Rush moves everything to the
// song's metronome, not to every sound): move only once the drums have settled
// into a steady pulse, only on hits that land on that pulse, ease in when it
// starts and ease out when it stops.
//
// How:
//   • Keep the times of recent kick/snare hits (last 6 s).
//   • Locked = real snares are in (noise-like hits — a piano can't make one,
//     see DETECTOR_CONFIG.snareFlat) AND most hits sit on one steady grid
//     through the latest snare. Rubato intros, piano runs and fills don't
//     line up like that; a kick-and-snare pattern does within a bar or two.
//   • While locked, a kick only counts if it lands on the 8th-note grid of
//     that beat (stray onsets between beats are ignored). Real snares always
//     count and keep the grid aligned.
//
// Output per frame:
//   level   0–1, eased: 0 = no steady beat (stay still), 1 = locked
//   period  beat length in ms (0 until known)
//   kick    0–1 on the frame a kick lands on the grid while locked, else 0
//   snare   same for snares
//
// Pure: no DOM, no Web Audio.

export const BEAT_LOCK = {
  windowMs: 6000,       // hits older than this are forgotten
  minHits: 5,           // need at least this many hits to judge
  minSnares: 2,         // and at least this many real snares
  minGapMs: 90,         // a kick + snare this close together is one hit
  minPeriodMs: 240,     // fastest beat length considered
  maxPeriodMs: 1100,    // slowest (≈55 BPM)
  tolerance: 0.075,     // a gap counts if within ±7.5% of a whole step
  lockAt: 0.7,          // share of gaps on the grid to lock
  unlockAt: 0.45,       // drop below this (with enough hits) to unlock
  silenceMs: 2400,      // no drum hits for this long → unlock (breakdowns)
  gridSlackMs: 45,      // how far off the 8th-note grid a hit may land
  riseSec: 0.7,         // ease in when the beat locks
  fallSec: 0.5,         // ease out when it goes away
};

export function createBeatLock() {
  return { hits: [], snares: [], locked: false, level: 0, period: 0, anchor: 0, kick: 0, snare: 0 };
}

export function resetBeatLock(s) {
  s.hits = [];
  s.snares = [];
  s.locked = false;
  s.level = 0;
  s.period = 0;
  s.anchor = 0;
  s.kick = 0;
  s.snare = 0;
}

// Share of hit times that sit on a grid of step `p` running through `anchor`.
function phaseScore(times, anchor, p, slackMs) {
  const slack = Math.max(slackMs, p * 0.1);
  let n = 0;
  for (const t of times) {
    const ph = (t - anchor) / p;
    if (Math.abs(ph - Math.round(ph)) * p <= slack) n += 1;
  }
  return n / times.length;
}

/**
 * Best beat length for these hit times and the share of hits on its grid.
 * Candidate lengths come from the gaps between hits (and their halves and
 * thirds); the grid runs through `anchor` (the latest snare: always a beat).
 */
export function estimatePulse(times, anchor, cfg = BEAT_LOCK) {
  if (times.length < 2) return { period: 0, confidence: 0 };
  let best = 0;
  let bestScore = -1;
  for (let i = 1; i < times.length; i += 1) {
    const g = times[i] - times[i - 1];
    for (const div of [1, 2, 3]) {
      const c = g / div;
      if (c < cfg.minPeriodMs || c > cfg.maxPeriodMs) continue;
      const sc = phaseScore(times, anchor, c, cfg.gridSlackMs);
      // Prefer the longer beat when it fits as well (quarter notes over 8ths).
      if (sc > bestScore + 1e-9 || (Math.abs(sc - bestScore) <= 1e-9 && c > best)) { bestScore = sc; best = c; }
    }
  }
  return { period: best, confidence: bestScore };
}

// The grid hits may land on: the beat itself when it's already an 8th note
// (fast), otherwise half of it (so syncopated kicks on the "and" still count).
const gridStep = (period) => (period > 450 ? period / 2 : period);

// Is `t` on the grid that runs through `anchor`?
function onGrid(t, anchor, step, slackMs) {
  const phase = (t - anchor) / step;
  return Math.abs(phase - Math.round(phase)) * step <= Math.max(slackMs, step * 0.12);
}

/**
 * Advance one frame.
 * beat = { kickHit, snareHit, dt } from bassReactor; nowMs = frame time.
 */
export function stepBeatLock(s, beat, nowMs, cfg = BEAT_LOCK) {
  const dt = beat.dt || 1 / 60;
  const kickHit = beat.kickHit > 0 ? beat.kickHit : 0;
  const snareHit = beat.snareHit > 0 ? beat.snareHit : 0;
  const hit = kickHit > 0 || snareHit > 0;
  s.kick = 0;
  s.snare = 0;

  const last = s.hits.length ? s.hits[s.hits.length - 1] : -Infinity;
  const fresh = hit && nowMs - last >= cfg.minGapMs;
  if (fresh) s.hits.push(nowMs);
  if (snareHit > 0) s.snares.push(nowMs);
  while (s.hits.length && nowMs - s.hits[0] > cfg.windowMs) s.hits.shift();
  while (s.snares.length && nowMs - s.snares[0] > cfg.windowMs) s.snares.shift();

  const lastHit = s.hits.length ? s.hits[s.hits.length - 1] : -Infinity;
  if (nowMs - lastHit > cfg.silenceMs) {
    s.locked = false;
  } else if (fresh && s.snares.length >= cfg.minSnares) {
    // Judge only from just before the drums came in, so an intro's stray
    // onsets don't slow the lock down.
    const since = s.snares[0] - cfg.maxPeriodMs * 1.5;
    const times = s.hits.filter((t) => t >= since);
    const { period, confidence } = times.length >= cfg.minHits
      ? estimatePulse(times, s.snares[s.snares.length - 1], cfg)
      : { period: 0, confidence: 0 };
    if (times.length >= cfg.minHits && confidence >= cfg.lockAt) {
      if (!s.locked) s.anchor = s.snares[s.snares.length - 1];
      s.locked = true;
      s.period = period;
    } else if (times.length >= cfg.minHits && confidence < cfg.unlockAt) {
      s.locked = false;
    }
  } else if (s.snares.length === 0) {
    s.locked = false;
  }

  // Hits that land on the grid move things; stray onsets between beats don't.
  // Only real snares re-align the grid (they're always on a beat), so one
  // stray hit can never drag it off.
  if (s.locked && s.period > 0 && hit) {
    if (snareHit > 0) {
      s.anchor = nowMs;
      s.snare = kickHit > 0 ? 0 : snareHit;
      s.kick = kickHit;
    } else if (onGrid(nowMs, s.anchor, gridStep(s.period), cfg.gridSlackMs)) {
      s.kick = kickHit;
    }
  }

  const target = s.locked ? 1 : 0;
  const tau = target > s.level ? cfg.riseSec : cfg.fallSec;
  s.level += (target - s.level) * (1 - Math.exp(-dt / tau));
  if (s.level < 0.001) s.level = 0;
  if (s.level > 0.999) s.level = 1;
  return s;
}

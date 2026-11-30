// src/utils/bassReactor.js
//
// Singleton Web Audio engine that taps the app's shared media element and
// reports KICK, SNARE and HI-HAT hits every animation frame (see 5. DRUMS
// ONLY). The header logo and the light pulse (utils/lightPulse.js) subscribe
// and move on the kicks and snares.
//
// ─── HOW HITS ARE DETECTED ──────────────────────────────────────────────
//  1. THREE DRUM DETECTORS.
//       • KICK   — 40–130 Hz (the thump)
//       • SNARE  — 1.8–5 kHz "crack" confirmed by 180–400 Hz "body", and
//         sounding like a drum, not a pitched note (★ snareFlat, snareSizzle).
//         Requiring the body keeps hats from being counted as snares.
//       • HI-HAT — 6–14 kHz (the sizzle). A snare also has energy up here,
//         so a snare can fire both; the logo treats that as one pop.
//
//  2. SPECTRAL FLUX onset detection. Instead of "how loud is the band", we
//     measure how much NEW energy arrived since the last frame, bin by bin.
//     A sustained 808 or bassline produces almost no flux; a drum hit produces
//     a spike. Each spike is compared to an adaptive threshold
//     (running mean + K × std-dev), so the detector self-calibrates to any
//     master — quiet demo or brick-walled single.
//
//  3. HEADROOM. The analyser's default dB ceiling (-30) clips loud, modern
//     masters: the kick band sat pinned at 255 and there was nothing left to
//     detect. We widen the range to -95…-5 dB.
//
//  4. TIME-BASED, not frame-based. All smoothing uses real elapsed time, so
//     the motion feels identical on 60 Hz and 120 Hz (ProMotion) screens.
//
//  5. ★ DRUMS ONLY (Dec 2026, measured on real recordings: Salamander grand
//     piano + real drum kits + recorded breakbeats). The logo used to pop on
//     anything: a piano intro (every key is an onset) made it jitter, and
//     hats on every 8th made a drop look out of control. Now:
//       • SNARE must sound like a drum: noise spread across the crack band
//         (snareFlat) AND sizzle up top (snareSizzle). Real snares always
//         had sizzle; the piano never did, on any note.
//       • KICK counts once the drums are in (a real snare in the last
//         drumsInMs) or when it's unmistakably strong (kickSolo). Low piano
//         notes look like kicks on every single measure, so this is the gate.
//       • Hats are still reported (hatHit) but nothing moves to them.
//     Each frame adds drumKick / drumSnare (0–1 on a counted hit) and drumsIn.
//
// Hard constraints this module handles for you (unchanged from v1):
//  • createMediaElementSource() may only ever be called ONCE per element —
//    we cache source nodes in a Map keyed by element.
//  • Once an element is routed through an AudioContext, its sound comes out
//    of the graph, so the analyser is always connected to ctx.destination.
//  • Cross-origin media without CORS approval outputs silence into the graph.
//    We refuse any element not rendered with crossOrigin="anonymous"
//    (see player.jsx), and the R2 bucket must allow this origin via CORS.
//  • iOS/Safari suspend the AudioContext until a user gesture — we resume()
//    on every attach, which is always triggered by a play action.

import { getContext, getTap, laneFor, isRouted, isRunning, resumeContext } from './audioGraph';

const KILL_SWITCH_KEY = 'unis-logo-pulse'; // localStorage 'off' disables

// ─── DETECTOR TUNING ────────────────────────────────────────────────────
// Everything about WHAT counts as a hit lives here. How big the logo moves
// lives in header.jsx (MOTION).
export const DETECTOR_CONFIG = {
  kick:  { loHz: 40,   hiHz: 130,  k: 2.0, refractoryMs: 110 },
  snare: { loHz: 1800, hiHz: 5000, k: 2.0, refractoryMs: 120 },
  hat:   { loHz: 6000, hiHz: 14000, k: 2.0, refractoryMs: 70 },

  // A snare/clap must also push new energy into its "body" range. Hi-hats
  // and shakers don't, so this is what keeps them from firing the snare.
  // bodyZ = std-devs above the body band's own running mean.
  // ★ clapMid: claps and thin snares have almost no body, but they jump at
  //   400–1800 Hz on the hit (real ones ≥ 0.10; hats ≤ 0.07). Either counts.
  snareBody: { loHz: 180, hiHz: 400, bodyZ: 1.0, minFlux: 0.015, clapMid: 0.1 },
  // ★ A snare/clap is a burst of noise. Measured on real recordings (grand
  // piano, real kits, recorded breaks, speech, vocals, strings):
  //   snareFlat   how evenly the new energy spreads across the crack band
  //               (0–1). Real snares ≥ 0.63, piano notes ≤ 0.46.
  //   snareSizzle new energy at 6–14 kHz on the same frame (flux), spread
  //               evenly like noise (flat). Real snares ≥ 0.09 / ≥ 0.45;
  //               piano 0; speech "t"/"s" ≈ 0.05 / ≈ 0.22.
  snareFlat: 0.55,
  snareSizzle: { flux: 0.07, flat: 0.4 },

  // ★ Kicks: a low piano note looks like a kick on every measure we tried,
  // so a kick only counts while the drums are in (a real snare within
  // drumsInMs), or when it's unmistakably strong on its own (kickSolo:
  // kick-band level and rise both above anything the piano reached).
  // While the drums are in, a kick must also thump the low-mids
  // (kickThump: new energy at 130–400 Hz). Bass notes and piano under the
  // beat don't: on real recordings this removed 85% of the stray pops and
  // kept 80% of kicks (the snare pop covers most of the rest).
  drumsInMs: 4000,
  kickSolo: { level: 0.66, flux: 0.14 },
  kickThump: 0.05,

  // Don't fire for this long after a reset (new song / new element) while
  // the running stats find their feet. Otherwise the first frames of every
  // song are judged against a threshold of zero.
  warmupMs: 200,

  // Running mean/std-dev time constant for the adaptive threshold (seconds).
  // Longer = steadier threshold; shorter = adapts faster to a drop/switch-up.
  statsTau: 1.2,

  // A band must rise at least this much (0–1 byte-scale flux, ≈ 2.7 dB
  // averaged across the band) to count at all. Stops frame-to-frame
  // shimmer in a held 808, silence and fade-outs from reading as hits.
  minFlux: 0.03,

  // Hysteresis: after firing, flux must fall below threshold × rearm before
  // the band can fire again. Kills double-triggers on one drum hit.
  rearm: 0.85,

  // If the kick fired this recently, the snare needs a much bigger crack to
  // fire too (a kick's beater click lands in the snare's crack band).
  kickMaskMs: 60,
  kickMaskExtraZ: 2.5,

  // How loud the hardest recent hit was, in std-devs above the mean.
  // Hit strength is measured against this so the biggest hits map to ~1.0.
  zPeakTau: 3.0,
  zPeakMinAboveK: 1.5,
};

const ANALYSER_MIN_DB = -95;
const ANALYSER_MAX_DB = -5;

// Exponential smoothing factor for a time constant, frame-rate independent.
const alphaFor = (dt, tau) => 1 - Math.exp(-dt / tau);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

function makeBand(binLo, binHi, cfg) {
  return {
    binLo, binHi, cfg,
    mean: 0, variance: 0,
    zPeak: cfg.k + DETECTOR_CONFIG.zPeakMinAboveK,
    armed: true, lastHitAt: -Infinity,
    flux: 0,
  };
}

// How evenly the new energy in a band is spread across its bins (0–1).
// A drum hit (noise) lifts every bin a little: high. A piano note lifts only
// its harmonics: low. Geometric mean over arithmetic mean of the rises.
function fluxFlatness(bins, prev, lo, hi) {
  let sum = 0;
  let logSum = 0;
  const n = hi - lo + 1;
  for (let i = lo; i <= hi; i++) {
    const d = Math.max(0, bins[i] - prev[i]) + 1;
    sum += d;
    logSum += Math.log(d);
  }
  return Math.exp(logSum / n) / (sum / n);
}

function bandFlux(bins, prev, lo, hi) {
  let sum = 0;
  for (let i = lo; i <= hi; i++) {
    const d = bins[i] - prev[i];
    if (d > 0) sum += d;
  }
  return sum / ((hi - lo + 1) * 255);
}

// Update a band's stats and decide whether it fires this frame.
// Returns hit strength 0–1 (0 = no hit). extraZ raises the bar temporarily.
function stepBand(band, flux, dt, nowMs, extraZ = 0) {
  const C = DETECTOR_CONFIG;
  band.flux = flux;

  const std = Math.sqrt(band.variance);
  const threshold = band.mean + (band.cfg.k + extraZ) * std;
  const z = std > 1e-6 ? (flux - band.mean) / std : 0;

  let strength = 0;
  const canFire = band.armed
    && flux > C.minFlux
    && flux > threshold
    && nowMs - band.lastHitAt >= band.cfg.refractoryMs;

  if (canFire) {
    band.zPeak = Math.max(band.zPeak, z);
    strength = clamp01((z - band.cfg.k) / Math.max(0.5, band.zPeak - band.cfg.k));
    // Any hit that cleared the threshold is a real hit: give it a floor so it
    // is always visible. Strength then only decides "big" vs "bigger".
    strength = 0.35 + 0.65 * strength;
    band.armed = false;
    band.lastHitAt = nowMs;
  } else if (!band.armed && flux < threshold * C.rearm) {
    band.armed = true;
  }

  // Update running stats AFTER the decision so a hit is judged against the
  // song so far, not against itself.
  const a = alphaFor(dt, C.statsTau);
  const diff = flux - band.mean;
  band.mean += a * diff;
  band.variance += a * (diff * diff - band.variance);

  // Let the "loudest recent hit" reference decay so quiet sections recover.
  const floor = band.cfg.k + C.zPeakMinAboveK;
  band.zPeak = floor + (band.zPeak - floor) * Math.exp(-dt / C.zPeakTau);

  return strength;
}

/**
 * Pure beat detector — no Web Audio, so it's unit-testable with synthetic
 * spectra. The live engine below feeds it real analyser data.
 *
 * process({ bins, dt, nowMs }) → {
 *   kickHit:   0–1 (>0 only on the frame a kick is detected),
 *   snareHit:  0–1 (>0 only on the frame a snare/clap is detected),
 *   hatHit:    0–1 (>0 only on the frame a hi-hat is detected),
 *   ★ drumKick:  kickHit, but only while the drums are in (what to move to)
 *   ★ drumSnare: snareHit (already drum-only)
 *   ★ drumsIn:   a real snare within DETECTOR_CONFIG.drumsInMs
 *   kick:      0–1 decaying kick envelope (legacy subscribeBass value),
 *   dt:        seconds since the previous frame (clamped), for consumers'
 *              own time-based animation,
 * }
 */
export function createBeatDetector({ binHz, binCount }) {
  const C = DETECTOR_CONFIG;
  const toBin = (hz) => Math.min(binCount - 1, Math.max(1, Math.round(hz / binHz)));
  const range = (b) => {
    const lo = toBin(b.loHz);
    return [lo, Math.max(lo, toBin(b.hiHz))];
  };

  const kick = makeBand(...range(C.kick), C.kick);
  const snare = makeBand(...range(C.snare), C.snare);
  const hat = makeBand(...range(C.hat), C.hat);
  const [bodyLo, bodyHi] = range(C.snareBody);
  const [thumpLo, thumpHi] = range({ loHz: 130, hiHz: 400 });
  const [midLo, midHi] = range({ loHz: 400, hiHz: 1800 });
  const body = { lo: bodyLo, hi: bodyHi, mean: 0, variance: 0 };
  let startedAt = null;

  let prev = new Uint8Array(binCount);
  let primed = false;
  let kickEnv = 0;
  let lastSnareAt = -Infinity;
  const kickLevel = (bins) => {
    let sum = 0;
    for (let i = kick.binLo; i <= kick.binHi; i++) sum += bins[i];
    return sum / ((kick.binHi - kick.binLo + 1) * 255);
  };

  function reset() {
    for (const b of [kick, snare, hat]) {
      b.mean = 0; b.variance = 0; b.armed = true; b.lastHitAt = -Infinity;
      b.zPeak = b.cfg.k + C.zPeakMinAboveK;
    }
    body.mean = 0; body.variance = 0;
    startedAt = null;
    prev = new Uint8Array(binCount);
    primed = false;
    kickEnv = 0;
    lastSnareAt = -Infinity;
  }

  function process({ bins, dt, nowMs }) {
    // Clamp dt: a backgrounded tab can hand us a multi-second gap.
    dt = Math.min(Math.max(dt, 1 / 240), 1 / 20);

    if (startedAt === null) startedAt = nowMs;
    const warm = nowMs - startedAt >= C.warmupMs;

    if (!primed) {
      prev.set(bins);
      primed = true;
      return { kickHit: 0, snareHit: 0, hatHit: 0, drumKick: 0, drumSnare: 0, drumsIn: false, kick: 0, dt };
    }

    const kFlux = bandFlux(bins, prev, kick.binLo, kick.binHi);
    const sFlat = fluxFlatness(bins, prev, snare.binLo, snare.binHi);
    const sFlux = bandFlux(bins, prev, snare.binLo, snare.binHi);
    const bFlux = bandFlux(bins, prev, body.lo, body.hi);
    const hFlux = bandFlux(bins, prev, hat.binLo, hat.binHi);
    const thump = bandFlux(bins, prev, thumpLo, thumpHi);
    const mFlux = bandFlux(bins, prev, midLo, midHi);
    const hFlat = fluxFlatness(bins, prev, hat.binLo, hat.binHi);
    prev.set(bins);

    // During warm-up, stats update but nothing is allowed to fire.
    const block = warm ? 0 : Infinity;
    const kickHit = stepBand(kick, kFlux, dt, nowMs, block);

    // Snare: masked right after a kick (beater click), and must have body.
    const recentKick = nowMs - kick.lastHitAt < C.kickMaskMs;
    const bodyStd = Math.sqrt(body.variance);
    const hasBody = bFlux >= C.snareBody.minFlux
      && bFlux > body.mean + C.snareBody.bodyZ * bodyStd;
    const prevSnareAt = snare.lastHitAt;
    let snareHit = stepBand(snare, sFlux, dt, nowMs, block + (recentKick ? C.kickMaskExtraZ : 0));
    const bodyOk = hasBody || mFlux >= C.snareBody.clapMid;
    const sizzleOk = hFlux >= C.snareSizzle.flux && hFlat >= C.snareSizzle.flat;
    if (snareHit > 0 && (!bodyOk || sFlat < C.snareFlat || !sizzleOk)) {
      // A hat/shaker (no body) or a pitched note (not noise, no sizzle): undo
      // the fire so the band stays armed.
      snareHit = 0;
      snare.armed = true;
      snare.lastHitAt = prevSnareAt;
    }
    const ba = alphaFor(dt, C.statsTau);
    const bDiff = bFlux - body.mean;
    body.mean += ba * bDiff;
    body.variance += ba * (bDiff * bDiff - body.variance);

    const hatHit = stepBand(hat, hFlux, dt, nowMs, block);

    // ★ What the logo and the light move to: real snares, and kicks while
    //   the drums are in (or unmistakably strong on their own).
    if (snareHit > 0) lastSnareAt = nowMs;
    const drumsIn = nowMs - lastSnareAt <= C.drumsInMs;
    const soloKick = kickLevel(bins) >= C.kickSolo.level && kFlux >= C.kickSolo.flux;
    const drumKick = kickHit > 0 && ((drumsIn && thump >= C.kickThump) || soloKick) ? kickHit : 0;

    // Legacy envelope: instant attack, ~180ms decay.
    kickEnv = Math.max(kickHit, kickEnv * Math.exp(-dt / 0.18));
    if (kickEnv < 0.001) kickEnv = 0;

    return { kickHit, snareHit, hatHit, drumKick, drumSnare: snareHit, drumsIn, kick: kickEnv, dt };
  }

  return { process, reset, _bands: { kick, snare, hat, body } };
}

// ─── LIVE ENGINE ────────────────────────────────────────────────────────
let ctx = null;
let analyser = null;
let freqData = null;
let detector = null;

let connectedSource = null;     // the element the detector last followed
let connectedSrc = '';          // ★ its song: a new song starts fresh

const subscribers = new Set();  // beat subscribers (frame object)
let rafId = null;
let lastTs = null;
// ★ Listen at most ~60 times a second. Every threshold above was measured
//   with ~16.7 ms between spectra; on a 90/120 Hz screen each frame would
//   see half the rise and the drums would stop counting. In-between frames
//   still go out (no hit, same drumsIn) so the logo animates at full rate.
const DETECT_EVERY_MS = 14;
let lastDetectTs = null;
let lastOut = null;

export function isPulseEnabled() {
  try {
    return localStorage.getItem(KILL_SWITCH_KEY) !== 'off';
  } catch (e) {
    return true;
  }
}

export function setPulseEnabled(on) {
  try {
    localStorage.setItem(KILL_SWITCH_KEY, on ? 'on' : 'off');
  } catch (e) { /* private mode — ignore */ }
}

function ensureContext() {
  if (analyser) return true;
  // The player's shared graph (audioGraph.js) owns the AudioContext; the logo
  // listens to its master output, after levelling and any mix.
  const c = getContext();
  if (!c) return false;
  ctx = c;
  analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;               // bin ≈ 21–23 Hz: enough to isolate the kick
  analyser.smoothingTimeConstant = 0;    // flux needs raw frames; we smooth ourselves
  analyser.minDecibels = ANALYSER_MIN_DB;
  analyser.maxDecibels = ANALYSER_MAX_DB;
  freqData = new Uint8Array(analyser.frequencyBinCount);
  getTap().connect(analyser);            // a listener only: the graph already reaches the speakers

  detector = createBeatDetector({
    binHz: ctx.sampleRate / analyser.fftSize,
    binCount: analyser.frequencyBinCount,
  });
  return true;
}

/**
 * Make sure a media element (audio or video) plays through the shared graph,
 * so the analyser hears it. Safe to call repeatedly — on every play, on
 * element remount, etc. Returns true if the element is (now) heard.
 */
export function attachMediaElement(el) {
  if (!el || !isPulseEnabled()) return false;
  // Refuse tainted elements: without CORS approval the graph outputs
  // silence, which would mute playback for the user.
  if (el.crossOrigin !== 'anonymous') return false;
  // Never route into a graph that isn't running (it would be silent).
  if (!isRouted(el) && !isRunning()) {
    resumeContext();
    return false;
  }
  if (!laneFor(el)) return false;
  if (!ensureContext()) return false;

  if (connectedSource !== el) {
    connectedSource = el;
    connectedSrc = el.currentSrc || el.src || '';
    detector.reset(); // new element = new song context
  }

  if (ctx.state === 'suspended') {
    ctx.resume().catch((e) => console.error('[bassReactor] resume failed:', e));
  }
  return true;
}

function frame(ts) {
  rafId = requestAnimationFrame(frame);
  if (!analyser || !detector) return;

  const dt = lastTs == null ? 1 / 60 : (ts - lastTs) / 1000;
  lastTs = ts;

  // ★ A new song on the same element: start fresh, so the last song's
  //   drums don't carry into this one's intro.
  const src = connectedSource ? (connectedSource.currentSrc || connectedSource.src || '') : '';
  if (src !== connectedSrc) {
    connectedSrc = src;
    detector.reset();
    lastOut = null;
  }

  let out;
  if (lastDetectTs != null && ts - lastDetectTs < DETECT_EVERY_MS && lastOut) {
    out = {
      kickHit: 0, snareHit: 0, hatHit: 0, drumKick: 0, drumSnare: 0,
      drumsIn: lastOut.drumsIn, kick: lastOut.kick, dt,
    };
  } else {
    const detectDt = lastDetectTs == null ? 1 / 60 : (ts - lastDetectTs) / 1000;
    lastDetectTs = ts;
    analyser.getByteFrequencyData(freqData);
    out = detector.process({ bins: freqData, dt: detectDt, nowMs: ts });
    lastOut = out;
    out = { ...out, dt };
  }

  for (const fn of subscribers) {
    try { fn(out); } catch (e) { console.error('[bassReactor] subscriber error:', e); }
  }
}

function startLoop() {
  if (rafId == null && analyser && subscribers.size > 0) {
    lastTs = null;
    lastDetectTs = null;
    rafId = requestAnimationFrame(frame);
  }
}

/**
 * Subscribe to beat frames (createBeatDetector's shape; ★ move to drumKick /
 * drumSnare).
 * Callback runs every animation frame while at least one subscriber exists.
 * Returns an unsubscribe function.
 */
export function subscribeBeat(fn) {
  subscribers.add(fn);
  startLoop();
  return () => {
    subscribers.delete(fn);
    if (subscribers.size === 0 && rafId != null) {
      cancelAnimationFrame(rafId);
      rafId = null;
      lastTs = null;
      if (detector) detector.reset();
    }
  };
}

/**
 * Legacy API (v1): callback receives a single 0–1 kick envelope per frame.
 * Kept so nothing else breaks; new code should use subscribeBeat.
 */
export function subscribeBass(fn) {
  return subscribeBeat((out) => fn(out.kick));
}

/** Kick the loop after a late attach (analyser created after subscribe). */
export function ensureRunning() {
  startLoop();
}

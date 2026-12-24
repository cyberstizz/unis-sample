// src/utils/foil.js — the light on Unis's award cards.
//
// ★ Dec 2026, the record card (canvas "Unis artist dashboard craft pass",
// page Award card): every win is a record. Its finish is the length of the
// race, so nothing on the card has to explain it:
//
//   silver   Day
//   rainbow  Week
//   gold     Month, Quarter, Half-Year
//   black    Year (black with stars)
//
// attachFoil(root) makes a card follow the pointer (and, on phones, the tilt
// of the phone). It only writes CSS variables on the card, once per frame, so
// React never re-renders while you play with it (components/recordCard.scss
// turns the variables into tilt and into light turning around the record):
//   --mx, --my   0–1, where the light is (0.5 = centre)
//   --rx, --ry   tilt in degrees
//   --fa         0–1, how "lit" the card is (resting → being touched)
//
// Rules:
//   • The light lives on the record and the card's edge, never on the picture
//     or the words.
//   • Reduced motion: no tilt, no sway; the light stays at its best angle.
//   • iPhone Safari asks before sharing tilt: ask once, from a button
//     (requestTilt); dragging always works. Android tilts with no prompt.

// The colours, for the share picture (utils/awardCard.js). The live card has
// the same ones in components/recordCard.scss, and the server's copy of the
// picture has them in AwardCardImageService.java.
//   turn  where the record's colours start, degrees from the top
//   disc  the colours around the record, evenly spaced
//   edge  the card's rim, corner to corner
//   ink   the award's name; metals run top to bottom, the others across
export const FINISHES = {
  silver: {
    turn: 20,
    disc: ['#f5f8fc', '#8f9aac', '#dfe5ee', '#76818f', '#f2f5fa', '#8a95a7', '#e3e8f0', '#7b8696', '#f5f8fc'],
    edge: ['#ffffff', '#8d97a8', '#eef2f8', '#6f7a8c', '#f8fafc', '#9aa5b6'],
    ink: ['#ffffff', '#c3ccd9'],
    metal: true,
  },
  rainbow: {
    turn: 10,
    disc: ['#ff8fa8', '#ffd27d', '#b8f7a0', '#7df0dc', '#7fc4ff', '#b79bff', '#ff9be0', '#ffb48a', '#eaf58c', '#8af7c0', '#86d2ff', '#b0a0ff', '#ff8fa8'],
    edge: ['#ffd9e6', '#ffe7a8', '#a9f5d0', '#9fdcff', '#cdb4ff', '#ffd0ea'],
    ink: ['#ffc6d8', '#ffe9b0', '#b9f7d8', '#b1deff', '#dcc8ff'],
    metal: false,
  },
  gold: {
    turn: 20,
    disc: ['#fff0bd', '#c48f2b', '#ffe38f', '#a06f18', '#fff2c6', '#bd8826', '#ffdf86', '#a87820', '#fff0bd'],
    edge: ['#fff3c9', '#c8922d', '#ffefb8', '#9a6a16', '#ffe79c', '#c08a28'],
    ink: ['#fff6d8', '#efc557'],
    metal: true,
  },
  black: {
    turn: 318,
    disc: ['#ff7aa8', '#8a5af0', '#0b0d1a', '#0b0d1a', '#0b0d1a', '#2b6fd0', '#7ff0e8', '#6a4bd0', '#0b0d1a', '#0b0d1a', '#0b0d1a', '#ffcf7a', '#ff7aa8'],
    edge: ['#ff9fc0', '#1a1c2c', '#8fe3ff', '#14162a', '#c6a5ff', '#1a1c2c', '#ffe08a'],
    ink: ['#ffd6e6', '#cfe9ff', '#dccbff', '#ffe9b0'],
    metal: false,
  },
};

/** Which finish an award gets, from its interval ('Daily', 'weekly', …). */
export function finishForInterval(interval) {
  switch (String(interval || '').toLowerCase()) {
    case 'weekly': return 'rainbow';
    case 'monthly':
    case 'quarterly':
    case 'midterm': return 'gold';
    case 'annual': return 'black';
    default: return 'silver';
  }
}

/** Where the light rests when nobody is touching the card: its best angle. */
export const REST = { x: 0.3, y: 0.35 };

const REDUCE = '(prefers-reduced-motion: reduce)';
export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && !!window.matchMedia(REDUCE)?.matches;

// The idle sway animates the variables themselves, so they must be typed.
// Browsers that can't register them just skip the sway.
let registered = null;
function registerVars() {
  if (registered !== null) return registered;
  registered = false;
  try {
    if (typeof CSS === 'undefined' || typeof CSS.registerProperty !== 'function') return false;
    [['--mx', '0.5'], ['--my', '0.5'], ['--rx', '0'], ['--ry', '0'], ['--fa', '0']].forEach(([name, initialValue]) => {
      try {
        CSS.registerProperty({ name, syntax: '<number>', inherits: true, initialValue });
      } catch (e) {
        // Already registered (hot reload): fine.
        if (e?.name !== 'InvalidModificationError') throw e;
      }
    });
    registered = true;
  } catch {
    registered = false;
  }
  return registered;
}

// ─── Phone tilt ──────────────────────────────────────────────────────────
// One deviceorientation listener for every award card on the page.
const TILT_KEY = 'unis-foil-tilt'; // 'denied' once the listener says no
const tiltSubs = new Set();
let tiltOn = false;
let tiltSeen = false;

function onOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  tiltSeen = true;
  tiltSubs.forEach((fn) => fn(e.beta, e.gamma));
}

function startTilt() {
  if (tiltOn || typeof window === 'undefined') return;
  tiltOn = true;
  window.addEventListener('deviceorientation', onOrientation);
}

const hasOrientation = () => typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
const needsPermission = () =>
  hasOrientation() && typeof window.DeviceOrientationEvent.requestPermission === 'function';

/** True on iPhone Safari until the listener has said yes or no. */
export function tiltNeedsAsk() {
  if (!needsPermission() || tiltSeen) return false;
  // Only phones and tablets: a desktop browser that exposes the same API
  // has nothing to tilt.
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)')?.matches;
  if (!coarse) return false;
  try { return localStorage.getItem(TILT_KEY) !== 'denied'; } catch { return true; }
}

/** Call from a tap. Resolves true when tilt is on. */
export async function requestTilt() {
  if (!needsPermission()) { startTilt(); return true; }
  try {
    const answer = await window.DeviceOrientationEvent.requestPermission();
    if (answer === 'granted') { startTilt(); return true; }
    try { localStorage.setItem(TILT_KEY, 'denied'); } catch { /* private mode */ }
  } catch {
    // Not from a tap, or Safari refused: dragging still works.
  }
  return false;
}

function subscribeTilt(fn) {
  tiltSubs.add(fn);
  // Android and desktop browsers share tilt without asking.
  if (hasOrientation() && !needsPermission()) startTilt();
  return () => tiltSubs.delete(fn);
}

// ─── The controller ──────────────────────────────────────────────────────
/**
 * Make the card inside `root` catch the light.
 * root: the element that receives the pointer (it never moves itself).
 * options:
 *   touch  — follow touches too (the award page card; touch-action: none).
 *            Off for cards in a scrolling row, so swipes still scroll.
 *   tilt   — follow the phone's tilt.
 *   idle   — sway gently while nobody touches it.
 * Returns a cleanup function.
 */
export function attachFoil(root, { touch = false, tilt = false, idle = false } = {}) {
  const card = root?.querySelector('.rec__card');
  if (!card) return () => {};

  const write = (x, y, a) => {
    card.style.setProperty('--mx', x.toFixed(3));
    card.style.setProperty('--my', y.toFixed(3));
    card.style.setProperty('--rx', ((0.5 - y) * 20 * a).toFixed(2));
    card.style.setProperty('--ry', ((x - 0.5) * 24 * a).toFixed(2));
    card.style.setProperty('--fa', a.toFixed(3));
  };

  // Reduced motion: one still shine, nothing listens.
  if (prefersReducedMotion()) {
    write(REST.x, REST.y, 0);
    root.classList.add('is-still');
    return () => root.classList.remove('is-still');
  }

  const canIdle = idle && registerVars();
  const cur = { x: REST.x, y: REST.y, a: 0 };
  const target = { x: REST.x, y: REST.y, a: 0 };
  let pointerOn = false;
  let tiltActiveUntil = 0;
  let raf = null;
  let last = null;
  let base = null; // the phone's resting angle, drifts toward how it's held

  const setIdle = (on) => {
    if (!canIdle) return;
    root.classList.toggle('is-idle', on);
  };

  const seedFromIdle = () => {
    // Pick up where the sway is, so touching it doesn't jump.
    if (!canIdle || !root.classList.contains('is-idle')) return;
    const cs = getComputedStyle(card);
    const num = (n, d) => { const v = parseFloat(cs.getPropertyValue(n)); return Number.isFinite(v) ? v : d; };
    cur.x = num('--mx', cur.x);
    cur.y = num('--my', cur.y);
    cur.a = num('--fa', cur.a);
  };

  const frame = (ts) => {
    const dt = last == null ? 1 / 60 : Math.min(0.05, (ts - last) / 1000);
    last = ts;
    const active = pointerOn || ts < tiltActiveUntil;
    if (!active) { target.x = REST.x; target.y = REST.y; target.a = 0; }
    const k = 1 - Math.exp(-dt / (active ? 0.06 : 0.22));
    cur.x += (target.x - cur.x) * k;
    cur.y += (target.y - cur.y) * k;
    cur.a += (target.a - cur.a) * k;
    write(cur.x, cur.y, cur.a);
    const settled = !active
      && Math.abs(cur.x - REST.x) < 0.002 && Math.abs(cur.y - REST.y) < 0.002 && cur.a < 0.002;
    if (settled) {
      raf = null;
      last = null;
      write(REST.x, REST.y, 0);
      setIdle(true);
      return;
    }
    raf = requestAnimationFrame(frame);
  };

  const wake = () => {
    if (root.classList.contains('is-idle')) { seedFromIdle(); setIdle(false); }
    if (raf == null) raf = requestAnimationFrame(frame);
  };

  const clamp = (v) => Math.max(0, Math.min(1, v));
  const onMove = (e) => {
    if (e.pointerType === 'touch' && !touch) return;
    const r = root.getBoundingClientRect();
    if (!r.width || !r.height) return;
    target.x = clamp((e.clientX - r.left) / r.width);
    target.y = clamp((e.clientY - r.top) / r.height);
    target.a = 1;
    pointerOn = true;
    wake();
  };
  const onLeave = (e) => {
    if (e.pointerType === 'touch' && !touch) return;
    pointerOn = false;
    wake();
  };

  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerdown', onMove);
  root.addEventListener('pointerleave', onLeave);
  root.addEventListener('pointerup', onLeave);
  root.addEventListener('pointercancel', onLeave);

  let stopTilt = () => {};
  if (tilt) {
    stopTilt = subscribeTilt((beta, gamma) => {
      if (pointerOn) return;
      if (!base) base = { b: beta, g: gamma };
      // Slowly re-centre on how the phone is being held, so holding still
      // lets the card settle and a tilt always reads as a tilt.
      base.b += (beta - base.b) * 0.02;
      base.g += (gamma - base.g) * 0.02;
      const db = beta - base.b;
      const dg = gamma - base.g;
      if (Math.abs(db) < 1.5 && Math.abs(dg) < 1.5) return;
      target.x = clamp(0.5 + dg / 36);
      target.y = clamp(0.5 + db / 36);
      target.a = 1;
      tiltActiveUntil = performance.now() + 600;
      wake();
    });
  }

  write(REST.x, REST.y, 0);
  setIdle(true);

  return () => {
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerdown', onMove);
    root.removeEventListener('pointerleave', onLeave);
    root.removeEventListener('pointerup', onLeave);
    root.removeEventListener('pointercancel', onLeave);
    stopTilt();
    if (raf != null) cancelAnimationFrame(raf);
    root.classList.remove('is-idle');
  };
}

// src/utils/morph.js — Morph: the artwork flies into the page (Nov 2026)
//
// Scout → Sketch → Ship (canvas "Unis — The Wow Layer", row 2).
//
// WHAT IT DOES
//   Tap a song cover and the cover travels to the hero spot on the song page.
//   Same for playlist covers, release covers and artist photos. Every other
//   page change gets a quick 180 ms cross-fade. The sidebar, the player, the
//   phone tab bar and the header never move.
//
// HOW IT HOOKS IN (one place, no call-site edits)
//   components/MorphRouter.jsx re-provides React Router's navigator with the
//   wrapper below, so every navigate() and <Link> in the app goes through it.
//   A push to a new page runs inside document.startViewTransition().
//
// THE TWO MARKS PAGES USE
//   data-morph="song:<id>"       on a cover that can fly (cards, rows, tiles)
//   data-morph-hero="song:<id>"  on the spot it lands (the page's hero art)
//   Kinds: song, playlist, release, artist. The key comes from the address
//   being opened (/song/123 → "song:123"), so pages only add the attribute.
//
// RULES (from the research and the signed-off canvas)
//   • Only pushes animate. Redirects (replace) and filter changes on the same
//     page stay instant.
//   • In-app Back (navigate(-1)) plays the move in reverse when the card is on
//     screen. The phone's own swipe-back is left alone: iPhone already animates
//     it, and two animations at once look broken.
//   • Reduce Motion: cross-fade only, nothing travels.
//   • No View Transitions support: instant, exactly as before.
//   • The screen is held for at most BUDGET_MS while the next page renders.
//     If the landing spot isn't ready by then, it's a plain cross-fade.
// ─────────────────────────────────────────────────────────────────────────────

const MORPH = 'unis-morph';
const BUDGET_MS = 450;
const SEED_TTL_MS = 5000;
const PRESS_TTL_MS = 2000;

const ROUTES = [
  [/^\/song\/([^/]+)\/?$/, 'song'],
  [/^\/playlist\/([^/]+)\/?$/, 'playlist'],
  [/^\/release\/([^/]+)\/?$/, 'release'],
  [/^\/artist\/([^/]+)\/?$/, 'artist'],
];

/** "/song/123" → "song:123"; anything else → null. */
export function morphKeyFor(pathname) {
  if (!pathname) return null;
  for (const [re, kind] of ROUTES) {
    const m = re.exec(pathname);
    if (m) {
      try { return `${kind}:${decodeURIComponent(m[1])}`; } catch { return `${kind}:${m[1]}`; }
    }
  }
  return null;
}

const esc = (v) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'));

const supported = () => typeof document !== 'undefined' && typeof document.startViewTransition === 'function';

const reducedMotion = () =>
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function visible(el) {
  if (!el || !el.isConnected) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  return r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
}

const centerDist = (el, x, y) => {
  const r = el.getBoundingClientRect();
  return Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
};

// ── The last thing pressed ─────────────────────────────────────────────────
// Used to pick the right cover when the same song shows twice on a page.
let press = null;
let pressInstalled = false;

const recordPress = (e) => {
  press = { el: e.target, x: e.clientX || 0, y: e.clientY || 0, t: Date.now() };
};

/** Called once by MorphRouter. Capture phase, so it runs before React's handlers. */
export function installPressTracking() {
  if (pressInstalled || typeof document === 'undefined') return;
  pressInstalled = true;
  document.addEventListener('pointerdown', recordPress, true);
  // Keyboard activation (Enter/Space) has no pointerdown.
  document.addEventListener('click', (e) => { if (e.detail === 0) recordPress(e); }, true);
}

function nearest(els, x, y) {
  if (els.length === 1 || (!x && !y)) return els[0];
  return els.reduce((best, el) => (centerDist(el, x, y) < centerDist(best, x, y) ? el : best));
}

/** The cover to fly from: the one in the card that was pressed, else the nearest visible one. */
function findSource(key) {
  const els = Array.from(document.querySelectorAll(`[data-morph="${esc(key)}"]`)).filter(visible);
  if (!els.length) return null;
  if (els.length === 1) return els[0];
  const recent = press && Date.now() - press.t < PRESS_TTL_MS ? press : null;
  if (recent?.el) {
    let node = recent.el;
    for (let i = 0; node && i < 8; i += 1, node = node.parentElement) {
      const hits = els.filter((el) => node.contains(el));
      if (hits.length) return nearest(hits, recent.x, recent.y);
    }
  }
  return recent ? nearest(els, recent.x, recent.y) : els[0];
}

function findHero(key) {
  const el = document.querySelector(`[data-morph-hero="${esc(key)}"]`);
  return visible(el) ? el : null;
}

// ── Seeds: the tapped cover, so the next page can show it straight away ────
const seeds = new Map();

function artOf(el) {
  const img = el.tagName === 'IMG' ? el : el.querySelector('img');
  if (img && (img.currentSrc || img.src)) return img.currentSrc || img.src;
  const bg = window.getComputedStyle(el).backgroundImage || '';
  const m = /url\(["']?(.*?)["']?\)/.exec(bg);
  return m ? m[1] : null;
}

/** { art } for a key that was just tapped, or null. The song page reads this. */
export function peekMorphSeed(key) {
  const s = seeds.get(key);
  if (!s || Date.now() - s.t > SEED_TTL_MS) return null;
  return s;
}

// ── Knowing when the next page is on screen ────────────────────────────────
let commitWaiters = [];

/** MorphRouter calls this from a layout effect whenever the location changes. */
export function notifyCommit() {
  const waiting = commitWaiters;
  commitWaiters = [];
  waiting.forEach((fn) => fn(true));
}

function waitForCommit(ms) {
  return new Promise((resolve) => {
    let timer = null;
    const done = (ok) => { clearTimeout(timer); resolve(ok); };
    timer = setTimeout(() => {
      commitWaiters = commitWaiters.filter((f) => f !== done);
      resolve(false);
    }, Math.max(0, ms));
    commitWaiters.push(done);
  });
}

async function waitFor(find, deadline) {
  for (;;) {
    const el = find();
    if (el) return el;
    if (Date.now() >= deadline) return null;
    await sleep(16);
  }
}

async function imageReady(el, deadline) {
  const img = el.tagName === 'IMG' ? el : el.querySelector('img');
  if (!img || img.complete) return;
  const left = deadline - Date.now();
  if (left <= 0) return;
  await Promise.race([
    (img.decode ? img.decode() : Promise.resolve()).catch(() => {}),
    sleep(left),
  ]);
}

// ── Running a transition ───────────────────────────────────────────────────
let active = null;

function run(update, plan) {
  if (active) {
    try { active.skipTransition(); } catch { /* already done */ }
    active = null;
  }
  const root = document.documentElement;
  const deadline = Date.now() + BUDGET_MS;
  const oldEl = plan.oldEl || null;
  let newEl = null;

  // data-vt turns on the names for the pieces that stay put (morph.scss).
  root.dataset.vt = oldEl ? 'morph' : 'fade';
  if (oldEl) oldEl.style.viewTransitionName = MORPH;

  let vt;
  try {
    vt = document.startViewTransition(async () => {
      // The old picture is taken. Free the name so the new page can use it.
      if (oldEl) oldEl.style.viewTransitionName = '';
      const committed = waitForCommit(deadline - Date.now());
      update();
      const ok = await committed;
      if (!ok || !oldEl || !plan.findNew) { root.dataset.vt = 'fade'; return; }
      await sleep(0); // let the page's effects (scroll to top) run
      const el = await waitFor(plan.findNew, deadline);
      if (!el) { root.dataset.vt = 'fade'; return; }
      await imageReady(el, deadline);
      el.style.viewTransitionName = MORPH;
      newEl = el;
    });
  } catch {
    if (oldEl) oldEl.style.viewTransitionName = '';
    delete root.dataset.vt;
    update();
    return;
  }

  active = vt;
  const cleanup = () => {
    if (newEl) newEl.style.viewTransitionName = '';
    if (oldEl) oldEl.style.viewTransitionName = '';
    if (active === vt) {
      active = null;
      delete root.dataset.vt;
    }
  };
  vt.finished.then(cleanup, cleanup);
  vt.ready.catch(() => {});
  vt.updateCallbackDone.catch(() => {});
}

const canAnimate = () => supported() && !document.hidden;

const pathOf = (to) => (typeof to === 'string' ? to.split(/[?#]/)[0] : to?.pathname || null);

function morphPush(update, to, state) {
  if (!canAnimate()) { update(); return; }
  const pathname = pathOf(to);
  if (!pathname || pathname === window.location.pathname || state?.preserveScroll) { update(); return; }

  if (reducedMotion()) { run(update, {}); return; }

  const key = morphKeyFor(pathname);
  const oldEl = key ? findSource(key) : null;
  if (oldEl) {
    const art = artOf(oldEl);
    if (art) seeds.set(key, { art, t: Date.now() });
  }
  run(update, { oldEl, findNew: oldEl ? () => findHero(key) : null });
}

function morphBack(update) {
  if (!canAnimate()) { update(); return; }
  if (reducedMotion()) { run(update, {}); return; }
  const key = morphKeyFor(window.location.pathname);
  const hero = key ? findHero(key) : null;
  run(update, { oldEl: hero, findNew: hero ? () => findSource(key) : null });
}

/**
 * React Router's navigator, with pushes and in-app Back run as transitions.
 * React Router calls these unbound, so nothing here uses `this`.
 */
export function wrapNavigator(base) {
  return {
    createHref: (to) => base.createHref(to),
    encodeLocation: base.encodeLocation ? (to) => base.encodeLocation(to) : undefined,
    push: (to, state, opts) => morphPush(() => base.push(to, state, opts), to, state),
    replace: (to, state, opts) => base.replace(to, state, opts),
    go: (delta) => {
      if (delta < 0) morphBack(() => base.go(delta));
      else base.go(delta);
    },
  };
}

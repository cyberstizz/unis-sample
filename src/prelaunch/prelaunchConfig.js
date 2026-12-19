// =============================================================================
// prelaunchConfig.js — the single switch for the pre-launch "Coming soon" gate.
//
// WHILE THE GATE IS ON:
//   • Every app route (/, /feed, /login, /artist/…, /admin…) shows <ComingSoon />.
//   • Visitors can still create an account from the Coming soon page.
//   • A short list of OPEN_PATHS keeps working, because signup, email
//     verification, password resets, legal pages and DMCA reports depend on them.
//   • The real app only opens for a signed-in account that has an admin role,
//     or for any account that signed in on the backstage page (BACKSTAGE PASS,
//     below; the Railway variable UNIS_PRELAUNCH decides who can sign in).
//   • The login form lives at a secret path (VITE_BACKSTAGE_PATH), so the only
//     way to reach it is to know that path.
//
// ENV VARIABLES (set in Netlify, or in .env.local for local work):
//   VITE_PRELAUNCH        "true"  → gate forced ON (any environment)
//                         "false" → gate forced OFF (launch day: set this, redeploy)
//                         unset   → ON in production builds, OFF in `npm run dev` / tests
//   VITE_BACKSTAGE_PATH   e.g. "/backstage-k7q2m9xw" — the hidden login page.
//                         Unset = no hidden login page (nobody can log in).
//
// Values are read on every call (not cached at import) so tests can stub them.
// =============================================================================

export const OPEN_PATHS = [
  '/verify-email',
  '/reset-password',
  '/privacy',
  '/terms',
  '/cookie',
  '/report',
  '/waitlist',  // and /waitlist/join (sub-paths are open too)
  '/sponsor',   // Sponsor Harlem: shop owners book from a QR code, before and after launch
  '/help',      // the help center, linked from the Coming Soon page
  '/features',  // everything Unis does, linked from the help center
  '/join',      // /join/CODE: poster, QR and ad links open sign-up with the code filled in
  '/team',      // the street team: pitch page, join form, meetup replies (email links)
];

// The launch date is OPTIONAL. There is no hard-coded date anymore.
//   VITE_LAUNCH_AT unset (or not a real date) → no countdown, and the page
//     says "Opening soon in Harlem". This is the setting until the launch
//     gates are close to being met.
//   VITE_LAUNCH_AT set to an ISO date (launch is 2027-01-01T00:00:00-05:00,
//     midnight in Harlem) → the "Launching January 1st" line and the
//     countdown come back. Set it in Netlify and redeploy; no code change needed.
export function getLaunchAt() {
  const raw = String(import.meta.env.VITE_LAUNCH_AT ?? '').trim();
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

// "January 1st", in Harlem time, or null when no launch date is set.
export function getLaunchLabel() {
  const launchAt = getLaunchAt();
  if (launchAt === null) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    month: 'long', day: 'numeric', timeZone: 'America/New_York',
  }).formatToParts(new Date(launchAt));
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] || 'th');
  return `${month} ${day}${suffix}`;
}

// ── "WHAT IS UNIS?" VIDEO ───────────────────────────────────────────────────
// The short explainer the Coming soon page plays in a pop-up. OPTIONAL: with
// no video address set, the page shows no video button at all, so the page can
// ship before the video is made.
//   VITE_EXPLAINER_VIDEO_URL   the MP4 (vertical, captions burned in), e.g. its
//                              public address in the Unis R2 media bucket
//   VITE_EXPLAINER_POSTER_URL  optional: the cover image shown before it plays
// Only https:// (http:// for local work) or a path on this site ("/...") count.
const MEDIA_URL = /^(https?:\/\/[^\s]+|\/(?!\/)[^\s]*)$/i;

function videoFrom(rawSrc, rawPoster) {
  const src = String(rawSrc ?? '').trim();
  if (!MEDIA_URL.test(src)) return null;
  const poster = String(rawPoster ?? '').trim();
  return { src, poster: MEDIA_URL.test(poster) ? poster : null };
}

export function getExplainerVideo() {
  return videoFrom(
    import.meta.env.VITE_EXPLAINER_VIDEO_URL,
    import.meta.env.VITE_EXPLAINER_POSTER_URL,
  );
}

// ── "HOW DO I EARN?" VIDEO ──────────────────────────────────────────────────
// The Community Share explainer, in the same pop-up, beside the first button.
// Works the same way: no address set, no button.
//   VITE_EARN_VIDEO_URL   the MP4
//   VITE_EARN_POSTER_URL  optional: the cover image
export function getEarnVideo() {
  return videoFrom(
    import.meta.env.VITE_EARN_VIDEO_URL,
    import.meta.env.VITE_EARN_POSTER_URL,
  );
}

export function isPrelaunch() {
  const flag = String(import.meta.env.VITE_PRELAUNCH ?? '').trim().toLowerCase();
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return Boolean(import.meta.env.PROD);
}

export function getBackstagePath() {
  const raw = String(import.meta.env.VITE_BACKSTAGE_PATH ?? '').trim();
  if (!raw) return null;
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`;
  const clean = withSlash.replace(/\/+$/, '');
  // Refuse a path that would swallow the whole site or a public page.
  if (clean === '' || clean === '/' || isOpenPath(clean)) return null;
  return clean;
}

function normalize(pathname = '/') {
  const p = pathname.replace(/\/+$/, '');
  return p === '' ? '/' : p;
}

export function isOpenPath(pathname) {
  const p = normalize(pathname);
  return OPEN_PATHS.some((open) => p === open || p.startsWith(`${open}/`));
}

export function isBackstagePath(pathname) {
  const backstage = getBackstagePath();
  return Boolean(backstage) && normalize(pathname) === backstage;
}

// ── BACKSTAGE PASS ──────────────────────────────────────────────────────────
// Anyone who signs in ON THE BACKSTAGE PAGE gets the full app in that browser,
// not just admins (Login.jsx grants the pass; logout clears it). The pass is
// tied to that one account, so someone else signing in on the same browser
// through the normal pages doesn't inherit it.
//
// Who can sign in at all is decided by the SERVER, so that is the switch:
//   Railway UNIS_PRELAUNCH = "true"  → only admin accounts can sign in (normal)
//   Railway UNIS_PRELAUNCH = "false" → any verified account can sign in on the
//                                      backstage page (e.g. a test artist)
// The public keeps seeing the Coming soon page either way, because only the
// backstage page hands out the pass. Turn VITE_PRELAUNCH off only on launch day.
const BACKSTAGE_PASS_KEY = 'unis_backstage_pass';

export function grantBackstagePass(userId) {
  if (!userId) return;
  try { localStorage.setItem(BACKSTAGE_PASS_KEY, String(userId)); } catch { /* storage blocked */ }
}

export function clearBackstagePass() {
  try { localStorage.removeItem(BACKSTAGE_PASS_KEY); } catch { /* storage blocked */ }
}

function hasBackstagePass(user) {
  try {
    const passFor = localStorage.getItem(BACKSTAGE_PASS_KEY);
    return Boolean(passFor && user?.userId && passFor === String(user.userId));
  } catch {
    return false;
  }
}

// Who gets the real app before launch: any account with an admin role
// (moderator, admin or super_admin), plus any account that signed in on the
// backstage page. AuthContext fills user.adminRole on load and on login.
export function canEnterApp(user) {
  return Boolean(user?.adminRole) || hasBackstagePass(user);
}

/**
 * Decides what AppLayout renders for this request.
 *   'app'        → the full app, exactly as today
 *   'open'       → the page on its own (no sidebar, player or notifications)
 *   'backstage'  → the login form, on the secret path
 *   'enter'      → an admin who is already signed in hit the secret path;
 *                  send them into the app
 *   'comingSoon' → the Coming soon page
 *   'wait'       → auth hasn't resolved yet; render nothing (no flash)
 */
export function resolveGate({ pathname, user, authLoaded }) {
  if (!isPrelaunch()) return 'app';
  if (!authLoaded) return 'wait';
  if (canEnterApp(user)) return isBackstagePath(pathname) ? 'enter' : 'app';
  if (isBackstagePath(pathname)) return 'backstage';
  if (isOpenPath(pathname)) return 'open';
  return 'comingSoon';
}

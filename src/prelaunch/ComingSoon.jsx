// =============================================================================
// ComingSoon.jsx — what every visitor sees while the pre-launch gate is on.
//
// The one big visual moment is the skyline at the bottom: a Harlem-style
// skyline drawn entirely out of equalizer bars, in the user's theme color. On
// load the bars rise left to right like a sound check, then keep breathing.
// Reduced-motion users get the finished skyline with no movement.
//
// "Sign up" opens the real CreateAccountWizard in place. Closing it (X, Escape,
// or the Done button) leaves the visitor right here — never on the login page.
// "What is Unis?" (ExplainerVideo) plays the one-minute explainer in a pop-up,
// and only shows once a video address is set (getExplainerVideo). "How do I
// earn?" beside it plays the Community Share video the same way
// (getEarnVideo). Each end card opens sign-up. "How Unis works" opens the help center (/help is open before
// launch), "Find your invite code" (FindMyCode) gives someone who already
// signed up their code back, and the waitlist link opens the pitch page for
// people outside Harlem.
//
// Behind it all, a faint photo of the Harlem viaduct's steel arches,
// tinted in the theme color and faded out behind the words (.cs-backdrop).
//
// The "Doors open in" countdown (LaunchCountdown) only shows when a launch date
// is set (VITE_LAUNCH_AT, see prelaunchConfig). With a date it sits beside the
// headline on wide screens and under the copy on phones. Without one, the page
// says "Opening soon in Harlem" and the OpeningBoard takes that spot: 1,000
// lights and "Doors open at 1,000 members".
// =============================================================================

import { useCallback, useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import CreateAccountWizard from '../createAccountWizard';
import LaunchCountdown from './LaunchCountdown';
import OpeningBoard from './OpeningBoard';
import ExplainerVideo from './ExplainerVideo';
import FindMyCode from './FindMyCode';
import { getLaunchLabel, getExplainerVideo, getEarnVideo } from './prelaunchConfig';
// The remastered logo (utils/themeLogo), picked the same way as the header:
// guests always see blue.
import { themeLogo } from '../utils/themeLogo';

const SOCIAL_LINKS = [
  { label: 'Instagram', href: 'https://www.instagram.com/joinunis' },
  { label: 'TikTok', href: 'https://www.tiktok.com/@joinunis6' },
  { label: 'X', href: 'https://x.com/joinunis' },
  { label: 'YouTube', href: 'https://www.youtube.com/@joinunis' },
];
import './ComingSoon.scss';

const BAR_COUNT = 96;

// Deterministic pseudo-random (mulberry32) so the skyline is identical on every
// visit and in every test run.
function seeded(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// Tall "buildings" placed along the skyline: [center as 0–1 of width, width in
// bars, height as 0–1 of the skyline area].
const TOWERS = [
  [0.07, 5, 0.62],
  [0.19, 3, 0.48],
  [0.31, 7, 0.86],  // the landmark tower
  [0.46, 4, 0.55],
  [0.58, 6, 0.74],
  [0.71, 3, 0.5],
  [0.83, 8, 0.95],  // the tallest, off to the right
  [0.95, 4, 0.58],
];

export function buildSkyline(count = BAR_COUNT) {
  const rand = seeded(1958); // any fixed seed; this one draws a balanced skyline
  return Array.from({ length: count }, (_, i) => {
    const x = i / (count - 1);
    // Low-rise rooftops: a rolling base with a little noise.
    let h = 0.16 + 0.1 * Math.sin(x * 9.5) + 0.08 * Math.sin(x * 23 + 1.3) + rand() * 0.09;
    for (const [cx, w, th] of TOWERS) {
      const d = Math.abs(i - cx * (count - 1));
      if (d <= w / 2) h = Math.max(h, th - d * 0.035 + rand() * 0.03);
    }
    h = Math.min(1, Math.max(0.08, h));
    return {
      h: Number(h.toFixed(3)),
      rise: Number((x * 1.1).toFixed(3)),            // sound-check sweep delay (s)
      dur: Number((2.4 + rand() * 2.6).toFixed(2)),   // idle breathing length (s)
    };
  });
}

// autoSignup / initialReferralCode: set by /join/CODE (JoinPage), which opens
// sign-up straight away with that code filled in.
export default function ComingSoon({ autoSignup = false, initialReferralCode = '' }) {
  const { user, logout, isGuest, theme } = useAuth();
  const [showSignup, setShowSignup] = useState(autoSignup);
  const [justSignedUp, setJustSignedUp] = useState(false);
  const [showFindCode, setShowFindCode] = useState(false);
  const closeFindCode = useCallback(() => setShowFindCode(false), []);
  // { src, poster } once VITE_EXPLAINER_VIDEO_URL is set; null hides the button.
  const video = useMemo(() => getExplainerVideo(), []);
  const earnVideo = useMemo(() => getEarnVideo(), []);
  const bars = useMemo(() => buildSkyline(), []);
  // e.g. "January 1st", or null while no launch date is set.
  const launchLabel = useMemo(() => getLaunchLabel(), []);
  const statusLine = launchLabel ? `Launching ${launchLabel}` : 'Opening soon in Harlem';

  useEffect(() => {
    const previous = document.title;
    document.title = launchLabel ? `Unis — launching ${launchLabel}` : 'Unis — opening soon in Harlem';
    return () => { document.title = previous; };
  }, [launchLabel]);

  const handle = user?.username || user?.displayName || null;
  // Guests always get the default blue mark, exactly as the header does.
  const activeLogo = themeLogo(isGuest ? 'blue' : theme);

  return (
    <div className="cs-page">
      <div className="cs-backdrop" aria-hidden="true" />

      <header className="cs-top">
        <img className="cs-logo" src={activeLogo} alt="UNIS" draggable="false" />
        <nav className="cs-legal" aria-label="Legal">
          <Link to="/help">Help</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/privacy">Privacy</Link>
        </nav>
      </header>

      <main className={`cs-main${launchLabel ? '' : ' cs-main--board'}`}>
        <p className="cs-status">
          <span className="cs-status-dot" aria-hidden="true" />
          {statusLine}
        </p>

        <h1 className="cs-headline">
          <span className="cs-line">Harlem decides</span>
          <span className="cs-line">what plays next.</span>
        </h1>

        <p className="cs-lede">
          Unis is a music app where local artists get heard and the people
          who live here vote on who&rsquo;s best, with a new number one every
          day. It&rsquo;s free, and you join with a code from someone
          who&rsquo;s already in.
        </p>

        {launchLabel ? <LaunchCountdown /> : <OpeningBoard />}

        <div className={`cs-actions${video || earnVideo ? ' cs-actions--video' : ''}${video && earnVideo ? ' cs-actions--videos' : ''}`} aria-live="polite">
          {user ? (
            <div className="cs-note">
              <p>
                You&rsquo;re signed up{handle ? <> as <strong>@{handle}</strong></> : null}.
                We&rsquo;ll email you when Unis opens.
              </p>
              <button type="button" className="cs-text-btn" onClick={logout}>
                Sign out
              </button>
            </div>
          ) : justSignedUp ? (
            <div className="cs-note">
              <p>
                Check your inbox and verify your email. That&rsquo;s it &mdash;
                we&rsquo;ll email you when Unis opens.
              </p>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="cs-signup"
                onClick={() => setShowSignup(true)}
              >
                Sign up
              </button>
              {video && (
                <ExplainerVideo
                  src={video.src}
                  poster={video.poster}
                  onSignup={() => setShowSignup(true)}
                />
              )}
              {earnVideo && (
                <ExplainerVideo
                  src={earnVideo.src}
                  poster={earnVideo.poster}
                  title="How do I earn?"
                  length="2 min"
                  spokenLength="two-minute"
                  onSignup={() => setShowSignup(true)}
                />
              )}
              <Link to="/help" className="cs-help">
                How Unis works
              </Link>
              {/* Ends the buttons row: the text links start on a new line. */}
              <span className="cs-break" aria-hidden="true" />
              <button type="button" className="cs-find" onClick={() => setShowFindCode(true)}>
                <span className="cs-find__lead">Already signed up? </span>Find your invite code
              </button>
              <Link to="/waitlist" className="cs-waitlist">
                Not in Harlem? Join the waitlist
              </Link>
            </>
          )}
          {(user || justSignedUp) && (
            <Link to="/help" className="cs-help">
              How Unis works
            </Link>
          )}
        </div>
      </main>

      <div className="cs-skyline" aria-hidden="true">
        {bars.map((b, i) => (
          <span
            key={i}
            className="cs-bar"
            style={{
              '--h': b.h,
              '--rise': `${b.rise}s`,
              '--dur': `${b.dur}s`,
            }}
          />
        ))}
      </div>

      <footer className="cs-foot">
        <span>&copy; {new Date().getFullYear()} Unis Music Corporation</span>
        {/* Unis's social profiles (marketing item 19). The same four are in
            the Organization data in index.html, so keep the two lists alike. */}
        <nav className="cs-social" aria-label="Unis on social media">
          {SOCIAL_LINKS.map((link) => (
            <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">
              {link.label}
            </a>
          ))}
        </nav>
      </footer>

      <FindMyCode open={showFindCode} onClose={closeFindCode} />

      <CreateAccountWizard
        show={showSignup}
        prelaunch
        initialReferralCode={initialReferralCode}
        onClose={() => setShowSignup(false)}
        onSuccess={() => {
          setShowSignup(false);
          setJustSignedUp(true);
        }}
      />
    </div>
  );
}

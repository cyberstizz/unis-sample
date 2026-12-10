import React, { useState, useRef, useEffect, useContext, useCallback } from "react";
import { createPortal } from "react-dom";
import "./header.scss";
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { PlayerContext } from './context/playercontext';
import { isPrelaunch, canEnterApp } from './prelaunch/prelaunchConfig';
import { buildUrl } from './utils/buildUrl';
import { attachMediaElement, subscribeBeat, ensureRunning, isPulseEnabled } from './utils/bassReactor';
import { createLogoMotionState, stepLogoMotion, logoStyle } from './utils/logoMotion';
import {
  GESTURE_CONFIG, playLogoGesture, isGestureRunning, createPlaybackGestureTracker,
} from './utils/logoGestures';
import { onSplashGone } from './boot/bootSplash';
import { MenuIcon, SignInIcon } from './icons/UnisIcons';
import UnisWordmark from './components/UnisWordmark';
import { themeKey } from './utils/wordmarkArt';

// Computers (the sidebar is always there): your picture opens the account
// menu. Phones and tablets: it opens the sidebar drawer.
const DESKTOP_QUERY = '(min-width: 1025px)';
const isDesktopNow = () => typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && !!window.matchMedia(DESKTOP_QUERY)?.matches;

const Header = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, isGuest, theme } = useAuth();
  const { audioRef, isPlaying, currentMedia, navDirectionRef, isExpanded } = useContext(PlayerContext) || {};
  const mediaId = currentMedia
    ? (currentMedia.id ?? currentMedia.songId ?? currentMedia.url ?? currentMedia.fileUrl ?? null)
    : null;
  // ★ Dec 2026: one header everywhere, just your picture and the logo.
  //   Search moved to the sidebar (computers) and the bottom bar's Search
  //   tab (phones); Vote, Awards, Find, Earnings and Messages live in the
  //   sidebar.
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState(null);   // where the account menu opens
  const [desktop, setDesktop] = useState(isDesktopNow);
  const dropRef = useRef(null);
  const meBtnRef = useRef(null);
  const [shouldBreathe, setShouldBreathe] = useState(false);
  const menuRef = useRef(null);
  const logoImgRef = useRef(null);
  const logoBtnRef = useRef(null);

  // ─── LOGO GESTURES (see utils/logoGestures.js) ─────────────────
  const gestureRef = useRef(null);          // the Animation currently playing
  const trackerRef = useRef(null);
  if (!trackerRef.current) trackerRef.current = createPlaybackGestureTracker();
  const prevMediaIdRef = useRef(mediaId);   // restored song on load ≠ a change
  const prevPlayingRef = useRef(isPlaying);
  const pauseTimerRef = useRef(null);
  const hasPlayedRef = useRef(false);       // any playback yet this page session?

  // Breath animation: only on first page load of session
  useEffect(() => {
    try {
      const hasPlayed = sessionStorage.getItem('unis-logo-breathed');
      if (!hasPlayed) {
        // With the launch splash up, the stretch waits for the splash's
        // wordmark to land here and plays at once, as the "catch". With no
        // splash it plays straight away, as before.
        onSplashGone((landed) => setShouldBreathe(landed ? 'landing' : true));
        sessionStorage.setItem('unis-logo-breathed', 'true');
      }
    } catch (e) {
      // sessionStorage may be unavailable (private mode, etc.) — skip silently
    }
  }, []);

  const runGesture = useCallback((name, opts = {}) => {
    const anim = playLogoGesture(logoImgRef.current, name, { ...opts, current: gestureRef.current });
    if (anim) gestureRef.current = anim;
  }, []);

  const clearPauseTimer = () => {
    if (pauseTimerRef.current) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
  };

  // Song change → sway; resume → hop; pause → squash.
  useEffect(() => {
    const now = performance.now();
    const tracker = trackerRef.current;

    if (mediaId !== prevMediaIdRef.current) {
      const hadPrevious = prevMediaIdRef.current != null;
      prevMediaIdRef.current = mediaId;
      if (mediaId != null) {
        clearPauseTimer(); // a "pause" while switching songs isn't a pause
        const result = tracker.songChanged({
          hadPrevious, navMarker: navDirectionRef?.current, nowMs: now,
        });
        if (navDirectionRef) navDirectionRef.current = null;
        if (result) runGesture('sway', { direction: result.direction });
      }
    }

    if (isPlaying !== prevPlayingRef.current) {
      prevPlayingRef.current = isPlaying;
      if (isPlaying) {
        hasPlayedRef.current = true;
        clearPauseTimer();
        if (tracker.playStarted({ nowMs: now }) === 'hop') runGesture('hop');
      } else if (tracker.playStopped({ ended: !!audioRef?.current?.ended, nowMs: now })) {
        clearPauseTimer();
        pauseTimerRef.current = setTimeout(() => {
          pauseTimerRef.current = null;
          const media = audioRef?.current;
          if (media && !media.paused) return; // it was a blip, not a pause
          tracker.pauseConfirmed();
          runGesture('squash');
        }, GESTURE_CONFIG.pauseConfirmMs);
      }
    }
  }, [mediaId, isPlaying, audioRef, navDirectionRef, runGesture]);

  // Playback failure → shake. Media 'error' events don't bubble, so we listen
  // in the capture phase on document; that also survives the player swapping
  // between its <audio> and <video> elements. Ignored: errors from clearing
  // the player (empty src) and a stale restored song failing to preload
  // before the user has played anything.
  useEffect(() => {
    const onError = (e) => {
      const media = audioRef?.current;
      if (!media || e.target !== media) return;
      if (!media.getAttribute('src')) return;
      if (!hasPlayedRef.current && media.paused) return;
      runGesture('shake');
    };
    document.addEventListener('error', onError, true);
    return () => document.removeEventListener('error', onError, true);
  }, [audioRef, runGesture]);

  // Unmount: stop any pending squash and running gesture.
  useEffect(() => () => {
    clearPauseTimer();
    if (gestureRef.current) {
      try { gestureRef.current.cancel(); } catch { /* already finished */ }
    }
  }, []);

  // Press-in on tap (the look is CSS: .header-logo.is-pressed).
  const pressLogo = () => logoBtnRef.current?.classList.add('is-pressed');
  const releaseLogo = () => logoBtnRef.current?.classList.remove('is-pressed');

  // ─── BEAT-REACTIVE LOGO ────────────────────────────────────────
  // While a track is playing, the shared media element is routed through
  // bassReactor. ★ The logo pops on every kick and (a little smaller) every
  // snare, and eases right back; piano, vocals, bass lines and hi-hats never
  // move it (utils/logoMotion.js, drumKick / drumSnare in bassReactor.js).
  // Pops are held at rest while muted (volume 0) and while a gesture plays.
  // We mutate the <img> style directly in the rAF callback: no React state,
  // no re-renders.
  //
  // Requirements handled elsewhere:
  //  • player.jsx renders <audio>/<video> with crossOrigin="anonymous"
  //  • the R2 bucket must have a CORS policy allowing this origin,
  //    otherwise attachMediaElement refuses / audio would go silent
  //  • prefers-reduced-motion disables the effect entirely
  //  • isPulseEnabled() is a localStorage kill switch ('unis-logo-pulse')
  useEffect(() => {
    const img = logoImgRef.current;
    if (!img) return;

    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const clear = () => {
      img.style.transform = '';
      img.style.filter = '';
    };

    // ★ Dec 6 2026 (speed): also still while Now Playing is open; it covers
    //   the header, so a dancing logo there is work nobody sees.
    if (reduced || !isPulseEnabled() || !isPlaying || !audioRef?.current || isExpanded) {
      clear();
      return;
    }

    const attached = attachMediaElement(audioRef.current);
    if (!attached) {
      clear();
      return;
    }

    const m = createLogoMotionState();

    const unsubscribe = subscribeBeat((beat) => {
      const media = audioRef.current;
      if (!media || media.muted || media.volume === 0 || isGestureRunning(gestureRef.current)) {
        m.pulse = 0;
        img.style.transform = '';
        img.style.filter = '';
        return;
      }
      const { transform, filter } = logoStyle(stepLogoMotion(m, beat));
      img.style.transform = transform;
      img.style.filter = filter;
    });
    ensureRunning();

    return () => {
      unsubscribe();
      clear();
    };
  }, [isPlaying, audioRef, isExpanded]);

  const handleHome = () => {
    if (location.pathname !== '/') {
      navigate('/');
    }
  };

  const handleLogout = async () => { setUserMenuOpen(false); logout(); };

  // Which screen we're on decides what your picture opens.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const m = window.matchMedia(DESKTOP_QUERY);
    if (!m) return undefined;
    const onChange = () => {
      setDesktop(!!m.matches);
      if (!m.matches) setUserMenuOpen(false);
    };
    onChange();
    m.addEventListener?.('change', onChange);
    return () => m.removeEventListener?.('change', onChange);
  }, []);

  const handleMe = (e) => {
    if (desktop) {
      // ★ The menu is drawn in a layer over the whole app (the header sits
      //   in the page column, which the sidebar covers), placed under the
      //   picture.
      const r = e.currentTarget.getBoundingClientRect();
      setMenuPos({ top: Math.round(r.bottom + 10), left: Math.round(r.left) });
      setUserMenuOpen((o) => !o);
      return;
    }
    window.dispatchEvent(new CustomEvent('unis:toggle-sidebar'));
  };

  // Closes on a click outside the picture and the menu, on Escape (focus
  // goes back to the picture), and when the window is resized.
  useEffect(() => {
    const handleOutside = (e) => {
      const inPicture = menuRef.current && menuRef.current.contains(e.target);
      const inMenu = dropRef.current && dropRef.current.contains(e.target);
      if (!inPicture && !inMenu) setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setUserMenuOpen(false);
      meBtnRef.current?.focus();
    };
    const onResize = () => setUserMenuOpen(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [userMenuOpen]);

  // The logo follows the signed-in user's theme; a guest always gets the
  // blue one, so the header never shows the last user's themed logo.
  // UnisWordmark applies the same rule; data-theme-logo records it.
  const logoTheme = isGuest ? 'blue' : themeKey(theme);


  const FAVICON_MAP = {
    blue: "../public/favicons/logo-blue.ico",
    orange: "../public/favicons/logo-orange.ico",
    red: "../public/favicons/logo-red.ico",
    green: "../public/favicons/logo-green.ico",
    purple: "../public/favicons/logo-purple.ico",
    yellow: "../public/favicons/logo-gold.ico",
    dianna: "../public/favicons/logo-dianna.ico",
  };

  const THEME_COLOR_FALLBACKS = {
    blue: "#1d42a8",
    orange: "#f97316",
    red: "#ef4444",
    green: "#22c55e",
    purple: "#8b5cf6",
    yellow: "#d4a017",
    dianna: "#d4a017",
  };


  useEffect(() => {
    // Guests always resolve to the blue theme so favicon + browser chrome
    // never carry over a previous user's color.
    const fallbackTheme = "blue";
    const safeTheme = isGuest ? fallbackTheme : (theme || fallbackTheme);

    // 1. Update favicon
    const faviconHref = FAVICON_MAP[safeTheme] || FAVICON_MAP[fallbackTheme];

    let favicon = document.querySelector("link[rel='icon']");
    if (!favicon) {
      favicon = document.createElement("link");
      favicon.rel = "icon";
      document.head.appendChild(favicon);
    }

    favicon.type = "image/x-icon";

    // The query string helps force browsers to refresh the icon instead of using cache.
    favicon.href = `${faviconHref}?theme=${safeTheme}`;

    // 2. Update browser top theme color
    const rootStyles = getComputedStyle(document.documentElement);

    // For guests, prefer the hardcoded blue fallback over the (possibly stale)
    // --unis-primary custom property.
    const cssThemeColor = isGuest
      ? THEME_COLOR_FALLBACKS[fallbackTheme]
      : (rootStyles.getPropertyValue("--unis-primary").trim() ||
         THEME_COLOR_FALLBACKS[safeTheme] ||
         THEME_COLOR_FALLBACKS[fallbackTheme]);

    let themeColorMeta = document.querySelector("meta[name='theme-color']");
    if (!themeColorMeta) {
      themeColorMeta = document.createElement("meta");
      themeColorMeta.name = "theme-color";
      document.head.appendChild(themeColorMeta);
    }

    themeColorMeta.setAttribute("content", cssThemeColor);

    // Optional: useful for pinned tiles / some browser integrations
    let tileColorMeta = document.querySelector("meta[name='msapplication-TileColor']");
    if (!tileColorMeta) {
      tileColorMeta = document.createElement("meta");
      tileColorMeta.name = "msapplication-TileColor";
      document.head.appendChild(tileColorMeta);
    }

    tileColorMeta.setAttribute("content", cssThemeColor);
  }, [theme, isGuest]);

  const getInitial = () => {
    if (user?.username) return user.username.charAt(0).toUpperCase();
    return "U";
  };

  // Before launch, the pages anyone can open (Help, Terms, Privacy…) show only
  // the logo here: no search (it would list songs and artists), no app links,
  // no sign-in. Admins, who are let into the app, see the full header.
  const locked = isPrelaunch() && !canEnterApp(user);

  return (
    <header className={`app-header ${isGuest ? 'app-header--guest' : ''}`}>
      <div className="header-inner">
        {/* Left: menu (signed out, phones) or your picture, then the logo */}
        <div className="header-left">
          {!locked && !user && <button
            type="button"
            className="header-hamburger"
            onClick={() => window.dispatchEvent(new CustomEvent('unis:toggle-sidebar'))}
            aria-label="Toggle navigation menu"
          >
            <MenuIcon size={18} />
          </button>}

          {/* Signed in: your picture. Phones open the menu; computers open
              the account menu (Profile or Dashboard, Log out). */}
          {!locked && user && (
            <div className="header-acct" ref={menuRef}>
              <button
                ref={meBtnRef}
                type="button"
                className="header-me"
                onClick={handleMe}
                aria-label={desktop ? 'Account menu' : 'Open menu'}
                {...(desktop ? { 'aria-expanded': userMenuOpen } : {})}
              >
                {buildUrl(user?.photoUrl)
                  ? <img src={buildUrl(user.photoUrl)} alt="" />
                  : <span className="header-me__initial">{getInitial()}</span>}
              </button>

              {desktop && userMenuOpen && createPortal(
                <div
                  ref={dropRef}
                  className="user-dropdown"
                  style={menuPos ? { top: menuPos.top, left: menuPos.left } : undefined}
                >
                  <div className="dropdown-user-info">
                    <span className="dropdown-username">{user.username}</span>
                  </div>
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      navigate(user?.role === 'artist' ? '/artistDashboard' : '/profile');
                      setUserMenuOpen(false);
                    }}
                  >
                    {user?.role === 'artist' ? 'Dashboard' : 'Profile'}
                  </button>
                  <div className="dropdown-divider" />
                  <button type="button" className="dropdown-item logout" onClick={handleLogout}>
                    Log out
                  </button>
                </div>,
                document.getElementById('root') || document.body,
              )}
            </div>
          )}

          <button
            ref={logoBtnRef}
            type="button"
            className="header-logo"
            onClick={handleHome}
            onPointerDown={pressLogo}
            onPointerUp={releaseLogo}
            onPointerLeave={releaseLogo}
            onPointerCancel={releaseLogo}
            aria-label="Go to Unis home"
          >
            {/* ★ Dec 2026: the remastered wordmark, drawn by the browser in the
                user's theme. Two pixel-tuned cuts: 20px on computers, 15px on
                phones (header.scss shows one). Gestures and the beat pops move
                this wrapper. */}
            <span
              ref={logoImgRef}
              role="img"
              aria-label="UNIS"
              data-theme-logo={logoTheme}
              className={`logo-img ${shouldBreathe ? 'logo-breathe' : ''}`}
              style={shouldBreathe === 'landing' ? { animationDelay: '0s' } : undefined}
              onAnimationEnd={() => setShouldBreathe(false)}
            >
              <UnisWordmark height={20} className="logo-img__wide" decorative />
              <UnisWordmark height={15} className="logo-img__narrow" decorative />
            </span>
          </button>
        </div>

        {/* Right: Sign In for signed-out visitors */}
        {!locked && isGuest && (
          <div className="header-right">
            <button
              type="button"
              className="header-signin-btn"
              onClick={() => navigate('/login')}
              aria-label="Sign in to Unis"
            >
              <SignInIcon size={14} tone="on" />
              <span className="header-signin-btn__label">Sign In</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
};

export default Header;
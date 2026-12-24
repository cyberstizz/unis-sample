// src/sidebar.jsx
// ─────────────────────────────────────────────────────────────
// The Unis sidebar (v3, Nov 2026 redesign; attached frame Dec 2026).
//
// Desktop (>1024px): a panel attached to the left edge, from under the
//   header down to the bottom of the screen, 268px wide. The player dock
//   sits flush beside it. (Dec 2026: no gaps, no rounded floating panel, and
//   no collapse: the slim rail was buggy and it's gone.)
//   • Search moved into the header (Dec 2026 header redesign).
//   • Your turf: the user's jurisdiction in the serif italic the feed uses,
//     a live equaliser, and tonight's #1 song (today's song race, the same
//     standings call and URL the feed makes, so on the feed it comes from
//     the cache). The name opens the neighborhood page; the #1 line opens
//     that song. Signed-out visitors get a "Now live · Harlem" card that
//     opens Find.
//   • Links: Home, Feed, Discover, Charts, Vote, Messages (unread badge),
//     Find on the map, Earnings, Unis Plus (+ Artist pages, Admin).
//     (Dec 2026: Charts became the one rankings page, with Live and Winners
//     tabs. Awards (/milestones) and Leaderboards redirect there, so the
//     Awards link is gone.)
//   • Your playlists: the user's own and followed playlists with their
//     covers (already loaded by PlayerContext, no extra request). The one
//     the current song came from shows a moving equaliser.
//   • Account row: avatar, name and lifetime earnings; its ⋯ menu holds
//     Dashboard (or Profile), Settings, Help and Log out (Dec 2026: these
//     moved here from the header, which no longer shows your picture).
// Phone and tablet (≤1024px): a drawer over the page, opened by the logo
//   pill in the header ('unis:toggle-sidebar'). Dec 2026 redesign: your
//   account card at the top, then your neighborhood and the links the
//   bottom bar doesn't have, then Settings, Help and Log out at the foot.
//   Playlists live in the Library tab on phones.
//
// The panel itself never moves. When it's short, the playlists give up their
// room first (their list scrolls); only on a very short window do the links
// scroll too. Search, your turf and the account row always stay put.
//
// Every control is a real <button> or link, so the browser's focus ring
// shows for keyboard users only (never after a click).
// ─────────────────────────────────────────────────────────────
import React, { useState, useContext, useRef, useEffect, useMemo } from 'react';
import './sidebar.scss';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { apiCall } from './components/axiosInstance';
import { PlayerContext } from './context/playercontext';
import { buildUrl } from './utils/buildUrl';
import { fetchStandings } from './utils/standings';
import AuthGateSheet, { useAuthGate } from './AuthGateSheet';
import { useTeam } from './context/TeamContext';
import useUnreadMessages from './hooks/useUnreadMessages';
import { Heart as HeartIcon, History as HistoryIcon, BarChart3 as StatsIcon } from 'lucide-react';
import { wordmarkUrl } from './utils/wordmarkArt';
import { openCookieSettings } from './utils/consent';

const DESKTOP_MIN = 1025;          // matches sidebar.scss and player.scss
const PANEL_W = 268;               // the content column and the dock start here

// Signed-out visitors (and accounts without a jurisdiction yet) see the
// launch area. Change this when Unis opens beyond Harlem.
const GUEST_TURF = { name: 'Harlem', line: 'See who’s #1 uptown and downtown', path: '/findpage' };

const THEMES = ['blue', 'orange', 'red', 'green', 'purple', 'yellow', 'dianna'];

const isDesktop = () => typeof window !== 'undefined' && window.innerWidth >= DESKTOP_MIN;

// ★ Custom inline-SVG icon set (outline by default, duotone when active).
//   Inline SVGs are required here: Lucide does not render reliably inside
//   buttons in the web app, and the outline→duotone active swap needs a
//   fillable primary shape (class `fs`) plus accent-fill detail (`fs2`).
//   Stroke / fill are driven entirely by sidebar.scss.
const ICONS = {
  // ★ Nov 2026 bottom bar: Feed got its own page (/feed); Find, Awards,
  //   Earnings and Log out joined the phone menu.
  feed: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect className="fs" x="4" y="4" width="16" height="9" rx="2.4" />
      <path d="M4.5 16.6h15M4.5 20h9.5" />
    </svg>
  ),
  find: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  ),
  awards: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M5 5h3v1.5a2.5 2.5 0 0 0 2.4 2.5M16 5h3v1.5A2.5 2.5 0 0 1 16.6 9M12 13v4M8.5 20h7" />
    </svg>
  ),
  earnings: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle className="fs" cx="12" cy="12" r="8.4" />
      <path d="M12 6.5v11M14.6 9.2c0-1.1-1.2-1.8-2.6-1.8s-2.6.7-2.6 1.8 1.2 1.6 2.6 1.8 2.6.8 2.6 1.9-1.2 1.8-2.6 1.8-2.6-.7-2.6-1.8" />
    </svg>
  ),
  // Artist pages a team member helps run (artist teams, Nov 2026)
  team: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle className="fs" cx="9.5" cy="8.5" r="3.4" />
      <path d="M3.6 19c.7-3 3-4.8 5.9-4.8s5.2 1.8 5.9 4.8M15.6 5.4a3.3 3.3 0 0 1 0 6.3M17.4 14.6c1.6.6 2.6 2.2 3 4.4" />
    </svg>
  ),
  logout: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M14 4.5h3.6A1.4 1.4 0 0 1 19 5.9v12.2a1.4 1.4 0 0 1-1.4 1.4H14M10 16l-4-4 4-4M6 12h9" />
    </svg>
  ),
  home: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M4 10.5 12 4l8 6.5V19a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 19z" />
      <path d="M9.5 20.4v-5h5v5" />
    </svg>
  ),
  discover: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle className="fs" cx="12" cy="12" r="8.4" />
      <path className="fs2" d="M15.4 8.6l-2.1 4.7-4.7 2.1 2.1-4.7z" />
    </svg>
  ),
  vote: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect className="fs" x="4" y="4.5" width="16" height="15" rx="3.4" />
      <path d="M8.4 12l2.4 2.4L15.6 9.4" />
    </svg>
  ),
  charts: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M4.5 5h3v3h-3z" />
      <path d="M4.5 5h3v3h-3zM10.5 6.5h9M4.5 11h3M10.5 12.5h9M4.5 17h3M10.5 18.5h6" />
    </svg>
  ),
  messages: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M5 5.6h14a1.5 1.5 0 0 1 1.5 1.5v7.8A1.5 1.5 0 0 1 19 16.4h-9l-4 3.2v-3.2H5A1.5 1.5 0 0 1 3.5 14.9V7.1A1.5 1.5 0 0 1 5 5.6z" />
    </svg>
  ),
  plus: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M12 3.6l2.5 5.1 5.6.8-4.05 3.95.95 5.6L12 16.4l-5 2.65.95-5.6L3.9 9.5l5.6-.8z" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M12 2.9c.5 0 1 .06 1.45.18l.5 1.86c.57.22 1.1.53 1.58.92l1.86-.55c.6.58 1.1 1.28 1.5 2.04l-1.36 1.38c.1.5.16 1.03.16 1.57s-.06 1.07-.16 1.57l1.36 1.38c-.4.76-.9 1.46-1.5 2.04l-1.86-.55c-.48.39-1 .7-1.58.92l-.5 1.86c-.46.12-.95.18-1.45.18s-1-.06-1.45-.18l-.5-1.86a7.2 7.2 0 0 1-1.58-.92l-1.86.55a7.9 7.9 0 0 1-1.5-2.04l1.36-1.38A7.5 7.5 0 0 1 5.3 12c0-.54.06-1.07.16-1.57L4.1 9.05c.4-.76.9-1.46 1.5-2.04l1.86.55c.48-.39 1-.7 1.58-.92l.5-1.86C9.99 2.96 10.5 2.9 12 2.9z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  help: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle className="fs" cx="12" cy="12" r="8.4" />
      <path d="M9.7 9.4a2.4 2.4 0 1 1 3.1 2.9c-.6.2-.8.7-.8 1.3v.5" />
      <circle className="fs2" cx="12" cy="16.8" r="0.9" />
    </svg>
  ),
  admin: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M12 3.4l6.6 2.4v5.2c0 4.1-2.8 6.8-6.6 8.1-3.8-1.3-6.6-4-6.6-8.1V5.8z" />
      <path d="M9.2 12l2 2 3.6-4" />
    </svg>
  ),
  // ── Panel controls (drawn to the same rules) ──
  chevron: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9.5 6.5 15 12l-5.5 5.5" />
    </svg>
  ),
  add: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  place: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M4.5 19.5V9.6L12 4.5l7.5 5.1v9.9z" />
      <path d="M9.5 19.5v-5h5v5" />
    </svg>
  ),
  more: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  ),
  close: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
  note: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 18V6l10-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="16" r="2.5" />
    </svg>
  ),
};

// A playlist's cover: its own image, else a 2×2 mosaic of its first four
// songs (one image if it has fewer), else a music note.
const PlaylistCover = ({ playlist }) => {
  const [broken, setBroken] = useState(false);
  const cover = playlist.coverImageUrl && !broken ? buildUrl(playlist.coverImageUrl) : null;
  const art = (playlist.firstFourArtworks || []).filter(Boolean).map((u) => buildUrl(u));
  const morph = `playlist:${playlist.id || playlist.playlistId}`; // ★ the cover flies to the playlist page

  if (cover) {
    return <span className="sb-cover" data-morph={morph}><img src={cover} alt="" loading="lazy" onError={() => setBroken(true)} /></span>;
  }
  if (art.length >= 4) {
    return (
      <span className="sb-cover sb-cover--mosaic" data-morph={morph}>
        {art.slice(0, 4).map((u, i) => <img key={i} src={u} alt="" loading="lazy" />)}
      </span>
    );
  }
  if (art.length) {
    return <span className="sb-cover" data-morph={morph}><img src={art[0]} alt="" loading="lazy" /></span>;
  }
  return <span className="sb-cover sb-cover--empty">{ICONS.note}</span>;
};

// Four little level bars: the same mark as the launch splash and the tour.
const Equalizer = ({ label }) => (
  <span
    className="sb-eq"
    {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
  >
    <i /><i /><i /><i />
  </span>
);

const songsWord = (n) => `${n} ${n === 1 ? 'song' : 'songs'}`;

const formatMoney = (amount) => {
  const n = typeof amount === 'number' ? amount : parseFloat(amount);
  if (!Number.isFinite(n)) return '$0.00';
  if (n >= 1000) return `$${Math.round(n).toLocaleString()}`;
  return `$${n.toFixed(2)}`;
};

// Legal links: the website footer left the app pages (Dec 2026, Unis style),
// so Privacy, Terms, Cookies, Cookie settings and Report infringement live at
// the foot of the menu instead, on every page and for guests too.
const LegalLinks = ({ go }) => (
  <nav className="sb-legal" aria-label="Legal">
    <button type="button" onClick={() => go('/privacy')}>Privacy</button>
    <button type="button" onClick={() => go('/terms')}>Terms</button>
    <button type="button" onClick={() => go('/cookie')}>Cookies</button>
    <button type="button" onClick={openCookieSettings}>Cookie settings</button>
    <button type="button" onClick={() => go('/report')}>Report infringement</button>
    <span className="sb-legal__copy">© {new Date().getFullYear()} Unis</span>
  </nav>
);

const Sidebar = () => {
  const [isOpen, setIsOpen] = useState(false);          // the phone/tablet drawer
  const [desktop, setDesktop] = useState(isDesktop);
  const { user, isGuest, theme, logout } = useAuth();
  const { triggerGate, gateProps } = useAuthGate();
  const { managing } = useTeam();
  const player = useContext(PlayerContext) || {};
  const {
    playlists = [],
    followedPlaylists = [],
    currentMedia,
    isPlaying,
  } = player;
  const navigate = useNavigate();
  const location = useLocation();
  const sidebarRef = useRef(null);

  const path = location?.pathname || '/';
  const signedIn = !!user && !isGuest;

  // ── Unread messages badge (shared with the header's Messages button) ──
  const inboxCount = useUnreadMessages(signedIn);

  // ── Account menu (computers) ────────────────────────────────
  const [acctOpen, setAcctOpen] = useState(false);
  const acctRef = useRef(null);
  const acctBtnRef = useRef(null);

  // ── Lifetime earnings for the account row ──────────────────
  const [lifetime, setLifetime] = useState(null);
  useEffect(() => {
    if (!signedIn) { setLifetime(null); return undefined; }
    let alive = true;
    (async () => {
      try {
        const res = await apiCall({ url: '/v1/earnings/my-summary' });
        if (!alive) return;
        const s = res?.data || {};
        const ref = Number(s?.referralEarnings?.lifetime) || 0;
        const sup = Number(s?.supporterEarnings?.lifetime) || 0;
        const explicit = Number(s?.totalEarnings?.lifetime);
        setLifetime(Number.isFinite(explicit) && explicit > 0 ? explicit : ref + sup);
      } catch (err) {
        console.error('[Sidebar] lifetime earnings failed (figure hidden):', err?.message || err);
      }
    })();
    return () => { alive = false; };
  }, [signedIn]);

  // ── Tonight's #1 in the user's jurisdiction ────────────────
  // Same call (and URL) as the feed's daily race, so it's a cache hit there.
  const jName = user?.jurisdiction?.name || null;
  const jId = user?.jurisdiction?.jurisdictionId || null;
  const [leader, setLeader] = useState(null);

  useEffect(() => {
    if (!jId) { setLeader(null); return undefined; }
    let alive = true;
    const load = () => fetchStandings({ type: 'song', jurisdictionId: jId, genre: 'all', period: 'daily', limit: 50 })
      .then((board) => {
        if (!alive) return;
        const top = (board?.entries || []).find((e) => e.points > 0);
        setLeader(top
          ? {
            songId: top.songId ?? top.id ?? null,
            name: top.name,
            artistName: top.artistName,
            live: (board.state || 'LIVE') === 'LIVE',
          }
          : null);
      })
      .catch((err) => {
        console.error('[Sidebar] tonight’s #1 failed (line hidden):', err?.message || err);
        if (alive) setLeader(null);
      });
    load();
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      window.removeEventListener('focus', load);
    };
  }, [jId]);

  // ── Width the content column leaves for us ──────────────────
  // The panel sits flush against the left edge, so the content column and
  // the player dock start exactly at its width.
  useEffect(() => {
    const apply = () => {
      const d = isDesktop();
      setDesktop(d);
      if (d) setIsOpen(false);
      else setAcctOpen(false);
      document.documentElement.style.setProperty('--sidebar-width', `${d ? PANEL_W : 0}px`);
    };
    apply();
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, []);

  // ── The drawer (phone / tablet) ─────────────────────────────
  useEffect(() => {
    const onToggle = () => setIsOpen((prev) => !prev);
    window.addEventListener('unis:toggle-sidebar', onToggle);
    return () => window.removeEventListener('unis:toggle-sidebar', onToggle);
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setIsOpen(false); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  const closeDrawer = () => setIsOpen(false);

  // The account menu closes on a click outside it, on Escape (focus goes
  // back to the account row) and when the page changes.
  useEffect(() => {
    if (!acctOpen) return undefined;
    const onDown = (e) => {
      if (acctRef.current && !acctRef.current.contains(e.target)) setAcctOpen(false);
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setAcctOpen(false);
      acctBtnRef.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [acctOpen]);

  useEffect(() => { setAcctOpen(false); }, [path]);

  const handleNav = (to) => {
    navigate(to);
    setAcctOpen(false);
    if (!isDesktop()) setIsOpen(false);
  };

  // The logo at the top of the drawer. Already home: just close the menu.
  const goHome = () => { if (path === '/') closeDrawer(); else handleNav('/'); };

  const handleProfile = () => {
    if (user?.role === 'artist') handleNav('/artistDashboard');
    else handleNav('/profile');
  };

  // ★ Playlists live on their own page now (/playlists). New playlist opens
  // its create sheet there; the old popup manager is no longer opened.
  const handleNewPlaylist = () => handleNav('/playlists?new=1');
  const handleLibrary = () => handleNav('/playlists');

  // Gated actions (same behaviour as before the redesign)
  const onMessages = () => { if (isGuest) { triggerGate('profile'); return; } handleNav('/messages'); };
  const onPlus = () => { if (isGuest) { triggerGate('plus'); return; } handleNav('/plus'); };
  // Settings is the gear tab on the dashboard (artists) or profile page.
  const onSettings = () => {
    if (isGuest) { triggerGate('profile'); return; }
    handleNav(user?.role === 'artist' ? '/artistDashboard#settings' : '/profile#settings');
  };

  const onEarnings = () => { if (isGuest) { triggerGate('profile'); return; } handleNav('/earnings'); };
  const onLogout = () => { setIsOpen(false); setAcctOpen(false); logout(); };

  // bar: also in the phone bottom bar, so the phone menu leaves it out.
  const allLinks = [
    { key: 'home',         label: 'Home',         icon: 'home',         onClick: () => handleNav('/'),             match: (p) => p === '/', bar: true },
    { key: 'feed',         label: 'Feed',         icon: 'feed',         onClick: () => handleNav('/feed'),         match: (p) => p.startsWith('/feed'), bar: true },
    { key: 'discover',     label: 'Discover',     icon: 'discover',     onClick: () => handleNav('/discover'),     match: (p) => p.startsWith('/discover'), bar: true },
    { key: 'charts',       label: 'Charts',       icon: 'charts',       onClick: () => handleNav('/charts'),       match: (p) => p.startsWith('/charts') },
    { key: 'vote',         label: 'Vote',         icon: 'vote',         onClick: () => handleNav('/voteawards'),   match: (p) => p.startsWith('/voteawards'), bar: true },
    { key: 'messages',     label: 'Messages',     icon: 'messages',     onClick: onMessages, badge: inboxCount,  match: (p) => p.startsWith('/messages') },
    { key: 'find',         label: 'Find on the map', icon: 'find',      onClick: () => handleNav('/findpage'),     match: (p) => p.startsWith('/findpage') },
    { key: 'earnings',     label: 'Earnings',     icon: 'earnings',     onClick: onEarnings,                       match: (p) => p.startsWith('/earnings') },
    { key: 'plus',         label: 'Unis Plus',    icon: 'plus',         onClick: onPlus,                          match: (p) => p.startsWith('/plus') },
    // Someone on an artist's team (and not an artist themself): their way into the dashboard.
    ...(signedIn && user?.role !== 'artist' && managing.length > 0
      ? [{ key: 'team', label: 'Artist pages', icon: 'team', onClick: () => handleNav('/artistDashboard'), match: (p) => p.startsWith('/artistDashboard') }]
      : []),
    ...(user && user.adminRole
      ? [{ key: 'admin', label: 'Admin', icon: 'admin', onClick: () => handleNav('/admin'), match: (p) => p.startsWith('/admin') }]
      : []),
  ];
  const links = allLinks.filter((it) => (desktop ? true : !it.bar));

  // Own playlists first, then followed ones, never the same one twice.
  const library = useMemo(() => {
    const seen = new Set();
    const out = [];
    const add = (pl, mine) => {
      const id = pl?.playlistId || pl?.id;
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({ ...pl, id, mine });
    };
    (playlists || []).forEach((pl) => add(pl, true));
    (followedPlaylists || []).forEach((pl) => add(pl, false));
    return out;
  }, [playlists, followedPlaylists]);

  // ★ Liked Songs and Recently played, pinned above the playlists.
  const pins = [
    { key: 'liked', name: 'Liked Songs', meta: 'Playlist · pinned', to: '/liked', icon: <HeartIcon size={18} fill="currentColor" aria-hidden="true" />, cls: 'sb-cover--liked' },
    { key: 'recent', name: 'Recently played', meta: 'Library', to: '/recent', icon: <HistoryIcon size={18} aria-hidden="true" />, cls: 'sb-cover--recent' },
    { key: 'stats', name: 'Your stats', meta: 'Library', to: '/stats', icon: <StatsIcon size={18} aria-hidden="true" />, cls: 'sb-cover--recent' }, // ★ Your stats
  ];
  const renderPins = () => pins.map((p) => (
    <li key={p.key}>
      <button
        type="button"
        className={`sb-pl ${path === p.to ? 'active' : ''}`}
        onClick={() => handleNav(p.to)}
        aria-current={path === p.to ? 'page' : undefined}
      >
        <span className={`sb-cover ${p.cls}`} aria-hidden="true">{p.icon}</span>
        <span className="sb-pl__text">
          <span className="sb-pl__name">{p.name}</span>
          <span className="sb-pl__meta">{p.meta}</span>
        </span>
      </button>
    </li>
  ));

  const playingFrom = isPlaying && currentMedia?.origin?.type === 'playlist'
    ? currentMedia.origin.playlistId
    : null;

  // Your turf has two ways in (Dec 2026): the neighborhood's name opens its
  // page, and tonight's #1 opens that song. (The whole card used to open
  // the neighborhood page, whose banner shows the #1 artist, so it read as
  // "a random artist's page".)
  const turf = jName
    ? {
      eyebrow: 'Your turf',
      name: jName,
      // The jurisdiction page looks places up by name (/jurisdiction/:name),
      // so the link carries the name. It used to carry the id, which the
      // page couldn't find ("Couldn't load …").
      open: () => handleNav(`/jurisdiction/${encodeURIComponent(jName)}`),
      leader,
      line: <span className="sb-turf__song">Open your neighborhood</span>,
    }
    : {
      eyebrow: 'Now live',
      name: GUEST_TURF.name,
      open: () => handleNav(GUEST_TURF.path),
      leader: null,
      line: <span className="sb-turf__song">{GUEST_TURF.line}</span>,
    };
  const openLeader = () => {
    if (turf.leader?.songId) handleNav(`/song/${encodeURIComponent(turf.leader.songId)}`);
    else turf.open();
  };

  const safeTheme = signedIn && THEMES.includes(theme) ? theme : 'blue';
  // ★ Dec 2026: the remastered logo (utils/wordmarkArt), same box as the old
  // splash file; no edge line at this size.
  const wordmark = wordmarkUrl(safeTheme, { frame: 'splash', edge: false });
  const avatarUrl = buildUrl(user?.photoUrl);
  const initial = (user?.username || 'U').charAt(0).toUpperCase();
  const currentPlaylistId = path.startsWith('/playlist/') ? path.split('/')[2] : null;

  const accountSub = lifetime != null
    ? <>{formatMoney(lifetime)} earned</>
    : `@${user?.username || 'you'}`;
  const profileWord = user?.role === 'artist' ? 'Dashboard' : 'Profile';

  const renderLink = (it) => {
    const active = it.match(path);
    return (
      <li key={it.key}>
        <button
          type="button"
          className={`sb-link ${active ? 'active' : ''}`}
          data-key={it.key}
          onClick={it.onClick}
          aria-current={active ? 'page' : undefined}
        >
          <span className="sb-link__icon">{ICONS[it.icon]}</span>
          <span className="sb-link__label">{it.label}</span>
          {it.badge > 0 && (
            <span className="sb-badge" aria-label={`${it.badge} unread`}>{it.badge > 99 ? '99+' : it.badge}</span>
          )}
        </button>
      </li>
    );
  };

  // ── Phone and tablet: the drawer ──────────────────────────────
  if (!desktop) {
    return (
      <>
        <nav
          className={`sidebar sidebar--drawer ${isOpen ? 'open' : ''} ${isGuest ? 'sidebar--guest' : ''}`}
          ref={sidebarRef}
          aria-label="Menu"
        >
          {/* The same pill as the header's, in the same spot: the X closes the
              menu, the logo goes home */}
          <div className="sb-drawer-top">
            <div className="sb-drawer-pill">
              <button type="button" className="sb-drawer-pill__close" onClick={closeDrawer} aria-label="Close menu">
                {ICONS.close}
              </button>
              <button type="button" className="sb-drawer-pill__home" onClick={goHome} aria-label="Go to Unis home">
                <img className="sb-drawer-pill__logo" src={wordmark} alt="" draggable="false" />
              </button>
            </div>
          </div>

          {signedIn ? (
            <button type="button" className="sb-me" onClick={handleProfile}>
              <span className="sb-avatar sb-avatar--lg">{avatarUrl ? <img src={avatarUrl} alt="" /> : initial}</span>
              <span className="sb-me__id">
                <span className="sb-me__name">{user?.username || 'You'}</span>
                <span className="sb-me__sub">
                  {user?.role === 'artist' ? 'Your dashboard' : 'View profile'} · {accountSub}
                </span>
              </span>
              <span className="sb-me__chev" aria-hidden="true">{ICONS.chevron}</span>
            </button>
          ) : (
            <div className="sb-card">
              <p className="sb-card__title">Make it yours</p>
              <p className="sb-card__body">
                Sign in to save songs, build playlists and earn from every listener you bring.
              </p>
              <button type="button" className="sb-card__btn sb-card__btn--light" onClick={() => handleNav('/login')}>
                Sign in
              </button>
            </div>
          )}

          <div className="sb-mid">
            <ul className="sb-links">
              <li>
                <button
                  type="button"
                  className={`sb-link ${path.startsWith('/jurisdiction/') ? 'active' : ''}`}
                  data-key="turf"
                  onClick={turf.open}
                  aria-current={path.startsWith('/jurisdiction/') ? 'page' : undefined}
                >
                  <span className="sb-link__icon">{ICONS.place}</span>
                  <span className="sb-link__label">{turf.name}</span>
                </button>
              </li>
              {links.map(renderLink)}
            </ul>
          </div>

          <div className="sb-foot sb-foot--drawer">
            {signedIn && (
              <button type="button" className="sb-link" onClick={onSettings}>
                <span className="sb-link__icon">{ICONS.settings}</span>
                <span className="sb-link__label">Settings</span>
              </button>
            )}
            <button type="button" className="sb-link" onClick={() => handleNav('/help')}>
              <span className="sb-link__icon">{ICONS.help}</span>
              <span className="sb-link__label">Help</span>
            </button>
            {signedIn ? (
              <button type="button" className="sb-link sb-link--out" onClick={onLogout}>
                <span className="sb-link__icon">{ICONS.logout}</span>
                <span className="sb-link__label">Log out</span>
              </button>
            ) : (
              <button type="button" className="sb-link" onClick={() => handleNav('/login?signup=1')}>
                <span className="sb-link__icon">{ICONS.add}</span>
                <span className="sb-link__label">Create account</span>
              </button>
            )}
            <LegalLinks go={handleNav} />
          </div>
        </nav>

        {isOpen && (
          <div className="sidebar-overlay" onClick={closeDrawer} aria-hidden="true" />
        )}
        <AuthGateSheet {...gateProps} />
      </>
    );
  }

  // ── Computers: the panel ──────────────────────────────────────
  return (
    <>
      <nav
        className={`sidebar ${isGuest ? 'sidebar--guest' : ''}`}
        ref={sidebarRef}
        aria-label="Sidebar"
      >
        {/* ── Your turf ── */}
        <div className="sb-turf">
          <div className="sb-turf__top">
            <Equalizer />
            <span className="sb-turf__eyebrow">{turf.eyebrow}</span>
            {turf.leader && (
              <button
                type="button"
                className="sb-turf__go"
                onClick={turf.open}
                aria-label={`Open ${turf.name}`}
              >
                Open {ICONS.chevron}
              </button>
            )}
          </div>
          <button type="button" className="sb-turf__open" onClick={turf.open}>
            <span className="sb-turf__name">{turf.name}</span>
            {!turf.leader && <span className="sb-turf__line">{turf.line}</span>}
          </button>
          {turf.leader && (
            <button
              type="button"
              className="sb-turf__line sb-turf__leader"
              onClick={openLeader}
              aria-label={`${turf.leader.live ? '#1 tonight' : 'Yesterday’s #1'}: ${turf.leader.name}${turf.leader.artistName ? ` by ${turf.leader.artistName}` : ''}. Open the song`}
            >
              <span className="sb-turf__rank">{turf.leader.live ? '#1 tonight' : 'Yesterday’s #1'}</span>
              <span aria-hidden="true">·</span>
              <span className="sb-turf__song">
                {turf.leader.name}{turf.leader.artistName ? ` — ${turf.leader.artistName}` : ''}
              </span>
              <span className="sb-turf__chev" aria-hidden="true">{ICONS.chevron}</span>
            </button>
          )}
        </div>

        {/* ── Links, then your playlists ──
            This middle part gives way when the panel is short: the
            playlists shrink (their list scrolls) first, and only on a very
            short window do the links scroll too. Your turf and the account
            row never move. */}
        <div className="sb-mid">
          <ul className="sb-links">
            {links.map(renderLink)}
          </ul>

          <div className="sb-divider" />

          <div className="sb-zone">
            {!signedIn ? (
              <div className="sb-card">
                <p className="sb-card__title">Make it yours</p>
                <p className="sb-card__body">
                  Sign in to save songs, build playlists and earn from every listener you bring.
                </p>
                <button type="button" className="sb-card__btn sb-card__btn--light" onClick={() => handleNav('/login')}>
                  Sign in
                </button>
              </div>
            ) : library.length === 0 ? (
              <>
                <div className="sb-lib-head">
                  <button type="button" className="sb-lib-head__title sb-lib-head__link" onClick={handleLibrary}>Your playlists</button>
                </div>
                <ul className="sb-lib" aria-label="Pinned">{renderPins()}</ul>
                {/* One playlist-sized row, not a card, so it never crowds out
                    the account row. */}
                <button type="button" className="sb-pl sb-pl--new" onClick={handleNewPlaylist} aria-label="New playlist">
                  <span className="sb-cover sb-cover--new" aria-hidden="true">{ICONS.add}</span>
                  <span className="sb-pl__text">
                    <span className="sb-pl__name">Create your first playlist</span>
                    <span className="sb-pl__meta">Collect the songs you love</span>
                  </span>
                </button>
              </>
            ) : (
              <>
                <div className="sb-lib-head">
                  <button type="button" className="sb-lib-head__title sb-lib-head__link" onClick={handleLibrary}>Your playlists</button>
                  <button type="button" className="sb-icon-btn" onClick={handleNewPlaylist} aria-label="New playlist" title="New playlist">
                    {ICONS.add}
                  </button>
                </div>
                <ul className="sb-lib" aria-label="Your playlists">
                  {renderPins()}
                  {library.map((pl) => {
                    const playing = playingFrom && String(playingFrom) === String(pl.id);
                    const here = currentPlaylistId && String(currentPlaylistId) === String(pl.id);
                    const meta = pl.mine || !pl.creatorName
                      ? `Playlist · ${songsWord(pl.songCount || 0)}`
                      : `Playlist · ${pl.creatorName}`;
                    return (
                      <li key={pl.id}>
                        <button
                          type="button"
                          className={`sb-pl ${playing ? 'is-playing' : ''} ${here ? 'active' : ''}`}
                          onClick={() => handleNav(`/playlist/${pl.id}`)}
                          aria-current={here ? 'page' : undefined}
                        >
                          <PlaylistCover playlist={pl} />
                          <span className="sb-pl__text">
                            <span className="sb-pl__name">{pl.name}</span>
                            <span className="sb-pl__meta">{meta}</span>
                          </span>
                          {playing && <Equalizer label="Playing" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </div>

        {/* ── Account ── */}
        <div className="sb-foot">
          {signedIn ? (
            <div className="sb-account" ref={acctRef}>
              {acctOpen && (
                <div className="sb-acct-menu" role="menu" aria-label="Account">
                  <button type="button" role="menuitem" className="sb-acct-menu__item" onClick={handleProfile}>{profileWord}</button>
                  <button type="button" role="menuitem" className="sb-acct-menu__item" onClick={onSettings}>Settings</button>
                  <button type="button" role="menuitem" className="sb-acct-menu__item" onClick={() => handleNav('/help')}>Help</button>
                  <button type="button" role="menuitem" className="sb-acct-menu__item sb-acct-menu__item--out" onClick={onLogout}>Log out</button>
                </div>
              )}
              <button
                ref={acctBtnRef}
                type="button"
                className={`sb-account__me ${acctOpen ? 'is-open' : ''}`}
                onClick={() => setAcctOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={acctOpen}
                aria-label={`Account menu for ${user?.username || 'you'}`}
              >
                <span className="sb-avatar">{avatarUrl ? <img src={avatarUrl} alt="" /> : initial}</span>
                <span className="sb-account__id">
                  <span className="sb-account__name">{user?.username || 'You'}</span>
                  <span className="sb-account__sub">
                    {lifetime != null
                      ? <><span className="sb-account__money">{formatMoney(lifetime)}</span> earned</>
                      : `@${user?.username || 'you'}`}
                  </span>
                </span>
                <span className="sb-account__more" aria-hidden="true">{ICONS.more}</span>
              </button>
            </div>
          ) : (
            <div className="sb-account">
              <button type="button" className="sb-account__join" onClick={() => handleNav('/login?signup=1')}>Create account</button>
              <button type="button" className="sb-icon-btn" onClick={() => handleNav('/help')} aria-label="Help" title="Help">{ICONS.help}</button>
            </div>
          )}
          <LegalLinks go={handleNav} />
        </div>
      </nav>
      <AuthGateSheet {...gateProps} />
    </>
  );
};

export default Sidebar;

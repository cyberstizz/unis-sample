// src/components/BottomBar.jsx
//
// The bottom bar on phones and tablets (≤1024px), Nov 2026 (Scout → Sketch →
// Ship; canvas "Unis Home & bottom bar"). Desktop keeps the sidebar.
//
// Rules it follows:
//   • Five tabs, always labelled, in an order that never changes:
//     Home · Feed · Vote · Search · Library. Home bottom-left, Library
//     bottom-right (Spotify's users revolted when Library lost its corner).
//   • Vote is the one coloured tab: a pill in the listener's theme.
//   • It never shrinks, hides or moves while scrolling. It steps aside only
//     while the keyboard is up, while Now Playing is open, and (★ Dec 2026)
//     while a message thread is open, so it can't cover the message box
//     (MessagePage sets body.udm-immersive; the thread is full screen, like
//     a chat in WhatsApp or iMessage).
//   • Tapping the tab you're on scrolls back to the top.
//   • ★ Dec 2026: Search opens a small card with two choices instead of
//     going straight to Discover: Search (the centred search overlay, with
//     lyric matches) and Community (Discover). The tab still lights up on
//     Discover.
//
// It tells the rest of the app it's there:
//   • --unis-bar-lift on <html> (56px while shown, else 0) lifts the mini
//     player, its tray and everything stacked on it (--unp-stack).
//   • body.has-bottom-bar pads the page so nothing hides under it.
//   • body.unis-typing (phones/tablets, keyboard up) tucks the player away.
// =============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthGateSheet, { useAuthGate } from '../AuthGateSheet';
import SearchOverlay from './SearchOverlay';
import './bottomBar.scss';

const QUERY = '(max-width: 1024px)';
const LIFT = '56px';

const ICONS = {
  home: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="fs" d="M4 10.5 12 4l8 6.5V19a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 19z" />
      <path d="M9.5 20.4v-5h5v5" />
    </svg>
  ),
  feed: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect className="fs" x="4" y="4" width="16" height="9" rx="2.4" />
      <path d="M4.5 16.6h15M4.5 20h9.5" />
    </svg>
  ),
  vote: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4.5" width="16" height="15" rx="3.4" />
      <path d="M8.4 12l2.4 2.4L15.6 9.4" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle className="fs" cx="10.8" cy="10.8" r="6.6" />
      <path d="M15.8 15.8L20.4 20.4" />
    </svg>
  ),
  library: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect className="fs" x="4" y="4" width="4" height="16" rx="1.2" />
      <rect className="fs" x="10" y="4" width="4" height="16" rx="1.2" />
      <path d="M16.4 5.2l3.5 14.4" />
    </svg>
  ),
  // The Search card's second choice (Discover)
  community: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle className="fs" cx="9.5" cy="8.5" r="3.4" />
      <path d="M3.6 19c.7-3 3-4.8 5.9-4.8s5.2 1.8 5.9 4.8M15.6 5.4a3.3 3.3 0 0 1 0 6.3M17.4 14.6c1.6.6 2.6 2.2 3 4.4" />
    </svg>
  ),
};

const TABS = [
  { key: 'home', label: 'Home', to: '/', match: (p) => p === '/' },
  { key: 'feed', label: 'Feed', to: '/feed', match: (p) => p.startsWith('/feed') },
  { key: 'vote', label: 'Vote', to: '/voteawards', match: (p) => p.startsWith('/voteawards') },
  { key: 'search', label: 'Search', to: '/discover', match: (p) => p.startsWith('/discover') || p.startsWith('/browse') || p.startsWith('/search') },
  { key: 'library', label: 'Library', to: '/playlists', match: (p) => p.startsWith('/playlists') },
];

// Text fields that bring up the on-screen keyboard.
const isTextField = (el) => {
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName !== 'INPUT') return false;
  const type = (el.getAttribute('type') || 'text').toLowerCase();
  return !['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'color', 'image', 'hidden'].includes(type);
};

const mql = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : null);

export default function BottomBar() {
  const { isGuest } = useAuth();
  const { triggerGate, gateProps } = useAuthGate();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  const [small, setSmall] = useState(() => !!mql()?.matches);
  const [typing, setTyping] = useState(false);
  const [npOpen, setNpOpen] = useState(() => typeof document !== 'undefined' && document.body.classList.contains('unp-np-open'));
  const [threadOpen, setThreadOpen] = useState(() => typeof document !== 'undefined' && document.body.classList.contains('udm-immersive'));
  const [cardOpen, setCardOpen] = useState(false);       // Search / Community
  const [searchOpen, setSearchOpen] = useState(false);   // the centred search

  // Phones and tablets only.
  useEffect(() => {
    const m = mql();
    if (!m) return undefined;
    const onChange = () => setSmall(m.matches);
    onChange();
    m.addEventListener?.('change', onChange);
    return () => m.removeEventListener?.('change', onChange);
  }, []);

  // Keyboard up = a text field has focus.
  useEffect(() => {
    const onIn = (e) => { if (isTextField(e.target)) setTyping(true); };
    const onOut = () => {
      // Focus may be moving to another field; check once it has landed.
      setTimeout(() => setTyping(isTextField(document.activeElement)), 0);
    };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);

  // Now Playing open (player.jsx sets body.unp-np-open), or a message thread
  // open on a phone (MessagePage sets body.udm-immersive).
  useEffect(() => {
    const body = document.body;
    const sync = () => {
      setNpOpen(body.classList.contains('unp-np-open'));
      setThreadOpen(body.classList.contains('udm-immersive'));
    };
    const obs = new MutationObserver(sync);
    obs.observe(body, { attributes: true, attributeFilter: ['class'] });
    sync();
    return () => obs.disconnect();
  }, []);

  const shown = small && !typing && !npOpen && !threadOpen;

  // Tell the player and the page the bar is there.
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    root.style.setProperty('--unis-bar-lift', shown ? LIFT : '0px');
    body.classList.toggle('has-bottom-bar', shown);
    body.classList.toggle('unis-typing', small && typing);
    return () => {
      root.style.removeProperty('--unis-bar-lift');
      body.classList.remove('has-bottom-bar', 'unis-typing');
    };
  }, [shown, small, typing]);

  // Any page change closes the card and the search (Enter and "See all
  // results" in the search go to Discover).
  useEffect(() => {
    setCardOpen(false);
    setSearchOpen(false);
  }, [pathname, search]);

  // The card goes when the bar steps aside; Escape closes it too.
  useEffect(() => { if (!shown) setCardOpen(false); }, [shown]);
  useEffect(() => {
    if (!cardOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setCardOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardOpen]);

  const closeSearch = useCallback(() => setSearchOpen(false), []);

  if (!small) return null;

  const openSearch = () => {
    setCardOpen(false);
    setSearchOpen(true);
  };

  const openCommunity = () => {
    setCardOpen(false);
    if (pathname.startsWith('/discover')) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.querySelector('.layout-content')?.scrollTo?.({ top: 0, behavior: 'smooth' });
      return;
    }
    navigate('/discover');
  };

  const go = (tab) => {
    if (tab.key === 'search') { setCardOpen((o) => !o); return; }
    if (tab.key === 'vote' && isGuest) { triggerGate('vote'); return; }
    if (tab.match(pathname)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.querySelector('.layout-content')?.scrollTo?.({ top: 0, behavior: 'smooth' });
      return;
    }
    navigate(tab.to);
  };

  return (
    <>
      <nav className={`unis-bar ${shown ? '' : 'is-away'}`} aria-label="Main" aria-hidden={!shown} inert={!shown}>
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          if (tab.key === 'vote') {
            return (
              <button key={tab.key} type="button" className={`unis-bar__tab unis-bar__tab--vote ${active ? 'is-on' : ''}`} onClick={() => go(tab)} aria-current={active ? 'page' : undefined}>
                <span className="unis-bar__pill">{ICONS.vote}</span>
                <span className="unis-bar__label">{tab.label}</span>
              </button>
            );
          }
          if (tab.key === 'search') {
            return (
              <button
                key={tab.key}
                type="button"
                className={`unis-bar__tab ${active || cardOpen ? 'is-on' : ''}`}
                onClick={() => go(tab)}
                aria-current={active ? 'page' : undefined}
                aria-expanded={cardOpen}
                aria-controls="unis-bar-pop"
              >
                {ICONS.search}
                <span className="unis-bar__label">{tab.label}</span>
              </button>
            );
          }
          return (
            <button key={tab.key} type="button" className={`unis-bar__tab ${active ? 'is-on' : ''}`} onClick={() => go(tab)} aria-current={active ? 'page' : undefined}>
              {ICONS[tab.key]}
              <span className="unis-bar__label">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Search tab: Search or Community */}
      {cardOpen && (
        <>
          <div className="unis-bar-pop__scrim" onClick={() => setCardOpen(false)} aria-hidden="true" />
          <div className="unis-bar-pop" id="unis-bar-pop" role="group" aria-label="Search or Community">
            <button type="button" className="unis-bar-pop__item" onClick={openSearch}>
              <span className="unis-bar-pop__icon">{ICONS.search}</span>
              <span className="unis-bar-pop__text">
                <span className="unis-bar-pop__title">Search</span>
                <span className="unis-bar-pop__sub">Songs, artists, places, lyrics</span>
              </span>
            </button>
            <button type="button" className="unis-bar-pop__item" onClick={openCommunity}>
              <span className="unis-bar-pop__icon">{ICONS.community}</span>
              <span className="unis-bar-pop__text">
                <span className="unis-bar-pop__title">Community</span>
                <span className="unis-bar-pop__sub">People and playlists near you</span>
              </span>
            </button>
          </div>
        </>
      )}

      <SearchOverlay open={searchOpen} onClose={closeSearch} />
      <AuthGateSheet {...gateProps} />
    </>
  );
}

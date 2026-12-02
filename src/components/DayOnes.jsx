// src/components/DayOnes.jsx
//
// Day ones: the First fans and Top fans card on every song page.
//
//   First fans  the first ten people whose listen counted (30 s) after release
//   Top fans    the ten who played it most (up to 10 plays a day count)
//
// The server (DayOnesService) decides who can appear: adults with a public
// profile and "Show me on fan lists" on, never the artist or their team.
// Play counts never reach the page, only ranks. "me" says where the signed-in
// viewer stands; ranks past 10 are shown to them alone.
//
// Desktop: ten rows in two columns. Phones: five rows and "Show all 10".
// If the lists fail to load the card hides itself; the page carries on.

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiCall } from './axiosInstance';
import { buildUrl } from '../utils/buildUrl';
import { shareUrl } from '../utils/shareLink';
import { useFeedback, errorMessage } from '../context/FeedbackContext';
import './dayOnes.scss';

const AVATAR_COLORS = ['#7a3df0', '#e2524b', '#1f8a70', '#c98a14', '#2f6fd6', '#b23a8c', '#4a7a1f', '#d0632a', '#3a8fb0', '#8a5cd0'];

const avatarColor = (id = '') => {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) % 997;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

const initials = (name = '') => name.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?';

const DotsIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
  </svg>
);
const InfoIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" />
  </svg>
);
const CupIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" />
  </svg>
);
const ShareIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" />
  </svg>
);

function Avatar({ fan }) {
  const [broken, setBroken] = useState(false);
  const src = fan.photoUrl && !broken ? buildUrl(fan.photoUrl) : null;
  return (
    <span className="do-row__avatar" style={src ? undefined : { background: avatarColor(String(fan.userId)) }} aria-hidden="true">
      {src ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} /> : initials(fan.username)}
    </span>
  );
}

export default function DayOnes({ songId, songTitle, artistName, userId, onPlay }) {
  const navigate = useNavigate();
  const feedback = useFeedback();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState('first');
  const [allOpen, setAllOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [menuFor, setMenuFor] = useState(null); // userId whose ⋯ menu is open
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiCall({ method: 'get', url: `/v1/media/song/${songId}/fans` });
      setData(res.data);
      setFailed(false);
    } catch (err) {
      console.warn('[DayOnes] action=load status=fail song=', songId, err?.message);
      setFailed(true);
    }
  }, [songId]);

  useEffect(() => {
    setData(null);
    setTab('first');
    setAllOpen(false);
    load();
  }, [load, userId]);

  // Close the open menu or the "how it works" note on Escape or a tap elsewhere.
  useEffect(() => {
    if (!menuFor && !infoOpen) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if (e.type === 'mousedown' && e.target.closest?.('.do-pop, .do-pop-toggle')) return;
      setMenuFor(null);
      setInfoOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menuFor, infoOpen]);

  if (failed) return null;

  const first = tab === 'first';
  const rows = data ? (first ? data.first : data.top) || [] : [];
  const me = data?.me || null;
  const myRank = me?.status === 'listed' ? (first ? me.firstRank : me.topRank) : null;
  const win = data?.firstWin;
  const calledItTitle = win
    ? `Heard it before it won${win.place ? ` ${win.place}’s` : ''}${win.interval ? ` ${String(win.interval).toLowerCase()}` : ''} race`
    : '';

  const share = async () => {
    setMenuFor(null);
    if (!myRank) return;
    const by = artistName ? ` by ${artistName}` : '';
    const text = first
      ? `I was Fan #${myRank} of “${songTitle}”${by} on Unis`
      : `I’m #${myRank} on Top fans of “${songTitle}”${by} on Unis`;
    const url = await shareUrl('song', songId);
    if (navigator.share) {
      try {
        await navigator.share({ title: songTitle, text, url });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}: ${url}`);
      feedback.success('Link copied');
    } catch {
      feedback.info(`Copy this link: ${url}`);
    }
  };

  const setHidden = async (hidden) => {
    setMenuFor(null);
    setBusy(true);
    try {
      await apiCall({ method: hidden ? 'post' : 'delete', url: `/v1/media/song/${songId}/fans/me/hidden` });
      await load();
      if (hidden) {
        feedback.info('You’re off this song’s fan lists', { action: { label: 'Undo', onClick: () => setHidden(false) } });
      } else {
        feedback.success('You’re back on this song’s fan lists');
      }
    } catch (err) {
      feedback.error(errorMessage(err, 'That didn’t save. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const removeFan = async (fan) => {
    setMenuFor(null);
    setBusy(true);
    try {
      await apiCall({ method: 'post', url: `/v1/media/song/${songId}/fans/${fan.userId}/remove` });
      await load();
      feedback.success(`${fan.username} is off this song’s fan lists`);
    } catch (err) {
      feedback.error(errorMessage(err, 'That didn’t save. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  // ── The line under the list: where the viewer stands, only for them ──
  let foot = null;
  if (data) {
    const status = me?.status;
    if (!userId) {
      foot = { text: 'See where you stand.', action: { label: 'Sign in', primary: true, onClick: () => navigate('/login') } };
    } else if (status === 'listed' && myRank) {
      if (myRank <= 10) {
        foot = {
          text: first ? `You’re Fan #${myRank}.` : `You’re #${myRank} on Top fans.`,
          action: { label: 'Share my spot', primary: true, icon: true, onClick: share },
        };
      } else {
        foot = { text: first ? `You’re #${myRank} in First fans. Only you can see this.` : `You’re #${myRank} in Top fans. Only you can see this.` };
      }
    } else if (status === 'artist') {
      foot = { text: 'You made this, so you’re not on your own lists. Neither is your team.' };
    } else if (status === 'private') {
      foot = { text: 'Your profile is private, so you’re not shown on fan lists.', link: { label: 'Settings', to: '/profile' } };
    } else if (status === 'minor') {
      foot = { text: 'Fan lists show listeners 18 and over. Your listening still counts for the song.' };
    } else if (status === 'off') {
      foot = { text: 'You’re hidden from every fan list. Only you see this.', link: { label: 'Settings', to: '/profile' } };
    } else if (status === 'hidden') {
      foot = { text: 'You took yourself off this song’s lists. Only you see this.', action: { label: 'Show me again', onClick: () => setHidden(false) } };
    } else if (status === 'unlisted') {
      foot = { text: 'You’re not shown on this song’s lists.' };
    } else if (rows.length > 0) {
      foot = {
        text: first && data.spotsLeft > 0
          ? `${data.spotsLeft} ${data.spotsLeft === 1 ? 'spot' : 'spots'} left. Listen for 30 seconds to take one.`
          : 'Listen for 30 seconds to get on the list.',
      };
    }
  }

  return (
    <section className="sp-card sp-fans do" aria-labelledby="do-title">
      <div className="do__head">
        <h2 id="do-title" className="do__title">Day ones</h2>
        <button
          type="button"
          className="do__icon do-pop-toggle"
          aria-label="How Day ones work"
          aria-expanded={infoOpen}
          onClick={() => { setInfoOpen((v) => !v); setMenuFor(null); }}
        >
          <InfoIcon />
        </button>
        <div className="do__tabs" role="tablist" aria-label="Fan lists">
          <button type="button" role="tab" aria-selected={first} className={`do__tab ${first ? 'is-on' : ''}`} onClick={() => { setTab('first'); setMenuFor(null); }}>
            First fans
          </button>
          <button type="button" role="tab" aria-selected={!first} className={`do__tab ${!first ? 'is-on' : ''}`} onClick={() => { setTab('top'); setMenuFor(null); }}>
            Top fans
          </button>
        </div>
      </div>

      {infoOpen && (
        <div className="do__info do-pop" role="note">
          <p><b>First fans</b> are the first ten people whose listen counted (30 seconds) after release.</p>
          <p><b>Top fans</b> played it most. Up to 10 plays a day count, so nobody can loop their way to #1.</p>
          <p>Play counts stay private. Only adults with a public profile appear, and you can take yourself off any time.</p>
        </div>
      )}

      <p className="do__sub">
        {first
          ? 'The first ten people to give it a real listen after release.'
          : 'The ten who’ve played it most. Plays stay private; only the rank shows.'}
      </p>

      {!data ? (
        <div className="do__ghosts" aria-busy="true" aria-label="Loading fan lists">
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className="do__ghost" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="do__empty">
          <p className="do__empty-title">No day ones yet.</p>
          <p className="do__empty-text">Listen for 30 seconds and you’re Fan #1. The first ten names show on this song.</p>
          {onPlay && <button type="button" className="do__btn do__btn--primary" onClick={onPlay}>Play it first</button>}
        </div>
      ) : (
        <>
          <ol className={`do__list ${allOpen ? 'is-all' : ''}`}>
            {rows.map((fan) => {
              const isMe = userId && String(fan.userId) === String(userId);
              const canRemove = data.canManage && !isMe;
              const showMenuBtn = isMe || canRemove;
              const menuOpen = menuFor === fan.userId;
              const meta = first
                ? [fan.day ? `Day ${fan.day}` : null, fan.area].filter(Boolean).join(' · ')
                : [fan.area, fan.day ? `fan since Day ${fan.day}` : null].filter(Boolean).join(' · ');
              return (
                <li key={fan.userId} className={`do-row ${isMe ? 'is-me' : ''} ${fan.rank > 5 ? 'is-extra' : ''}`}>
                  <span className={`do-row__rank ${fan.rank === 1 ? 'is-first' : ''}`}>{fan.rank}</span>
                  <Avatar fan={fan} />
                  <button type="button" className="do-row__who" onClick={() => navigate(`/user/${fan.userId}`)}>
                    <span className="do-row__name">{isMe ? 'You' : fan.username}</span>
                    {meta && <span className="do-row__meta">{meta}</span>}
                  </button>
                  {first && fan.calledIt && (
                    <span className="do-row__called" title={calledItTitle}>
                      <CupIcon />Called it
                      <span className="do-sr"> ({calledItTitle})</span>
                    </span>
                  )}
                  {showMenuBtn && (
                    <button
                      type="button"
                      className="do__icon do-pop-toggle"
                      aria-label={isMe ? 'More for my spot' : `Options for ${fan.username}`}
                      aria-expanded={menuOpen}
                      disabled={busy}
                      onClick={() => { setMenuFor(menuOpen ? null : fan.userId); setInfoOpen(false); }}
                    >
                      <DotsIcon />
                    </button>
                  )}
                  {menuOpen && (
                    <div className="do__menu do-pop" role="menu">
                      {isMe ? (
                        <>
                          <button type="button" role="menuitem" onClick={share}>Share my spot</button>
                          <button type="button" role="menuitem" onClick={() => setHidden(true)}>Remove me from this song’s lists</button>
                        </>
                      ) : (
                        <button type="button" role="menuitem" onClick={() => removeFan(fan)}>Remove from this song’s lists</button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {rows.length > 5 && (
            <button type="button" className="do__more" aria-expanded={allOpen} onClick={() => setAllOpen((v) => !v)}>
              {allOpen ? 'Show top 5' : `Show all ${rows.length}`}
            </button>
          )}
        </>
      )}

      {foot && (
        <div className="do__foot">
          <span className="do__foot-text">{foot.text}</span>
          {foot.link && (
            <button type="button" className="do__link" onClick={() => navigate(foot.link.to)}>{foot.link.label}</button>
          )}
          {foot.action && (
            <button
              type="button"
              className={`do__btn ${foot.action.primary ? 'do__btn--primary' : ''}`}
              onClick={foot.action.onClick}
              disabled={busy}
            >
              {foot.action.icon && <ShareIcon />}
              {foot.action.label}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

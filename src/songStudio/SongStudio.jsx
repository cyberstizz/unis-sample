// src/songStudio/SongStudio.jsx
// =============================================================================
// Song studio — everything about one song in one panel (Dec 2026 craft pass,
// canvas "Unis artist dashboard craft pass", Drop 1).
//
// Opens over the Music tab: slides in from the right on computers and fills
// the screen on phones. Four tabs: Overview (stats), Details (edit), Lyrics
// (timed lyrics) and Sales. Team members who can only view get Overview and
// Sales.
//
// Colour: the header takes the song's cover colours (useArtworkPalette); every
// control, tab, bar and chart below it follows the user's theme
// (--unis-primary, --unis-tint), and on the yellow theme text on theme fills
// is dark (--unis-on-primary).
//
// It renders in a portal straight under #root (like the lyrics tool), so it
// sits above the header, the sidebar, the player and the phone bottom bar.
// The dashboard keeps the open song and tab in the address
// (#music/<songId>/<tab>), so Back closes it and a song can be linked to.
//
// Tabs keep their work: a tab stays mounted once opened, so switching from
// Details to Lyrics and back doesn't lose unsaved edits. Closing with unsaved
// edits asks first.
// =============================================================================
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { CloseIcon, PlayGlyph, PauseGlyph } from '../icons/UnisIcons';
import { PlayerContext } from '../context/playercontext';
import { useFeedback } from '../context/FeedbackContext';
import useModalA11y from '../hooks/useModalA11y';
import useArtworkPalette from '../hooks/useArtworkPalette';
import buildUrl from '../utils/buildUrl';
import { RELEASE_TYPE_LABEL } from '../utils/releases';
import LyricsWizard from '../lyricsWizard';
import StudioOverview from './StudioOverview';
import StudioDetails from './StudioDetails';
import StudioSales from './StudioSales';
import {
  STUDIO_TABS, clockOf, fmt, likesOf, lyricsState, playsOf, songIdOf, votesOf,
} from './studioUtils';
import './songStudio.scss';

const lyricsLine = (song) => {
  const state = lyricsState(song);
  if (state === 'timed') {
    const lines = String(song.syncedLyrics).split('\n').filter((l) => /^\s*\[\d/.test(l)).length;
    return `Timed lyrics · ${fmt(lines)} ${lines === 1 ? 'line' : 'lines'} · listeners can sing along`;
  }
  if (state === 'words') return 'Words only · add timing so listeners can sing along';
  return 'No lyrics yet';
};

const SongStudio = ({
  song,
  tab = 'overview',
  onTab,
  onClose,
  artistId,
  artistName,
  release = null,
  isFeatured = false,
  canEdit = true,
  onSongChanged,
  onLyricsHelp,
}) => {
  const feedback = useFeedback();
  const navigate = useNavigate();
  const { requestPlay, currentMedia, isPlaying, togglePlayPause } = useContext(PlayerContext);
  const panelRef = useRef(null);
  const tabRefs = useRef({});

  const songId = songIdOf(song);
  const artwork = buildUrl(song?.artworkUrl) || null;
  const palette = useArtworkPalette(artwork);

  const tabs = STUDIO_TABS.filter((t) => canEdit || !t.edit);
  const active = tabs.some((t) => t.id === tab) ? tab : 'overview';
  const big = active === 'overview';

  // Tabs stay mounted once opened (unsaved work survives a tab switch).
  const [visited, setVisited] = useState(() => new Set([active]));
  useEffect(() => {
    setVisited((v) => (v.has(active) ? v : new Set(v).add(active)));
  }, [active]);

  // ── Unsaved work ──────────────────────────────────────────────────────────
  const dirty = useRef({ details: false, lyrics: false });
  const markDetails = useCallback((v) => { dirty.current.details = !!v; }, []);
  const markLyrics = useCallback((v) => { dirty.current.lyrics = !!v; }, []);

  const okToLeave = useCallback(async () => {
    if (!dirty.current.details && !dirty.current.lyrics) return true;
    return feedback.confirm({
      title: 'Leave without saving?',
      message: `Your changes to \u201C${song?.title || 'this song'}\u201D aren\u2019t saved yet.`,
      confirmLabel: 'Leave',
      cancelLabel: 'Keep editing',
      danger: true,
    });
  }, [feedback, song?.title]);

  const closeRef = useRef(null);
  closeRef.current = async () => {
    if (await okToLeave()) onClose?.();
  };
  const requestClose = useCallback(() => closeRef.current(), []);
  useModalA11y({ active: true, onClose: requestClose, modalRef: panelRef });

  // The page behind doesn't scroll while the studio is open.
  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []);

  // ── Header bits ───────────────────────────────────────────────────────────
  const releaseLine = release
    ? [RELEASE_TYPE_LABEL[release.type] || 'Release', release.title, song?.trackNumber ? `track ${song.trackNumber}` : null]
    : ['Single'];
  const duration = clockOf(song?.duration);
  const sub = active === 'lyrics'
    ? lyricsLine(song)
    : [...releaseLine, !big && isFeatured ? 'Featured song' : null, big ? duration : null].filter(Boolean).join(' · ');

  const isCurrent = currentMedia && (currentMedia.songId === songId || currentMedia.id === songId);
  const playingThis = isCurrent && isPlaying;
  const play = () => {
    if (isCurrent) { togglePlayPause?.(); return; }
    const url = buildUrl(song?.fileUrl);
    if (!url) { feedback.error('This song is missing its audio file.'); return; }
    // No /play POST here: the Player counts the play once it is really heard.
    requestPlay({
      type: 'song',
      id: songId,
      songId,
      url,
      fileUrl: url,
      title: song.title,
      artist: artistName,
      artistName,
      artistId,
      artwork,
      artworkUrl: artwork,
      source: 'dashboard',
    });
  };

  const viewSongPage = async (e) => {
    e.preventDefault();
    if (await okToLeave()) navigate(`/song/${songId}`);
  };

  const onTabKey = (e, index) => {
    let next = null;
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    if (next === null) return;
    e.preventDefault();
    onTab?.(tabs[next].id);
    tabRefs.current[tabs[next].id]?.focus();
  };

  const style = {
    '--ss-art-1': palette.rest1,
    '--ss-art-2': palette.rest2,
    '--ss-art-glow': palette.glow,
    '--ss-art-deep': palette.deep,
  };

  const panel = (
    <div className="ss-layer">
      <div className="ss-scrim" onClick={requestClose} aria-hidden="true" />
      <section
        className={`ss ss--${active}`}
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ss-title"
        style={style}
      >
        <header className={`ss__head ${big ? 'is-big' : ''}`}>
          <div className="ss__bar">
            <span className="ss__eyebrow">Song studio</span>
            <div className="ss__bar-actions">
              {active === 'lyrics' && onLyricsHelp ? (
                <button
                  type="button"
                  className="ss-pill"
                  onClick={async () => { if (await okToLeave()) onLyricsHelp(); }}
                >
                  How timed lyrics work
                </button>
              ) : (
                <a href={`/song/${songId}`} className="ss-pill" onClick={viewSongPage}>View song page</a>
              )}
              <button type="button" className="ss-round" aria-label="Close the studio" onClick={requestClose}>
                <CloseIcon size={18} tone="on" />
              </button>
            </div>
          </div>

          <div className="ss__id">
            {artwork
              ? <img className="ss__art" src={artwork} alt="" />
              : <span className="ss__art ss__art--blank" aria-hidden="true" />}
            <div className="ss__copy">
              {big && isFeatured && <span className="ss__badge">Featured song</span>}
              <h2 id="ss-title" className="ss__title">{song?.title}</h2>
              {sub && <p className="ss__sub">{sub}</p>}
              {big && (
                <p className="ss__facts">
                  {fmt(playsOf(song))} plays · {fmt(likesOf(song))} likes · {fmt(votesOf(song))} votes · all time
                </p>
              )}
            </div>
            {big && (
              <button
                type="button"
                className="ss__play"
                onClick={play}
                aria-label={playingThis ? `Pause ${song?.title}` : `Play ${song?.title}`}
              >
                {playingThis ? <PauseGlyph size={22} /> : <PlayGlyph size={24} />}
              </button>
            )}
          </div>

          <div className="ss__tabs" role="tablist" aria-label="Song studio sections">
            {tabs.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => { tabRefs.current[t.id] = el; }}
                type="button"
                role="tab"
                id={`ss-tab-${t.id}`}
                aria-selected={t.id === active}
                aria-controls={`ss-panel-${t.id}`}
                tabIndex={t.id === active ? 0 : -1}
                className={`ss__tab ${t.id === active ? 'is-active' : ''}`}
                onClick={() => onTab?.(t.id)}
                onKeyDown={(e) => onTabKey(e, i)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </header>

        <div className="ss__body">
          {visited.has('overview') && (
            <div className="ss__panel ss__panel--scroll" role="tabpanel" id="ss-panel-overview" aria-labelledby="ss-tab-overview" hidden={active !== 'overview'}>
              <StudioOverview artistId={artistId} songId={songId} />
            </div>
          )}
          {canEdit && visited.has('details') && (
            <div className="ss__panel" role="tabpanel" id="ss-panel-details" aria-labelledby="ss-tab-details" hidden={active !== 'details'}>
              <StudioDetails song={song} onSaved={onSongChanged} onDirtyChange={markDetails} />
            </div>
          )}
          {canEdit && visited.has('lyrics') && (
            <div className="ss__panel" role="tabpanel" id="ss-panel-lyrics" aria-labelledby="ss-tab-lyrics" hidden={active !== 'lyrics'}>
              <LyricsWizard
                embedded
                show
                active={active === 'lyrics'}
                song={song}
                onSuccess={onSongChanged}
                onDirtyChange={markLyrics}
              />
            </div>
          )}
          {visited.has('sales') && (
            <div className="ss__panel ss__panel--scroll" role="tabpanel" id="ss-panel-sales" aria-labelledby="ss-tab-sales" hidden={active !== 'sales'}>
              <StudioSales
                artistId={artistId}
                song={song}
                canEdit={canEdit}
                onChangePrice={() => onTab?.('details')}
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );

  return createPortal(panel, document.getElementById('root') || document.body);
};

export default SongStudio;

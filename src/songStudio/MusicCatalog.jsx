// src/songStudio/MusicCatalog.jsx
// The artist dashboard's Music tab (Dec 2026 craft pass, Drop 1).
//
//   Releases  a shelf of covers, with a New release tile at the end
//   Songs     one card, one row per song: cover and title, then plays, likes,
//             votes, lyrics, motion cover and download. On phones each row
//             folds the numbers into one line under the title.
//
// A row, its cover or its title opens the Song studio on Overview; "Add
// lyrics" opens it on Lyrics. Hovering a row shows Stats and Edit; ⋯ holds
// Open in Song studio, Set as featured song, View song page and Delete.
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MoreIcon, TrashIcon } from '../icons/UnisIcons';
import buildUrl from '../utils/buildUrl';
import { RELEASE_TYPE_LABEL } from '../utils/releases';
import {
  LYRICS_LABEL, downloadLabel, fmt, likesOf, lyricsState, playsOf, songIdOf, votesOf,
} from './studioUtils';
import './musicCatalog.scss';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso) => {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return '';
  const d = new Date(t);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
};

// One ⋯ menu at a time; closes on an outside click or Escape.
function useMenu() {
  const [open, setOpen] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(null); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

const MusicCatalog = ({
  songs = [],
  releases = [],
  defaultSongId = null,
  canEdit = true,
  deletingSongId = null,
  onOpenSong,
  onUpload,
  onNewRelease,
  onEditRelease,
  onRemoveRelease,
  onSetFeatured,
  onDeleteSong,
  onLyricsHelp,
}) => {
  const releaseById = Object.fromEntries(releases.map((r) => [r.releaseId, r]));
  const relMenu = useMenu();
  const songMenu = useMenu();

  const openRow = (e, song) => {
    if (e.target.closest('button, a, [role="menu"]')) return;
    onOpenSong?.(song, 'overview');
  };

  return (
    <div className="mc">
      {/* ── Releases ─────────────────────────────────────────────────────── */}
      <section className="mc-section" aria-labelledby="mc-rel-h">
        <div className="mc-head">
          <h2 id="mc-rel-h">Releases</h2>
          <span className="mc-count">{releases.length}</span>
        </div>
        <ul className="mc-shelf">
          {releases.map((rel) => {
            const cover = buildUrl(rel.coverUrl);
            const open = relMenu.open === rel.releaseId;
            return (
              <li key={rel.releaseId} className="mc-rel">
                <Link to={`/release/${rel.releaseId}`} className="mc-rel__link">
                  {cover
                    ? <img src={cover} alt="" className="mc-rel__cover" loading="lazy" />
                    : <span className="mc-rel__cover mc-rel__cover--blank" aria-hidden="true" />}
                  <strong className="mc-rel__title">{rel.title}</strong>
                  <span className="mc-rel__sub">
                    {[RELEASE_TYPE_LABEL[rel.type] || 'Release', `${rel.trackCount} ${rel.trackCount === 1 ? 'song' : 'songs'}`, shortDate(rel.releasedAt)].filter(Boolean).join(' · ')}
                  </span>
                </Link>
                {canEdit && (
                  <div className="mc-menu-wrap mc-rel__menu" ref={open ? relMenu.ref : undefined}>
                    <button
                      type="button"
                      className="mc-more mc-more--on-art"
                      aria-label={`Options for ${rel.title}`}
                      aria-haspopup="menu"
                      aria-expanded={open}
                      onClick={() => relMenu.setOpen(open ? null : rel.releaseId)}
                    >
                      <MoreIcon size={18} tone="on" />
                    </button>
                    {open && (
                      <div className="mc-menu" role="menu">
                        <button type="button" role="menuitem" onClick={() => { relMenu.setOpen(null); onEditRelease?.(rel); }}>Edit release</button>
                        <Link role="menuitem" to={`/release/${rel.releaseId}`} onClick={() => relMenu.setOpen(null)}>View page</Link>
                        <span className="mc-menu__line" aria-hidden="true" />
                        <button type="button" role="menuitem" className="is-danger" onClick={() => { relMenu.setOpen(null); onRemoveRelease?.(rel); }}>Take down…</button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          {canEdit && (
            <li className="mc-rel">
              <button
                type="button"
                className="mc-new"
                onClick={onNewRelease}
                disabled={songs.length === 0}
              >
                <span className="mc-new__plus" aria-hidden="true">+</span>
                <strong>New release</strong>
                <span>{songs.length === 0 ? 'Upload a song first' : 'Album, EP, mixtape'}</span>
              </button>
            </li>
          )}
        </ul>
        {releases.length === 0 && !canEdit && <p className="mc-note">No releases yet.</p>}
      </section>

      {/* ── Songs ───────────────────────────────────────────────────────── */}
      <section className="mc-card" aria-labelledby="mc-songs-h">
        <div className="mc-head mc-head--card">
          <h2 id="mc-songs-h">Songs</h2>
          <span className="mc-count">{songs.length}</span>
          <span className="mc-head__fill" />
          {onLyricsHelp && songs.length > 0 && (
            <button type="button" className="mc-help" onClick={onLyricsHelp}>How timed lyrics work</button>
          )}
          {canEdit && (
            <button type="button" className="mc-upload" onClick={onUpload}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6M5 20h14" /></svg>
              Upload
            </button>
          )}
        </div>

        {songs.length === 0 ? (
          <div className="mc-empty">
            <strong>No songs yet</strong>
            <p>Upload your first song and start building your local following.</p>
            {canEdit && <button type="button" className="mc-btn-primary" onClick={onUpload}>Upload your first song</button>}
          </div>
        ) : (
          <>
            <div className="mc-cols" aria-hidden="true">
              <span>#</span>
              <span>Title</span>
              <span className="is-num">Plays</span>
              <span className="is-num">Likes</span>
              <span className="is-num">Votes</span>
              <span className="mc-col-lyrics">Lyrics</span>
              <span>Motion</span>
              <span>Download</span>
              <span />
            </div>
            <ol className="mc-list">
              {songs.map((song, index) => {
                const id = songIdOf(song);
                const art = buildUrl(song.artworkUrl);
                const featured = defaultSongId && id === defaultSongId;
                const rel = song.releaseId ? releaseById[song.releaseId] : null;
                const lyrics = lyricsState(song);
                const open = songMenu.open === id;
                const deleting = deletingSongId === id;
                return (
                  <li
                    key={id || index}
                    className={`mc-row ${open ? 'is-menu' : ''} ${deleting ? 'is-busy' : ''}`}
                    onClick={(e) => openRow(e, song)}
                  >
                    <span className="mc-row__n" aria-hidden="true">{index + 1}</span>
                    <div className="mc-row__song">
                      <button
                        type="button"
                        className="mc-row__open"
                        onClick={() => onOpenSong?.(song, 'overview')}
                        aria-label={`Open ${song.title} in the Song studio`}
                      >
                        {art
                          ? <img src={art} alt="" className="mc-row__art" loading="lazy" />
                          : <span className="mc-row__art mc-row__art--blank" />}
                      </button>
                      <div className="mc-row__text">
                        <button type="button" className="mc-row__title" onClick={() => onOpenSong?.(song, 'overview')}>
                          {song.title}
                        </button>
                        <span className="mc-row__sub">
                          {featured && <span className="mc-tag">Featured</span>}
                          <span className="mc-row__rel">{rel ? `${rel.title} · ${RELEASE_TYPE_LABEL[rel.type] || 'Release'}` : 'Single'}</span>
                          <span className={`mc-row__phone ${index === 0 ? 'mc-lyrics-phone' : ''}`}>
                            {fmt(playsOf(song))} plays · {lyrics === 'none' ? 'No lyrics' : LYRICS_LABEL[lyrics]}
                          </span>
                        </span>
                      </div>
                    </div>
                    <span className="mc-row__num"><span className="mc-sr">Plays </span>{fmt(playsOf(song))}</span>
                    <span className="mc-row__num"><span className="mc-sr">Likes </span>{fmt(likesOf(song))}</span>
                    <span className="mc-row__num"><span className="mc-sr">Votes </span>{fmt(votesOf(song))}</span>
                    <span className={`mc-row__cell mc-col-lyrics ${index === 0 ? 'mc-lyrics' : ''}`}>
                      <span className="mc-sr">Lyrics: </span>
                      {lyrics === 'timed' && <span className="mc-chip mc-chip--ok">Timed</span>}
                      {lyrics === 'words' && <span className="mc-chip">Words only</span>}
                      {lyrics === 'none' && (canEdit
                        ? <button type="button" className="mc-add" onClick={() => onOpenSong?.(song, 'lyrics')}>Add lyrics</button>
                        : <span className="mc-dim">None</span>)}
                    </span>
                    <span className="mc-row__cell">
                      <span className="mc-sr">Motion cover: </span>
                      {song.motionUrl ? <span className="mc-chip">Loop</span> : <span className="mc-dim">—</span>}
                    </span>
                    <span className="mc-row__cell mc-row__dl"><span className="mc-sr">Download: </span>{downloadLabel(song)}</span>
                    <div className="mc-row__actions">
                      <span className="mc-quick">
                        <button type="button" className="mc-quick__btn" onClick={() => onOpenSong?.(song, 'overview')}>Stats</button>
                        {canEdit && <button type="button" className="mc-quick__btn" onClick={() => onOpenSong?.(song, 'details')}>Edit</button>}
                      </span>
                      <div className="mc-menu-wrap" ref={open ? songMenu.ref : undefined}>
                        <button
                          type="button"
                          className="mc-more"
                          aria-label={`More for ${song.title}`}
                          aria-haspopup="menu"
                          aria-expanded={open}
                          disabled={deleting}
                          onClick={() => songMenu.setOpen(open ? null : id)}
                        >
                          <MoreIcon size={18} />
                        </button>
                        {open && (
                          <div className="mc-menu mc-menu--right" role="menu">
                            <button type="button" role="menuitem" onClick={() => { songMenu.setOpen(null); onOpenSong?.(song, 'overview'); }}>Open in Song studio</button>
                            {canEdit && !featured && (
                              <button type="button" role="menuitem" onClick={() => { songMenu.setOpen(null); onSetFeatured?.(song); }}>Set as featured song</button>
                            )}
                            <Link role="menuitem" to={`/song/${id}`} onClick={() => songMenu.setOpen(null)}>View song page</Link>
                            {canEdit && (
                              <>
                                <span className="mc-menu__line" aria-hidden="true" />
                                <button type="button" role="menuitem" className="is-danger" onClick={() => { songMenu.setOpen(null); onDeleteSong?.(song); }}>
                                  <TrashIcon size={16} tone="on" /> Delete song…
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </section>
    </div>
  );
};

export default MusicCatalog;

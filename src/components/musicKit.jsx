// ─────────────────────────────────────────────────────────────────────────────
// musicKit: the pieces Home and the Feed share (Dec 2026, "Music first"
// redesign). See musicKit.scss for the look.
//
//   • The cover is the design: sharp, large and square-cornered. It is never
//     blurred into a background. People are round.
//   • One tap rule: a cover or title opens the item, ▶ plays it, ⋮ (or a
//     long-press or right-click) opens the shared song menu.
//   • The song that's playing is marked wherever it shows, and its ▶ pauses it.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KebabIcon, anchorFromEvent, useSongMenuGestures, hasSongMenu } from '../SongMenu';
import { playlistArts } from '../utils/musicFacts';
import './musicKit.scss';

// ─── Glyphs ──────────────────────────────────────────────────────────────────
export const PlayGlyph = ({ size = 20 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
    <path d="M8.6 6.32v11.36a1.3 1.3 0 001.97 1.11l9.27-5.68a1.3 1.3 0 000-2.22L10.57 5.21A1.3 1.3 0 008.6 6.32z" />
  </svg>
);
export const PauseGlyph = ({ size = 20 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
    <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" />
  </svg>
);
export const VoteGlyph = ({ size = 21 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="4.5" width="16" height="15" rx="3.4" />
    <path d="M8.4 12l2.4 2.4L15.6 9.4" />
  </svg>
);
export const CheckGlyph = ({ size = 18 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
export const ChevronGlyph = ({ size = 15, back = false }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
  </svg>
);
const NoteGlyph = () => (
  <svg viewBox="0 0 24 24" width="28%" height="28%" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);

/** Three bars: moving while something plays (or a race is live), still otherwise. */
export const Eq = ({ on = true }) => (
  <span className={`mk-eq${on ? ' is-on' : ''}`} aria-hidden="true"><i /><i /><i /></span>
);

// ─── Pictures ────────────────────────────────────────────────────────────────
/**
 * A cover or a face, sharp. Without a picture (or when it won't load) it's a
 * theme-coloured tile with a note, or the person's initial.
 */
export const Picture = ({ src, morph, initial, eager = false, className = '' }) => {
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) {
    return (
      <span className={`mk-pic mk-pic--none ${className}`.trim()} aria-hidden="true">
        {initial ? <span className="mk-pic__initial">{String(initial).trim().charAt(0).toUpperCase()}</span> : <NoteGlyph />}
      </span>
    );
  }
  return (
    <img className={`mk-pic ${className}`.trim()} src={src} alt="" loading={eager ? undefined : 'lazy'} draggable="false"
      data-morph={morph} onError={() => setFailed(src)} />
  );
};

// ─── Buttons ─────────────────────────────────────────────────────────────────
/** ▶. On the song that's already playing it pauses and resumes. `size` is the button's width. */
export const PlayBtn = ({ title, isNow = false, playing = false, onClick, size = 44, tone = 'theme', busy = false, className = '' }) => {
  const pausing = isNow && playing;
  const glyph = Math.round(size * 0.43);
  return (
    <button
      type="button"
      className={`mk-play mk-play--${tone} ${className}`.trim()}
      style={{ '--play': `${size}px` }}
      onClick={(e) => { e.stopPropagation(); onClick(e); }}
      aria-label={`${pausing ? 'Pause' : 'Play'} ${title}`}
      aria-busy={busy || undefined}
      disabled={busy}
    >
      {pausing ? <PauseGlyph size={glyph} /> : <PlayGlyph size={glyph} />}
    </button>
  );
};

/** ⋮ for a song. */
export const MoreBtn = ({ song, title, open = false, onMenu, className = '' }) => {
  if (!onMenu || !hasSongMenu(song)) return null;
  return (
    <button
      type="button"
      className={`mk-more${open ? ' is-open' : ''} ${className}`.trim()}
      aria-label={`More options for ${title}`}
      aria-haspopup="menu"
      aria-expanded={open}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onMenu(song, anchorFromEvent(e)); }}
    >
      <KebabIcon />
    </button>
  );
};

// ─── Sections ────────────────────────────────────────────────────────────────
export const Head = ({ id, title, sub, action, onAction, children }) => (
  <div className="mk-head">
    <div className="mk-head__words">
      <h2 className="mk-h2" id={id}>{title}</h2>
      {sub && <p className="mk-head__sub">{sub}</p>}
    </div>
    {action && <button type="button" className="mk-link" onClick={onAction}>{action}</button>}
    {children}
  </div>
);

/**
 * A row that scrolls sideways. On wide screens `cols` items fill the width
 * (fewer when there are fewer, never under `min`), and arrows show up when
 * there's more to see.
 */
export const Shelf = ({ as = 'ul', count, cols = 5, min = 3, card = 172, gap, className = '', label, children }) => {
  const Tag = as;
  const ref = useRef(null);
  const [more, setMore] = useState({ back: false, next: false });
  const read = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const back = el.scrollLeft > 8;
    const next = el.scrollLeft + el.clientWidth < el.scrollWidth - 8;
    setMore((m) => (m.back === back && m.next === next ? m : { back, next }));
  }, []);
  useEffect(() => {
    read();
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [read, count]);
  const slide = (dir) => {
    const el = ref.current;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    el?.scrollBy?.({ left: dir * el.clientWidth * 0.9, behavior: still ? 'auto' : 'smooth' });
  };
  return (
    <div className="mk-shelf" style={{ '--cols': Math.max(min, Math.min(cols, count)), '--card': `${card}px`, ...(gap ? { '--gap': `${gap}px` } : null) }}>
      <Tag className={`mk-shelf__row ${className}`.trim()} ref={ref} onScroll={read} aria-label={label}>{children}</Tag>
      {more.back && <button type="button" className="mk-shelf__arrow is-back" onClick={() => slide(-1)} tabIndex={-1} aria-hidden="true"><ChevronGlyph size={20} back /></button>}
      {more.next && <button type="button" className="mk-shelf__arrow is-next" onClick={() => slide(1)} tabIndex={-1} aria-hidden="true"><ChevronGlyph size={20} /></button>}
    </div>
  );
};

// ─── Cards ───────────────────────────────────────────────────────────────────
/** A song on a shelf. `note` is a third line ("Out today"); `isNew` marks a song you haven't seen. */
export const SongCard = ({ song: s, note, noteLive = false, isNew = false, isNow = false, playing = false, onOpen, onPlay, onArtist, onMenu, menuOpen = false }) => {
  const gestures = useSongMenuGestures(s, onMenu);
  const art = s.artworkUrl || s.artwork;
  return (
    <li className={`mk-card${isNow ? ' is-now' : ''}`} {...gestures}>
      <div className="mk-card__art">
        <button type="button" className="mk-card__open" onClick={() => onOpen(s)} aria-label={`Open ${s.title} by ${s.artist}`}>
          <Picture src={art} morph={`song:${s.id}`} />
        </button>
        <PlayBtn title={s.title} isNow={isNow} playing={playing} onClick={(e) => onPlay(e, s)} className="mk-card__play" />
      </div>
      <div className="mk-card__cap">
        <div className="mk-card__words">
          <button type="button" className="mk-card__title" onClick={() => onOpen(s)}>
            {isNew && <span className="mk-dot" role="img" aria-label="New" />}
            {isNow && <Eq on={playing} />}
            <span className="mk-cut">{s.title}</span>
          </button>
          {onArtist && s.artistId
            ? <button type="button" className="mk-card__sub mk-cut" onClick={() => onArtist(s)}>{s.artist}</button>
            : <span className="mk-card__sub mk-cut">{s.artist}</span>}
          {note && <span className={`mk-card__note${noteLive ? ' is-live' : ''}`}>{note}</span>}
        </div>
        <MoreBtn song={s} title={s.title} open={menuOpen} onMenu={onMenu} />
      </div>
    </li>
  );
};

/** A playlist: more records stacked behind the front one. */
export const PlaylistCard = ({ playlist: p, by, onOpen, onPlay, busy = false }) => {
  const arts = playlistArts(p);
  return (
    <li className="mk-card mk-card--list">
      <span className="mk-stack" aria-hidden="true"><i /><i /></span>
      <div className="mk-card__art">
        <button type="button" className="mk-card__open" onClick={() => onOpen(p)} aria-label={`Open ${p.name}${by ? `, ${by}` : ''}`}>
          {arts.length === 4
            ? <span className="mk-mosaic" data-morph={`playlist:${p.playlistId}`}>{arts.map((a, i) => <Picture key={i} src={a} />)}</span>
            : <Picture src={arts[0]} morph={`playlist:${p.playlistId}`} />}
        </button>
        {onPlay && <PlayBtn title={p.name} onClick={() => onPlay(p)} busy={busy} className="mk-card__play" />}
      </div>
      <div className="mk-card__cap">
        <div className="mk-card__words">
          <button type="button" className="mk-card__title" onClick={() => onOpen(p)}><span className="mk-cut">{p.name}</span></button>
          {by && <span className="mk-card__sub mk-cut">{by}</span>}
        </div>
      </div>
    </li>
  );
};

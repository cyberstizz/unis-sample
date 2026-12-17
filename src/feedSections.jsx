// ─────────────────────────────────────────────────────────────────────────────
// feedSections — the feed's sections.
//
// Layout: Scout, Sketch, Ship (Dec 2026, canvas "Unis feed, fresh draft").
// Look and behaviour: Master Craftsmanship pass (Dec 16 2026).
//
//   • Every section is a card, and each card takes a quiet tint from its
//     #1 item's cover (hooks/useArtworkPalette, the same colours the song
//     page and the player use). Covers are only read once a card is near the
//     screen, so a phone never downloads colours it won't show.
//   • One tap rule everywhere: a cover or title opens the item, ▶ plays it,
//     ⋮ opens the shared song menu. Every song on the feed also opens it
//     with a long-press (touch) or right-click (mouse). The race card and the
//     Winners card take only those two, so they stay clean.
//   • The song that's playing is marked in every list (equalizer + title).
//   • Loading draws the final layout in grey (no spinners, no text), and an
//     empty section hides itself. Nothing here ever shows demo content.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef, useState } from 'react';
import PaintFight from './components/PaintFight';
import FoilCard from './components/FoilCard';
import useArtworkPalette from './hooks/useArtworkPalette';
import { tierForInterval } from './utils/foil';
import { formatCount } from './utils/standings';
import { buildUrl } from './utils/buildUrl';
import randomRapper from './assets/randomrapper.jpeg';
import './feedSections.scss';
import { nameOf } from './utils/displayName';
import { anchorFromEvent, useSongMenuGestures, hasSongMenu } from './SongMenu';

// ─── Small helpers ───────────────────────────────────────────────────────────

/** A standings entry (race, chart) as a song the shared song menu understands. */
const entrySong = (e) => ({
  id: e.id,
  songId: e.id,
  type: 'song',
  title: e.name,
  artist: e.artistName,
  artistId: e.artistId,
  artwork: e.artwork,
  artworkUrl: e.artwork,
  url: e.fileUrl || null,
  fileUrl: e.fileUrl || null,
});

/** ⋮ for a song: opens the shared song menu at the button. */
const MenuBtn = ({ song, title, open, onSongMenu, base = 'fs-icon', className = '' }) => (
  <button type="button" className={`${base} ${className}${open ? ' is-open' : ''}`} aria-label={`More options for ${title}`}
    aria-haspopup="menu" aria-expanded={open} onPointerDown={(e) => e.stopPropagation()}
    onClick={(e) => { e.stopPropagation(); onSongMenu(song, anchorFromEvent(e)); }}>
    <Kebab />
  </button>
);

/** Ticks every `ms` so the race clock stays live without re-rendering the feed. */
function useNow(ms = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** True once the element has come within `margin` of the screen (and stays true). */
function useInView(margin = '240px') {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen) return undefined;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return undefined;
    }
    const io = new IntersectionObserver((list) => {
      if (list.some((e) => e.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [seen, margin]);
  return [ref, seen];
}

/** A cover's colours as CSS variables, read once the element is near the screen. */
function useTint(src) {
  const [ref, seen] = useInView();
  const palette = useArtworkPalette(seen && src ? src : null);
  const style = palette.ready
    ? { '--tint-glow': palette.glow, '--tint-rest': palette.rest1, '--tint-deep': palette.rest2, '--tint-ink': palette.deep }
    : undefined;
  return { ref, ready: palette.ready, style };
}

/** Time left in today's race: the board's closing time, else the viewer's midnight. */
function raceClock(closesAt, now) {
  let end = closesAt ? new Date(closesAt).getTime() : NaN;
  if (!Number.isFinite(end) || end <= now - 60000) {
    const d = new Date(now);
    d.setHours(24, 0, 0, 0);
    end = d.getTime();
  }
  const ms = Math.max(0, end - now);
  return { hours: Math.floor(ms / 3600000), minutes: Math.floor((ms % 3600000) / 60000) };
}

/** awardDate is the last day of the winning week, so a week reads awardDate − 6 → awardDate. */
const weekRange = (ymd) => {
  if (!ymd) return '';
  const end = new Date(`${ymd}T12:00:00`);
  if (Number.isNaN(end.getTime())) return '';
  const start = new Date(end);
  start.setDate(start.getDate() - 6);
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return start.getMonth() === end.getMonth() ? `${fmt(start)} – ${end.getDate()}` : `${fmt(start)} – ${fmt(end)}`;
};

const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
const daysAgo = (iso) => (iso ? Math.round((dayStart(Date.now()) - dayStart(iso)) / 86400000) : null);
const weekday = (d) => new Date(d).toLocaleDateString('en-US', { weekday: 'short' });

/** "Out today", "Out Tue", or "Out Dec 3" for older ones. */
const outLabel = (iso) => {
  const n = daysAgo(iso);
  if (n === null) return 'New';
  if (n <= 0) return 'Out today';
  if (n < 7) return `Out ${weekday(iso)}`;
  return `Out ${new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
};

/** "2h", "1d" for the Following stream. */
const shortAgo = (iso) => {
  if (!iso) return '';
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return min < 1 ? 'now' : `${min}m`;
  if (min < 1440) return `${Math.floor(min / 60)}h`;
  return `${Math.floor(min / 1440)}d`;
};

/** Durations arrive in ms (seed data) or seconds; either way → m:ss. */
const mmss = (d) => {
  if (!d) return '';
  const sec = d > 10000 ? Math.round(d / 1000) : Math.round(d);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

const onImgError = (e) => { e.currentTarget.src = randomRapper; };

// ─── Icons ───────────────────────────────────────────────────────────────────
const PlayGlyph = ({ size = 14 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>
);
const PauseGlyph = ({ size = 14 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>
);
const Caret = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
);
const Crown = ({ size = 14 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d="M3 7l4 4 5-7 5 7 4-4-2 12H5L3 7z" /></svg>
);
const Heart = ({ filled }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s-7-4.4-9.3-9A5.4 5.4 0 0 1 12 6.6 5.4 5.4 0 0 1 21.3 12C19 16.6 12 21 12 21z" /></svg>
);
const Plus = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
);
const Check = ({ size = 28 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
);
const Kebab = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
);

/** The playing song's mark: three bars that move while it plays and rest when paused. */
const Eq = ({ on }) => (
  <span className={`fs-eq${on ? ' is-on' : ''}`} aria-hidden="true"><i /><i /><i /></span>
);

/** ▶ for any song; on the song that's already playing it pauses and resumes. */
const PlayBtn = ({ className, title, isNow, playing, onClick, size, busy }) => {
  const pausing = isNow && playing;
  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      aria-label={pausing ? `Pause ${title}` : `Play ${title}`}
      aria-busy={busy || undefined}
      disabled={busy}
    >
      {pausing ? <PauseGlyph size={size} /> : <PlayGlyph size={size} />}
    </button>
  );
};

/** A section card that wears its lead cover's colours. */
const TintCard = ({ art, className = '', children, ...rest }) => {
  const { ref, ready, style } = useTint(art);
  return (
    <section ref={ref} className={`fs-card${ready ? ' is-tinted' : ''}${className ? ` ${className}` : ''}`} style={style} {...rest}>
      {children}
    </section>
  );
};

const SectionHead = ({ id, title, sub, action, quiet = false }) => (
  <div className={`fs-head${quiet ? ' fs-head--quiet' : ''}`}>
    <div className="fs-head__row">
      <h2 className="fs-head__title" id={id}>{title}</h2>
      {action}
    </div>
    {sub && <p className="fs-head__sub">{sub}</p>}
  </div>
);

// ─── Skeletons (the final layout, in grey) ───────────────────────────────────
const Sk = ({ className = '' }) => <span className={`fs-sk ${className}`} aria-hidden="true" />;

const RowsSkeleton = ({ n = 5 }) => (
  <div className="fs-rows-sk">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="fs-row-sk">
        <Sk className="fs-sk--num" />
        <Sk className="fs-sk--art" />
        <span className="fs-row-sk__text"><Sk className="fs-sk--line" /><Sk className="fs-sk--line fs-sk--short" /></span>
      </div>
    ))}
  </div>
);

const RaceSkeleton = () => (
  <div className="fs-race-sk">
    <div className="fs-race-sk__lead">
      <Sk className="fs-sk--hero" />
      <span className="fs-row-sk__text"><Sk className="fs-sk--line fs-sk--short" /><Sk className="fs-sk--title" /><Sk className="fs-sk--line" /></span>
    </div>
    <RowsSkeleton n={2} />
  </div>
);

/** The whole place tab while its first lists load. */
export const FeedSkeleton = () => (
  <div className="fs-stack" role="status" aria-label="Loading the feed">
    <div className="fs-pair fs-pair--lead">
      <div className="fs-card fs-race"><RaceSkeleton /></div>
      <div className="fs-card">
        <span className="fs-head-sk"><Sk className="fs-sk--title" /><Sk className="fs-sk--line fs-sk--short" /></span>
        <RowsSkeleton n={5} />
      </div>
    </div>
    <div className="fs-card">
      <span className="fs-head-sk"><Sk className="fs-sk--title" /></span>
      <div className="fs-shelf" style={{ '--n': 5 }}>
        {Array.from({ length: 5 }, (_, i) => <Sk key={i} className="fs-sk--tile" />)}
      </div>
    </div>
  </div>
);

// ═════════════════════════════════════════════════════════════════════════════
//  HEADLINE + TABS
// ═════════════════════════════════════════════════════════════════════════════

/** "Tonight in Uptown Harlem ▾" (the picker changes the whole feed), or, on
 *  the Following tab, "From artists you follow" with no picker. */
export const FeedHeadline = ({ mode = 'place', placeName, places, placeId, onPlaceChange, children }) => {
  const hour = new Date().getHours();
  const when = hour >= 17 || hour < 4 ? 'Tonight' : 'Today';
  return (
    <div className="fs-top">
      {mode === 'following' ? (
        <h1 className="fs-title">
          <span>From artists&nbsp;</span>
          <em className="fs-title__em">you follow</em>
        </h1>
      ) : (
        <h1 className="fs-title">
          <span>{when} in&nbsp;</span>
          <label className="fs-title__place">
            <em className="fs-title__em">{placeName}</em>
            <span className="fs-title__caret" aria-hidden="true"><Caret /></span>
            <select aria-label="Neighborhood" value={placeId || ''} onChange={(e) => onPlaceChange(e.target.value)}>
              {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </h1>
      )}
      {children}
    </div>
  );
};

/** Two feeds: what's happening in the place, and the artists you follow. */
export const FeedTabs = ({ tab, onTab, placeName, newCount }) => (
  <div className="fs-tabs" role="tablist" aria-label="Feed">
    <button type="button" role="tab" id="fs-tab-place" aria-selected={tab === 'place'} aria-controls="fs-panel"
      className={`fs-tabs__btn${tab === 'place' ? ' is-on' : ''}`} onClick={() => onTab('place')}>
      {placeName}
    </button>
    <button type="button" role="tab" id="fs-tab-following" aria-selected={tab === 'following'} aria-controls="fs-panel"
      className={`fs-tabs__btn${tab === 'following' ? ' is-on' : ''}`} onClick={() => onTab('following')}>
      Following
      {newCount > 0 && <span className="fs-tabs__count" aria-label={`${newCount} new`}>{newCount > 9 ? '9+' : newCount}</span>}
    </button>
  </div>
);

// ─── Songs | Artists, in one order everywhere on the page ───
const KindChips = ({ value, onChange, label, className = '' }) => (
  <div className={`fs-chips ${className}`.trim()} role="group" aria-label={label}>
    <button type="button" className={`fs-chip${value === 'song' ? ' is-on' : ''}`} aria-pressed={value === 'song'} onClick={() => onChange('song')}>Songs</button>
    <button type="button" className={`fs-chip${value === 'artist' ? ' is-on' : ''}`} aria-pressed={value === 'artist'} onClick={() => onChange('artist')}>Artists</button>
  </div>
);

// ─── One list row (Moving today, the chart). ▶ sits over the rank on desktop
//     (shown on hover) and at the row's end on touch screens. ───
const ListRow = ({
  rank, title, sub, art, round = false, featured = false, isNow = false, playing = false,
  trailing = null, morph, onOpen, onPlay, menuSong = null, onSongMenu = null, menuOpen = false,
}) => {
  const gestures = useSongMenuGestures(menuSong, onSongMenu);
  const canMenu = !!onSongMenu && hasSongMenu(menuSong);
  return (
  <li className={`fs-row${featured ? ' fs-row--lead' : ''}${isNow ? ' is-now' : ''}`} {...gestures}>
    <span className="fs-row__num" aria-hidden="true">{isNow ? <Eq on={playing} /> : rank}</span>
    <button type="button" className={`fs-row__art${round ? ' is-round' : ''}`} onClick={onOpen} tabIndex={-1} aria-hidden="true">
      <img src={art || randomRapper} alt="" loading="lazy" onError={onImgError} data-morph={morph} />
    </button>
    <button type="button" className="fs-row__text" onClick={onOpen}>
      <span className="fs-row__title">{title}</span>
      {sub && <span className="fs-row__sub">{sub}</span>}
    </button>
    {trailing}
    <PlayBtn className="fs-row__play" title={title} isNow={isNow} playing={playing} onClick={onPlay} />
    {canMenu && <MenuBtn song={menuSong} title={title} open={menuOpen} onSongMenu={onSongMenu} className="fs-row__menu" />}
  </li>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  TODAY'S RACE (songs and artists, plus your day)
//    0 scored → the call to vote          1 → that one's art alone, no points
//    2 → the paint fight                  3+ → #1 large, then #2 and #3
//  The card wears the leader's colours; each bar wears its own song's.
// ═════════════════════════════════════════════════════════════════════════════
const RaceEntry = ({
  entry, rank, lead, meter = true, isArtist, live, total, leadPoints, sub,
  isNow, playing, onOpen, onPlay, onSongMenu,
}) => {
  const palette = useArtworkPalette(entry.artwork || null);
  const gestures = useSongMenuGestures(isArtist ? null : entrySong(entry), isArtist ? null : onSongMenu);
  const share = total ? Math.round((entry.points / total) * 100) : 0;
  const width = Math.max(4, (entry.points / (leadPoints || 1)) * 100);
  const style = palette.ready ? { '--bar': palette.glow } : undefined;
  const open = () => onOpen(entry);
  const art = (
    <button type="button" className={`${lead ? 'fs-race__lead-art' : 'fs-race__art'}${isArtist ? ' is-round' : ''}`}
      onClick={open} tabIndex={-1} aria-hidden="true">
      <img src={entry.artwork || randomRapper} alt="" onError={onImgError} loading={lead ? undefined : 'lazy'}
        data-morph={`${isArtist ? 'artist' : 'song'}:${entry.id}`} />
    </button>
  );
  const play = (
    <PlayBtn className={`fs-race__play${lead ? ' fs-race__play--lead' : ''}`} title={entry.name}
      isNow={isNow} playing={playing} onClick={(e) => onPlay(e, entry)} size={lead ? 18 : 14} />
  );
  const bar = (
    <span className="fs-race__bar" aria-hidden="true"><span style={{ width: `${width}%` }} /></span>
  );

  if (lead) {
    return (
      <li className={`fs-race__lead${isNow ? ' is-now' : ''}`} style={style} {...gestures}>
        {art}
        <div className="fs-race__lead-body">
          <span className="fs-race__kicker">
            {isNow && <Eq on={playing} />}
            {live ? 'Leading today' : 'Yesterday’s #1'}
          </span>
          <button type="button" className="fs-race__lead-name" onClick={open}>{entry.name}</button>
          {sub && <span className="fs-race__lead-sub">{sub}</span>}
          {meter && (
            <span className="fs-race__meter">
              <span className="fs-race__share">{share}%</span>
              {bar}
            </span>
          )}
        </div>
        {play}
      </li>
    );
  }

  return (
    <li className={`fs-race__row${isNow ? ' is-now' : ''}`} style={style} {...gestures}>
      <span className="fs-race__num" aria-hidden="true">{isNow ? <Eq on={playing} /> : rank}</span>
      {art}
      <div className="fs-race__body">
        <span className="fs-race__line">
          <button type="button" className="fs-race__name" onClick={open}>{entry.name}</button>
          <span className="fs-race__share">{share}%</span>
        </span>
        {sub && <span className="fs-race__sub">{sub}</span>}
        {bar}
      </div>
      {play}
    </li>
  );
};

export const RaceCard = ({
  placeName, category, onCategory, board, votedSong, votedArtist, myVote,
  isGuest, score, onVote, onOpenEntry, onPlay, onStandings, nowId, isPlaying, onSongMenu,
}) => {
  const now = useNow();
  const isArtist = category === 'artist';
  const scored = (board?.entries || [])
    .filter((e) => e.points > 0)
    .slice()
    .sort((x, y) => (x.rank || 0) - (y.rank || 0) || y.points - x.points);
  const live = (board?.state || 'LIVE') === 'LIVE';
  const clock = raceClock(live ? board?.closesAt : null, now);
  const total = scored.reduce((sum, e) => sum + e.points, 0);
  const top = scored.slice(0, 3);
  const leadPoints = top[0]?.points || 1;
  const votedHere = isArtist ? votedArtist : votedSong;
  const votesLeft = 2 - (votedSong ? 1 : 0) - (votedArtist ? 1 : 0);
  const sub = (e) => (isArtist
    ? (e.votes > 0 ? `${formatCount(e.votes)} vote${e.votes === 1 ? '' : 's'} today` : `${formatCount(e.points)} pts today`)
    : e.artistName);
  const entryProps = (e, i) => ({
    entry: e,
    rank: i + 1,
    isArtist,
    live,
    total,
    leadPoints,
    sub: sub(e),
    isNow: !isArtist && nowId === e.id,
    playing: isPlaying,
    onOpen: onOpenEntry,
    onPlay,
    onSongMenu,
  });

  return (
    <TintCard art={top[0]?.artwork} className="fs-race" aria-label={`Today's ${isArtist ? 'artist' : 'song'} race in ${placeName}`}>
      <div className="fs-race__top">
        <KindChips value={category} onChange={onCategory} label="Race" />
        <span className="fs-race__clock">
          <span className={`fs-race__dot${live ? '' : ' is-off'}`} aria-hidden="true" />
          {live ? `${clock.hours}h ${clock.minutes}m left` : 'Final'}
        </span>
      </div>

      {!board && <RaceSkeleton />}

      {board && scored.length === 0 && (
        <div className="fs-race__empty">
          <p className="fs-race__empty-title">Who runs {placeName} today?</p>
          <p className="fs-race__empty-sub">Nothing has scored yet. Your vote could be the first.</p>
        </div>
      )}

      {(scored.length === 1 || scored.length >= 3) && (
        <ol className="fs-race__list">
          {top.map((e, i) => (
            <RaceEntry key={e.id} {...entryProps(e, i)} lead={i === 0} meter={scored.length > 1} />
          ))}
        </ol>
      )}

      {scored.length === 2 && (
        <PaintFight
          first={{ name: top[0].name, points: top[0].points, photo: top[0].artwork }}
          second={{ name: top[1].name, points: top[1].points, photo: top[1].artwork }}
          dry={!live}
          formatPoints={formatCount}
          onOpenFirst={() => onOpenEntry(top[0])}
          onOpenSecond={() => onOpenEntry(top[1])}
        />
      )}

      {live && (
        <p className="fs-race__day">
          {isGuest ? (
            <span><b>Sign up to vote:</b> one song and one artist a day in {placeName}.</span>
          ) : (
            <>
              <b>{votesLeft === 0 ? 'Both votes used today' : `${votesLeft} of 2 votes left today`}</b>
              {score != null && <span className="fs-pts">{formatCount(score)} pts</span>}
            </>
          )}
        </p>
      )}

      <div className="fs-race__actions">
        {live && !votedHere && (
          <button type="button" className="fs-btn fs-btn--solid fs-btn--grow" onClick={onVote}>
            {isArtist ? 'Vote for an artist' : 'Vote for a song'}
          </button>
        )}
        {live && votedHere && (
          <span className="fs-race__voted">
            {myVote?.image
              ? <img src={myVote.image} alt="" className={isArtist ? 'is-round' : ''} onError={onImgError} />
              : <span className="fs-race__voted-check"><Check size={16} /></span>}
            <span className="fs-race__voted-text">
              {myVote?.name
                ? <><b>Your vote</b> &middot; {myVote.name}</>
                : <b>You voted for {isArtist ? 'an artist' : 'a song'} today</b>}
            </span>
          </span>
        )}
        {scored.length > 0 && <button type="button" className="fs-btn" onClick={onStandings}>Standings</button>}
      </div>
    </TintCard>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  MOVING TODAY (most played since midnight; before the first play of the
//  day, yesterday's most played, said plainly)
// ═════════════════════════════════════════════════════════════════════════════
export const MovingToday = ({
  placeName, mode = 'today', items, onPlayAll, onPlay, onOpen, onSongMenu, menuSongId, nowId, isPlaying,
}) => {
  if (!items.length) return null;
  const yesterday = mode === 'yesterday';
  return (
    <TintCard art={items[0].artworkUrl} className="fs-moving" aria-labelledby="fs-moving-title">
      <SectionHead
        id="fs-moving-title"
        title={yesterday ? 'Yesterday’s most played' : 'Moving today'}
        sub={yesterday
          ? `In ${placeName}. Today’s list starts with the first play.`
          : `Most played in ${placeName} since midnight`}
        action={<button type="button" className="fs-btn fs-btn--small" onClick={onPlayAll}><PlayGlyph size={12} />Play all</button>}
      />
      <ol className="fs-rows">
        {items.map((item, i) => (
          <ListRow
            key={item.id}
            rank={i + 1}
            title={item.title}
            sub={item.artist}
            art={item.artworkUrl}
            morph={`song:${item.id}`}
            isNow={nowId === item.id}
            playing={isPlaying}
            onOpen={() => onOpen(item)}
            onPlay={(e) => onPlay(e, item)}
            menuSong={item}
            onSongMenu={onSongMenu}
            menuOpen={menuSongId === item.id}
          />
        ))}
      </ol>
    </TintCard>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  NEW IN [PLACE] (out this week + what drops next)
//  Four or more fill the row as tiles; three or fewer become wide cards, so
//  the row never ends in an empty slot.
// ═════════════════════════════════════════════════════════════════════════════
const NewTile = ({ item, onOpen, onPlay, isNow, playing, onSongMenu, menuOpen }) => {
  const { ref, ready, style } = useTint(item.artworkUrl);
  const song = item.type === 'song' ? item : null;
  const gestures = useSongMenuGestures(song, onSongMenu);
  const canMenu = !!onSongMenu && hasSongMenu(song);
  const open = () => onOpen(item);
  return (
    <li ref={ref} className={`fs-tile${ready ? ' is-tinted' : ''}${isNow ? ' is-now' : ''}`} style={style} {...gestures}>
      <div className="fs-tile__art">
        <button type="button" className="fs-tile__open" onClick={open} tabIndex={-1} aria-hidden="true">
          <img src={item.artworkUrl || randomRapper} alt="" loading="lazy" onError={onImgError} data-morph={`song:${item.id}`} />
        </button>
        <span className="fs-tag">{isNow && <Eq on={playing} />}{outLabel(item.createdAt)}</span>
        <PlayBtn className="fs-tile__play" title={item.title} isNow={isNow} playing={playing} onClick={(e) => onPlay(e, item)} />
      </div>
      <div className="fs-tile__cap">
        <div className="fs-tile__meta">
          <button type="button" className="fs-tile__title" onClick={open}>{item.title}</button>
          {canMenu && <MenuBtn song={song} title={item.title} open={menuOpen} onSongMenu={onSongMenu} className="fs-tile__menu" />}
        </div>
        <span className="fs-tile__sub">{item.artist}</span>
      </div>
    </li>
  );
};

const SoonTile = ({ item }) => {
  const art = buildUrl(item.artworkUrl);
  const { ref, ready, style } = useTint(art);
  return (
    <li ref={ref} className={`fs-tile is-soon${ready ? ' is-tinted' : ''}`} style={style}>
      <div className="fs-tile__art">
        <img src={art || randomRapper} alt="" loading="lazy" onError={onImgError} />
        <span className="fs-tag fs-tag--soon">
          {item.scheduledReleaseAt ? `Drops ${weekday(item.scheduledReleaseAt)}` : 'Soon'}
        </span>
      </div>
      <div className="fs-tile__cap">
        <span className="fs-tile__title">{item.title}</span>
        <span className="fs-tile__sub">{nameOf(item.artist) || 'Unknown'}</span>
      </div>
    </li>
  );
};

export const NewShelf = ({ placeName, released, upcoming, onOpen, onPlay, nowId, isPlaying, onSongMenu, menuSongId }) => {
  const count = released.length + upcoming.length;
  if (!count) return null;
  return (
    <TintCard art={released[0]?.artworkUrl || buildUrl(upcoming[0]?.artworkUrl)} className="fs-new" aria-labelledby="fs-new-title">
      <SectionHead quiet id="fs-new-title" title={`New in ${placeName}`}
        sub={upcoming.length ? 'Out this week, and what drops next' : 'Out this week'} />
      <ul className={`fs-shelf${count <= 3 ? ' fs-shelf--wide' : ''}`} style={{ '--n': Math.min(count, 6) }}>
        {released.map((item) => (
          <NewTile key={item.id} item={item} onOpen={onOpen} onPlay={onPlay} isNow={nowId === item.id} playing={isPlaying}
            onSongMenu={onSongMenu} menuOpen={menuSongId === item.id} />
        ))}
        {upcoming.map((item) => <SoonTile key={item.songId} item={item} />)}
      </ul>
    </TintCard>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  THIS WEEK'S WINNERS (Foil cards: the card opens the song or artist,
//  ▶ plays the song, "See the award" opens the award page)
// ═════════════════════════════════════════════════════════════════════════════
// The song card opens the shared song menu on long-press or right-click.
const WinnerSongItem = ({ song, onSongMenu, children }) => {
  const gestures = useSongMenuGestures(song ? {
    id: song.songId,
    songId: song.songId,
    type: 'song',
    title: song.title,
    artist: song.artistName,
    artistId: song.artistId,
    artwork: song.artworkUrl,
    artworkUrl: song.artworkUrl,
    url: song.fileUrl || null,
    fileUrl: song.fileUrl || null,
  } : null, onSongMenu);
  return <li className="fs-foil" {...gestures}>{children}</li>;
};

export const Winners = ({ placeName, song, artist, onPlay, onPlayArtist, onAward, onSeeAll, nowId, isPlaying, onSongMenu }) => {
  if (!song && !artist) return null;
  const range = weekRange(song?.awardDate || artist?.awardDate);
  const tier = tierForInterval('weekly');
  const initial = (s) => (String(s || '').trim().charAt(0).toUpperCase() || '?');
  const songNow = !!song && nowId === song.songId;
  return (
    <TintCard art={song?.artworkUrl || artist?.photoUrl} className="fs-winners" aria-labelledby="fs-win-title">
      <SectionHead
        id="fs-win-title"
        title={<><span className="fs-crown"><Crown size={16} /></span>This week&rsquo;s winners</>}
        sub={`${range ? `${range} · ` : ''}decided by ${placeName}’s votes`}
        action={<button type="button" className="fs-link" onClick={onSeeAll}>See all</button>}
      />
      <ul className="fs-foils">
        {song && (
          <WinnerSongItem song={song} onSongMenu={onSongMenu}>
            <FoilCard
              size="case"
              tier={tier}
              kicker="Song of the Week"
              art={song.artworkUrl || undefined}
              initial={initial(song.title)}
              title={song.title}
              subtitle={song.artistName}
              footLeft={`Voted by ${placeName}`}
              to={`/song/${song.songId}`}
              label={`Song of the Week: ${song.title} by ${song.artistName}. Open the song.`}
            />
            <div className="fs-foil__actions">
              <button type="button" className="fs-btn fs-btn--small fs-btn--solid" onClick={() => onPlay(song)}
                aria-label={songNow && isPlaying ? `Pause ${song.title}` : `Play ${song.title}`}>
                {songNow && isPlaying ? <><PauseGlyph size={12} />Pause</> : <><PlayGlyph size={12} />Play</>}
              </button>
              {song.awardId && <button type="button" className="fs-link fs-link--small" onClick={() => onAward(song.awardId)}>See the award</button>}
            </div>
          </WinnerSongItem>
        )}
        {artist && (
          <li className="fs-foil">
            <FoilCard
              size="case"
              tier={tier}
              kicker="Artist of the Week"
              art={artist.photoUrl || undefined}
              initial={initial(nameOf(artist))}
              title={nameOf(artist)}
              subtitle={artist.votesCount > 0 ? `${formatCount(artist.votesCount)} vote${artist.votesCount === 1 ? '' : 's'}` : null}
              footLeft={`Voted by ${placeName}`}
              to={`/artist/${artist.userId}`}
              label={`Artist of the Week: ${nameOf(artist)}. Open their page.`}
            />
            <div className="fs-foil__actions">
              <button type="button" className="fs-btn fs-btn--small fs-btn--solid" onClick={() => onPlayArtist(artist)}
                aria-label={`Play ${nameOf(artist)}\u2019s featured song`}>
                <PlayGlyph size={12} />Play
              </button>
              {artist.awardId && <button type="button" className="fs-link fs-link--small" onClick={() => onAward(artist.awardId)}>See the award</button>}
            </div>
          </li>
        )}
      </ul>
    </TintCard>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  THIS WEEK'S CHART (songs / artists, top five, #1 featured)
// ═════════════════════════════════════════════════════════════════════════════
export const WeekChart = ({ type, onType, entries, loading, onOpen, onPlay, onFull, nowId, isPlaying, onSongMenu, menuSongId }) => (
  <TintCard art={entries[0]?.artwork} className="fs-chart" aria-labelledby="fs-chart-title">
    <SectionHead id="fs-chart-title" title={'This week’s chart'}
      action={<button type="button" className="fs-link" onClick={onFull}>Full chart</button>} />
    <KindChips value={type} onChange={onType} label="Chart" className="fs-chart__chips" />
    {loading && <RowsSkeleton n={5} />}
    {!loading && entries.length === 0 && (
      <p className="fs-chart__note">No {type === 'artist' ? 'artist' : 'song'} has scored yet this week.</p>
    )}
    {!loading && entries.length > 0 && (
      <ol className="fs-rows">
        {entries.map((e, i) => (
          <ListRow
            key={e.id}
            rank={e.rank}
            featured={i === 0}
            title={e.name}
            sub={type === 'song' ? e.artistName : null}
            art={e.artwork}
            round={type === 'artist'}
            morph={`${type}:${e.id}`}
            isNow={type === 'song' && nowId === e.id}
            playing={isPlaying}
            trailing={<span className="fs-row__pts">{formatCount(e.points)}<small> pts</small></span>}
            onOpen={() => onOpen(e)}
            onPlay={(ev) => onPlay(ev, e)}
            menuSong={type === 'song' ? entrySong(e) : null}
            onSongMenu={type === 'song' ? onSongMenu : null}
            menuOpen={type === 'song' && menuSongId === e.id}
          />
        ))}
      </ol>
    )}
  </TintCard>
);

// ═════════════════════════════════════════════════════════════════════════════
//  PLAYLISTS RISING
//  A playlist with its own cover shows it. One without gets its lead song's
//  cover full size with the name on a band of that cover's colour, so no two
//  look alike.
// ═════════════════════════════════════════════════════════════════════════════
const coverOf = (p) => {
  if (p.coverImageUrl) return buildUrl(p.coverImageUrl);
  const first = (p.firstFourArtworks || []).find(Boolean);
  return first ? buildUrl(first) : null;
};

const PlaylistTile = ({ playlist: p, onOpen, onPlay, busy }) => {
  const custom = !!p.coverImageUrl;
  const lead = coverOf(p);
  const { ref, ready, style } = useTint(lead);
  const by = p.type === 'official' ? 'by Unis' : p.creatorName ? `by ${p.creatorName}` : `${formatCount(p.followerCount || 0)} followers`;
  const open = () => onOpen(p);
  // A made-up cover already shows the name, so the caption under it is just
  // the byline; the cover itself is the labelled button.
  return (
    <li ref={ref} className={`fs-tile fs-tile--playlist${ready ? ' is-tinted' : ''}${custom ? '' : ' has-band'}`} style={style}>
      <div className="fs-tile__art" data-morph={`playlist:${p.playlistId}`}>
        {custom ? (
          <button type="button" className="fs-tile__open" onClick={open} tabIndex={-1} aria-hidden="true">
            <img src={lead} alt="" loading="lazy" onError={onImgError} />
          </button>
        ) : (
          <button type="button" className="fs-tile__open" onClick={open} aria-label={`Open ${p.name}, ${by}`}>
            <img src={lead || randomRapper} alt="" loading="lazy" onError={onImgError} />
            <span className="fs-band" aria-hidden="true"><span className="fs-band__name">{p.name}</span></span>
          </button>
        )}
        <PlayBtn className="fs-tile__play" title={p.name} onClick={() => onPlay(p)} busy={busy} />
      </div>
      <div className="fs-tile__cap">
        {custom
          ? <button type="button" className="fs-tile__title" onClick={open}>{p.name}</button>
          : <span className="fs-tile__title fs-tile__title--wide" aria-hidden="true">{p.name}</span>}
        <span className="fs-tile__sub">{by}</span>
      </div>
    </li>
  );
};

export const PlaylistShelf = ({ playlists, onOpen, onPlay, busyId }) => {
  if (!playlists.length) return null;
  return (
    <TintCard art={coverOf(playlists[0])} className="fs-playlists" aria-labelledby="fs-pl-title">
      <SectionHead quiet id="fs-pl-title" title="Playlists rising" />
      <ul className={`fs-shelf${playlists.length <= 3 ? ' fs-shelf--wide' : ''}`} style={{ '--n': Math.min(playlists.length, 6) }}>
        {playlists.map((p) => (
          <PlaylistTile key={p.playlistId} playlist={p} onOpen={onOpen} onPlay={onPlay} busy={busyId === p.playlistId} />
        ))}
      </ul>
    </TintCard>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  FOLLOWING (newest first, grouped by day, nothing slipped in)
// ═════════════════════════════════════════════════════════════════════════════
const groupByDay = (drops) => {
  const groups = [];
  const push = (label, d) => {
    const g = groups.find((x) => x.label === label);
    if (g) g.posts.push(d); else groups.push({ label, posts: [d] });
  };
  drops
    .slice()
    .sort((a, b) => (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)))
    .forEach((d) => {
      const n = daysAgo(d.createdAt);
      push(n === 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? 'This week' : 'Earlier', d);
    });
  return groups;
};

const FollowPost = ({ d, liked, isNow, playing, onPlay, onOpen, onArtist, onLike, onAdd, onSongMenu, menuOpen }) => {
  const { ref, ready, style } = useTint(d.artworkUrl);
  const gestures = useSongMenuGestures(d, onSongMenu);
  const canMenu = !!onSongMenu && hasSongMenu(d);
  return (
    <article ref={ref} className={`fs-card fs-post${ready ? ' is-tinted' : ''}${isNow ? ' is-now' : ''}`} style={style} {...gestures}>
      <div className="fs-post__who">
        <button type="button" className="fs-post__face" onClick={() => onArtist(d.artistId)} aria-label={`Open ${d.artist}`}>
          <img src={d.artistPhoto || d.artworkUrl || randomRapper} alt="" loading="lazy" onError={onImgError} />
        </button>
        <span className="fs-post__line">
          <button type="button" className="fs-post__artist" onClick={() => onArtist(d.artistId)}>{d.artist}</button> dropped a song
        </span>
        <span className="fs-post__when">{shortAgo(d.createdAt)}</span>
      </div>
      <div className="fs-post__body">
        <button type="button" className="fs-post__art" onClick={() => onOpen(d)} tabIndex={-1} aria-hidden="true">
          <img src={d.artworkUrl || randomRapper} alt="" loading="lazy" onError={onImgError} data-morph={`song:${d.id}`} />
        </button>
        <div className="fs-post__text">
          <button type="button" className="fs-post__title" onClick={() => onOpen(d)}>{d.title}</button>
          <span className="fs-post__meta">
            {isNow && <Eq on={playing} />}
            {['Song', mmss(d.duration)].filter(Boolean).join(' · ')}
          </span>
          <div className="fs-post__actions">
            <PlayBtn className="fs-round fs-round--solid" title={d.title} isNow={isNow} playing={playing} onClick={(e) => onPlay(e, d)} size={16} />
            <button type="button" className={`fs-round${liked ? ' is-on' : ''}`} onClick={() => onLike(d)} aria-pressed={liked}
              aria-label={liked ? `Unlike ${d.title}` : `Like ${d.title}`}><Heart filled={liked} /></button>
            <button type="button" className="fs-round" onClick={(e) => onAdd(e, d)} aria-label={`Save ${d.title} to a playlist`}><Plus /></button>
            {canMenu && <MenuBtn song={d} title={d.title} open={menuOpen} onSongMenu={onSongMenu} base="fs-round" className="fs-round--menu" />}
          </div>
        </div>
      </div>
    </article>
  );
};

export const FollowingStream = ({
  drops, isGuest, likedIds, onSignUp, onPlay, onOpen, onArtist, onLike, onAdd, onFind, nowId, isPlaying, children,
  onSongMenu, menuSongId,
}) => {
  if (isGuest) {
    return (
      <div className="fs-end">
        <p className="fs-end__title">Follow artists to see their new music here</p>
        <p className="fs-end__text">New songs from everyone you follow, newest first.</p>
        <div className="fs-end__actions"><button type="button" className="fs-btn fs-btn--solid" onClick={onSignUp}>Sign up free</button></div>
      </div>
    );
  }
  const groups = groupByDay(drops);
  return (
    <>
      {children}
      {groups.map((g) => (
        <section key={g.label} className="fs-day" aria-label={g.label}>
          <h2 className="fs-day__label">{g.label}</h2>
          <div className="fs-day__posts">
            {g.posts.map((d) => (
              <FollowPost
                key={d.id}
                d={d}
                liked={likedIds.has(d.id)}
                isNow={nowId === d.id}
                playing={isPlaying}
                onPlay={onPlay}
                onOpen={onOpen}
                onArtist={onArtist}
                onLike={onLike}
                onAdd={onAdd}
                onSongMenu={onSongMenu}
                menuOpen={menuSongId === d.id}
              />
            ))}
          </div>
        </section>
      ))}
      <CaughtUp
        title={drops.length ? 'You’re all caught up' : 'Nothing new from the artists you follow'}
        text={drops.length ? 'That’s everything from the artists you follow this week.' : 'When they drop a song, it lands here first.'}
        actions={[{ label: 'Find artists to follow', onClick: onFind }]}
      />
    </>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  THE END OF A FEED (open, not boxed: it closes the page, it isn't content)
// ═════════════════════════════════════════════════════════════════════════════
export const CaughtUp = ({ title, text, actions = [], check = false }) => (
  <div className="fs-end">
    {check && <span className="fs-end__check"><Check /></span>}
    <p className="fs-end__title">{title}</p>
    {text && <p className="fs-end__text">{text}</p>}
    {actions.length > 0 && (
      <div className="fs-end__actions">
        {actions.map((a) => <button key={a.label} type="button" className="fs-btn" onClick={a.onClick}>{a.label}</button>)}
      </div>
    )}
  </div>
);

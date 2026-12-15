// ─────────────────────────────────────────────────────────────────────────────
// feedSections — the feed's sections (Scout, Sketch, Ship, Dec 2026, canvas
// "Unis feed, fresh draft").
//
// Research behind the layout:
//   • Feeds split "around you" from "people you follow" (SoundCloud's Discover
//     and Following, X's For you and Following). Following stays newest first,
//     with nothing slipped in.
//   • People scan pictures and short titles, so lists are compact and playable.
//   • A feed ends: "You're all caught up" on both tabs.
//   • Nothing repeats: one race card holds both races and your day.
//
// Every section hides itself when it has nothing to show.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from 'react';
import PaintFight from './components/PaintFight';
import RankMove from './components/RankMove';
import { formatCount } from './utils/standings';
import { buildUrl } from './utils/buildUrl';
import randomRapper from './assets/randomrapper.jpeg';
import './feedSections.scss';
import { nameOf } from './utils/displayName';

// ─── Small helpers ───────────────────────────────────────────────────────────

/** Ticks every `ms` so the race clock stays live without re-rendering the feed. */
function useNow(ms = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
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
const Caret = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
);
const Crown = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M3 7l4 4 5-7 5 7 4-4-2 12H5L3 7z" /></svg>
);
const Heart = ({ filled }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s-7-4.4-9.3-9A5.4 5.4 0 0 1 12 6.6 5.4 5.4 0 0 1 21.3 12C19 16.6 12 21 12 21z" /></svg>
);
const Plus = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
);
const Check = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
);
const Kebab = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
);

const SectionHead = ({ id, title, sub, action }) => (
  <div className="fs-head">
    <div className="fs-head__row">
      <h2 className="fs-head__title" id={id}>{title}</h2>
      {action}
    </div>
    {sub && <p className="fs-head__sub">{sub}</p>}
  </div>
);

// ═════════════════════════════════════════════════════════════════════════════
//  HEADLINE + TABS
// ═════════════════════════════════════════════════════════════════════════════

/** "Tonight in Uptown Harlem ▾": the place picker changes the whole feed. */
export const FeedHeadline = ({ placeName, places, placeId, onPlaceChange, children }) => {
  const hour = new Date().getHours();
  const when = hour >= 17 || hour < 4 ? 'Tonight' : 'Today';
  return (
    <div className="fs-top">
      <h1 className="fs-title">
        <span>{when} in&nbsp;</span>
        <label className="fs-title__place">
          <em>{placeName}</em>
          <span className="fs-title__caret" aria-hidden="true"><Caret /></span>
          <select aria-label="Neighborhood" value={placeId || ''} onChange={(e) => onPlaceChange(e.target.value)}>
            {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      </h1>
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

// ═════════════════════════════════════════════════════════════════════════════
//  TODAY'S RACE (songs and artists, plus your day)
//    0 scored → the call to vote          1 → that one's art alone, no points
//    2 → the paint fight                  3+ → the top three with their share
// ═════════════════════════════════════════════════════════════════════════════
export const RaceCard = ({
  placeName, category, onCategory, board, votedSong, votedArtist,
  isGuest, score, level, onVote, onOpenEntry, onStandings,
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
  const lead = top[0]?.points || 1;
  const votedHere = isArtist ? votedArtist : votedSong;
  const votesLeft = 2 - (votedSong ? 1 : 0) - (votedArtist ? 1 : 0);
  const sub = (e) => (isArtist
    ? (e.votes > 0 ? `${formatCount(e.votes)} vote${e.votes === 1 ? '' : 's'} today` : `${formatCount(e.points)} pts today`)
    : e.artistName);

  return (
    <section className="fs-race" aria-label={`Today's ${isArtist ? 'artist' : 'song'} race in ${placeName}`}>
      <div className="fs-race__top">
        <div className="fs-chips" role="group" aria-label="Race">
          <button type="button" className={`fs-chip${!isArtist ? ' is-on' : ''}`} aria-pressed={!isArtist} onClick={() => onCategory('song')}>Songs</button>
          <button type="button" className={`fs-chip${isArtist ? ' is-on' : ''}`} aria-pressed={isArtist} onClick={() => onCategory('artist')}>Artists</button>
        </div>
        <span className="fs-race__clock">
          <span className={`fs-race__dot${live ? '' : ' is-off'}`} aria-hidden="true" />
          {live ? `${clock.hours}h ${clock.minutes}m left` : 'Final'}
        </span>
      </div>

      {!board && <p className="fs-race__wait">Loading today&rsquo;s race&hellip;</p>}

      {board && scored.length === 0 && (
        <div className="fs-race__empty">
          <p className="fs-race__empty-title">Who runs {placeName} today?</p>
          <p className="fs-race__empty-sub">Nothing has scored yet. Your vote could be the first.</p>
        </div>
      )}

      {scored.length === 1 && (
        <button type="button" className="fs-race__solo" onClick={() => onOpenEntry(top[0])}>
          <img src={top[0].artwork || randomRapper} alt="" onError={onImgError}
            className={isArtist ? 'is-round' : ''} data-morph={`${isArtist ? 'artist' : 'song'}:${top[0].id}`} />
          <span className="fs-race__solo-text">
            <span className="fs-race__kicker">{live ? 'Leading today' : 'Yesterday’s #1'}</span>
            <span className="fs-race__solo-title">{top[0].name}</span>
            {!isArtist && <span className="fs-race__solo-sub">{top[0].artistName}</span>}
          </span>
        </button>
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

      {scored.length >= 3 && (
        <ol className="fs-race__list">
          {top.map((e, i) => (
            <li key={e.id}>
              <button type="button" className="fs-race__row" onClick={() => onOpenEntry(e)}>
                <span className="fs-rank">{i + 1}</span>
                <img src={e.artwork || randomRapper} alt="" loading="lazy" onError={onImgError} className={isArtist ? 'is-round' : ''} />
                <span className="fs-race__body">
                  <span className="fs-race__line">
                    <span className="fs-race__name">{e.name}</span>
                    <span className="fs-race__share">{total ? Math.round((e.points / total) * 100) : 0}%</span>
                  </span>
                  <span className="fs-race__sub">{sub(e)}</span>
                  <span className="fs-race__bar" aria-hidden="true">
                    <span style={{ width: `${Math.max(4, (e.points / lead) * 100)}%` }} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {live && (
        <p className="fs-race__day">
          {isGuest ? (
            <><b>Sign up to vote:</b> one song and one artist a day in {placeName}.</>
          ) : (
            <>
              <b>{votesLeft === 0 ? 'Both votes used today' : `${votesLeft} of 2 votes left today`}</b>
              {score != null && <> &middot; {formatCount(score)} points</>}
              {level != null && <> &middot; level {level}</>}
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
          <span className="fs-race__voted">You voted for {isArtist ? 'an artist' : 'a song'} today</span>
        )}
        {scored.length > 0 && <button type="button" className="fs-btn" onClick={onStandings}>Standings</button>}
      </div>
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  MOVING TODAY (trending + movers in one list)
// ═════════════════════════════════════════════════════════════════════════════
export const MovingToday = ({ placeName, items, movementFor, onPlayAll, onPlay, onOpen, onMenu, menuSongId }) => {
  if (!items.length) return null;
  return (
    <section className="fs-section fs-moving" aria-labelledby="fs-moving-title">
      <SectionHead
        id="fs-moving-title"
        title="Moving today"
        sub={`Most played in ${placeName} since midnight`}
        action={<button type="button" className="fs-btn fs-btn--small" onClick={onPlayAll}><PlayGlyph size={12} />Play all</button>}
      />
      <ol className="fs-list">
        {items.map((item, i) => {
          const move = movementFor(item.id);
          return (
            <li key={item.id} className="fs-list__row">
              <button type="button" className="fs-list__play" onClick={(e) => onPlay(e, item)} aria-label={`Play ${item.title}`}>
                <span className="fs-rank">{i + 1}</span>
                <img src={item.artworkUrl || randomRapper} alt="" loading="lazy" onError={onImgError} />
              </button>
              <button type="button" className="fs-list__text" onClick={() => onOpen(item)}>
                <span className="fs-list__title">{item.title}</span>
                <span className="fs-list__sub">{item.artist}</span>
              </button>
              {move && <RankMove movement={move.movement} isNew={move.isNew} className="fs-list__move" />}
              {onMenu && (
                <button type="button" className="fs-icon" aria-label={`More options for ${item.title}`} aria-haspopup="menu"
                  aria-expanded={menuSongId === item.id} onClick={(e) => onMenu(e, item)}>
                  <Kebab />
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  NEW IN [PLACE] (out this week + what drops next)
// ═════════════════════════════════════════════════════════════════════════════
export const NewShelf = ({ placeName, released, upcoming, onOpen, onPlay }) => {
  if (!released.length && !upcoming.length) return null;
  return (
    <section className="fs-section" aria-labelledby="fs-new-title">
      <SectionHead id="fs-new-title" title={`New in ${placeName}`}
        sub={upcoming.length ? 'Out this week, and what drops next' : 'Out this week'} />
      <div className="fs-shelf">
        {released.map((item) => (
          <div key={item.id} className="fs-tile">
            <div className="fs-tile__art">
              <button type="button" className="fs-tile__open" onClick={() => onOpen(item)} aria-label={`Open ${item.title}`}>
                <img src={item.artworkUrl || randomRapper} alt="" loading="lazy" onError={onImgError} />
              </button>
              <span className="fs-tag">{outLabel(item.createdAt)}</span>
              <button type="button" className="fs-tile__play" onClick={(e) => onPlay(e, item)} aria-label={`Play ${item.title}`}><PlayGlyph /></button>
            </div>
            <p className="fs-tile__title">{item.title}</p>
            <p className="fs-tile__sub">{item.artist}</p>
          </div>
        ))}
        {upcoming.map((item) => (
          <div key={item.songId} className="fs-tile is-soon">
            <div className="fs-tile__art">
              <img src={buildUrl(item.artworkUrl) || randomRapper} alt="" loading="lazy" onError={onImgError} />
              <span className="fs-tag fs-tag--soon">
                {item.scheduledReleaseAt ? `Drops ${weekday(item.scheduledReleaseAt)}` : 'Soon'}
              </span>
            </div>
            <p className="fs-tile__title">{item.title}</p>
            <p className="fs-tile__sub">{nameOf(item.artist) || 'Unknown'}</p>
          </div>
        ))}
      </div>
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  THIS WEEK'S WINNERS (two tiles: Play + Award card kept)
// ═════════════════════════════════════════════════════════════════════════════
export const WinnerTiles = ({ placeName, song, artist, onSong, onArtist, onPlay, onAward, onSeeAll }) => {
  if (!song && !artist) return null;
  const range = weekRange(song?.awardDate || artist?.awardDate);
  return (
    <section className="fs-section fs-winners" aria-labelledby="fs-win-title">
      <SectionHead
        id="fs-win-title"
        title={"This week\u2019s winners"}
        sub={`${range ? `${range} · ` : ''}decided by ${placeName}’s votes`}
        action={<button type="button" className="fs-link" onClick={onSeeAll}>See all</button>}
      />
      <div className="fs-winners__grid">
        {song && (
          <article className="fs-win">
            <div className="fs-win__art">
              <button type="button" className="fs-win__open" onClick={() => onSong(song.songId)} aria-label={`Open ${song.title}`}>
                <img src={song.artworkUrl || randomRapper} alt="" onError={onImgError} data-morph={`song:${song.songId}`} />
              </button>
              <button type="button" className="fs-win__play" onClick={() => onPlay(song)} aria-label={`Play ${song.title}`}><PlayGlyph size={16} /></button>
            </div>
            <span className="fs-win__kind"><Crown />Song</span>
            <button type="button" className="fs-win__name" onClick={() => onSong(song.songId)}>{song.title}</button>
            <span className="fs-win__sub">{song.artistName}</span>
            {song.awardId && <button type="button" className="fs-btn fs-btn--small fs-win__award" onClick={() => onAward(song.awardId)}>Award card</button>}
          </article>
        )}
        {artist && (
          <article className="fs-win">
            <div className="fs-win__art">
              <button type="button" className="fs-win__open is-round" onClick={() => onArtist(artist.userId)} aria-label={`Open ${nameOf(artist)}`}>
                <img src={artist.photoUrl || randomRapper} alt="" onError={onImgError} data-morph={`artist:${artist.userId}`} />
              </button>
            </div>
            <span className="fs-win__kind"><Crown />Artist</span>
            <button type="button" className="fs-win__name" onClick={() => onArtist(artist.userId)}>{nameOf(artist)}</button>
            <span className="fs-win__sub">{artist.votesCount > 0 ? `${formatCount(artist.votesCount)} vote${artist.votesCount === 1 ? '' : 's'}` : 'Artist of the Week'}</span>
            {artist.awardId && <button type="button" className="fs-btn fs-btn--small fs-win__award" onClick={() => onAward(artist.awardId)}>Award card</button>}
          </article>
        )}
      </div>
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  THIS WEEK'S CHART (artists / songs, top five, play buttons kept)
// ═════════════════════════════════════════════════════════════════════════════
export const WeekChart = ({ type, onType, entries, loading, onOpen, onPlay, onFull }) => (
  <section className="fs-section fs-chart" aria-labelledby="fs-chart-title">
    <SectionHead id="fs-chart-title" title={"This week\u2019s chart"}
      action={<button type="button" className="fs-link" onClick={onFull}>Full chart</button>} />
    <div className="fs-chips fs-chart__chips" role="group" aria-label="Chart">
      <button type="button" className={`fs-chip${type === 'artist' ? ' is-on' : ''}`} aria-pressed={type === 'artist'} onClick={() => onType('artist')}>Artists</button>
      <button type="button" className={`fs-chip${type === 'song' ? ' is-on' : ''}`} aria-pressed={type === 'song'} onClick={() => onType('song')}>Songs</button>
    </div>
    {loading && <p className="fs-chart__note">Loading the chart&hellip;</p>}
    {!loading && entries.length === 0 && <p className="fs-chart__note">Nothing has scored yet this week.</p>}
    {!loading && entries.length > 0 && (
      <ol className="fs-list">
        {entries.map((e) => (
          <li key={e.id} className="fs-list__row fs-list__row--line">
            <button type="button" className="fs-list__text fs-list__text--wide" onClick={() => onOpen(e)}>
              <span className="fs-rank">{e.rank}</span>
              <img src={e.artwork || randomRapper} alt="" loading="lazy" onError={onImgError} className={type === 'artist' ? 'is-round is-small' : 'is-small'} />
              <span className="fs-list__stack">
                <span className="fs-list__title">{e.name}</span>
                {type === 'song' && e.artistName && <span className="fs-list__sub">{e.artistName}</span>}
              </span>
            </button>
            <span className="fs-list__pts">{formatCount(e.points)} pts</span>
            <button type="button" className="fs-icon fs-icon--play" aria-label={`Play ${e.name}`} onClick={(ev) => onPlay(ev, e)}><PlayGlyph /></button>
          </li>
        ))}
      </ol>
    )}
  </section>
);

// ═════════════════════════════════════════════════════════════════════════════
//  PLAYLISTS RISING
// ═════════════════════════════════════════════════════════════════════════════
const PlaylistCover = ({ playlist }) => {
  const cover = playlist.coverImageUrl ? buildUrl(playlist.coverImageUrl) : null;
  const mosaic = (playlist.firstFourArtworks || []).filter(Boolean).slice(0, 4);
  if (cover) return <img src={cover} alt="" loading="lazy" onError={onImgError} />;
  if (mosaic.length >= 4) {
    return (
      <span className="fs-mosaic">
        {mosaic.map((art, i) => <img key={i} src={buildUrl(art)} alt="" loading="lazy" onError={onImgError} />)}
      </span>
    );
  }
  return <img src={buildUrl(mosaic[0]) || randomRapper} alt="" loading="lazy" onError={onImgError} />;
};

export const PlaylistShelf = ({ playlists, onOpen }) => {
  if (!playlists.length) return null;
  return (
    <section className="fs-section" aria-labelledby="fs-pl-title">
      <SectionHead id="fs-pl-title" title="Playlists rising" />
      <div className="fs-shelf">
        {playlists.map((p) => (
          <button key={p.playlistId} type="button" className="fs-tile fs-tile--button" onClick={() => onOpen(p)}>
            <span className="fs-tile__art" data-morph={`playlist:${p.playlistId}`}><PlaylistCover playlist={p} /></span>
            <span className="fs-tile__title">{p.name}</span>
            <span className="fs-tile__sub">
              {p.type === 'official' ? 'by Unis' : p.creatorName ? `by ${p.creatorName}` : `${formatCount(p.followerCount || 0)} followers`}
            </span>
          </button>
        ))}
      </div>
    </section>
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

export const FollowingStream = ({ drops, isGuest, likedIds, onSignUp, onPlay, onOpen, onArtist, onLike, onAdd, onFind, children }) => {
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
            {g.posts.map((d) => {
              const liked = likedIds.has(d.id);
              return (
                <article key={d.id} className="fs-post">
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
                    <button type="button" className="fs-post__art" onClick={() => onOpen(d)} aria-label={`Open ${d.title}`}>
                      <img src={d.artworkUrl || randomRapper} alt="" loading="lazy" onError={onImgError} data-morph={`song:${d.id}`} />
                    </button>
                    <div className="fs-post__text">
                      <button type="button" className="fs-post__title" onClick={() => onOpen(d)}>{d.title}</button>
                      <span className="fs-post__meta">{['Song', mmss(d.duration)].filter(Boolean).join(' · ')}</span>
                      <div className="fs-post__actions">
                        <button type="button" className="fs-round fs-round--solid" onClick={(e) => onPlay(e, d)} aria-label={`Play ${d.title}`}><PlayGlyph size={16} /></button>
                        <button type="button" className={`fs-round${liked ? ' is-on' : ''}`} onClick={() => onLike(d)} aria-pressed={liked} aria-label={liked ? `Unlike ${d.title}` : `Like ${d.title}`}><Heart filled={liked} /></button>
                        <button type="button" className="fs-round" onClick={(e) => onAdd(e, d)} aria-label={`Save ${d.title} to a playlist`}><Plus /></button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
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
//  THE END OF A FEED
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

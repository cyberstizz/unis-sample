// ─────────────────────────────────────────────────────────────────────────────
// feedSections: the Feed's sections.
//
// Dec 2026, the "Music first" redesign (canvas "Unis Home and Feed, music
// first"). The shared pieces (covers, ▶, shelves, cards) are in
// components/musicKit.jsx; the race is components/PaintWall.jsx.
//
//   • The race opens the page edge to edge, as paint. Nothing is boxed.
//   • The race is never empty: before today's first point it's the last
//     finished race, dry. With one song in it, that song shares the view with
//     the artist who made it, unpainted (utils/raceView.js has the rules).
//   • One tap rule everywhere: a cover or title opens the item, ▶ plays it,
//     ⋮ (or a long-press or right-click) opens the shared song menu.
//   • The song that's playing is marked in every list (equalizer + title).
//   • Loading draws the page's own shapes in the theme colour, and a section
//     with nothing in it hides itself. Nothing here ever shows demo content.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef, useState } from 'react';
import PaintWall from './components/PaintWall';
import RaceDuo, { ArtistPanel, SongPanel } from './components/RaceDuo';
import RecordCard from './components/RecordCard';
import {
  CheckGlyph, Eq, Head, MoreBtn, Picture, PlayBtn, PlayGlyph, PauseGlyph, PlaylistCard, Shelf, SongCard, VoteGlyph,
} from './components/musicKit';
import { useArtistSong, useRaceArtist } from './hooks/useRacePartner';
import { raceView } from './utils/raceView';
import { songLength } from './utils/musicFacts';
import { awardPeriod } from './utils/awardText';
import { describeBoard, formatCount } from './utils/standings';
import { buildUrl } from './utils/buildUrl';
import { nameOf } from './utils/displayName';
import { useSongMenuGestures } from './SongMenu';
import './feedSections.scss';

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

// ─── Loading (the page's own shapes, in the theme colour) ───────────────────
const WallSkeleton = () => (
  <div className="fs-wall-sk" aria-hidden="true"><span className="mk-sk" /><span className="mk-sk" /><span className="mk-sk" /></div>
);

/** The whole place tab while its first lists load. */
export const FeedSkeleton = () => (
  <div role="status" aria-label="Loading the feed">
    <WallSkeleton />
    <div className="mk-sec">
      <div className="mk-head"><span className="mk-sk fs-sk--title" /></div>
      <Shelf as="div" count={5} cols={5} card={172}>
        {Array.from({ length: 5 }, (_, i) => <span key={i} className="mk-sk fs-sk--cover" />)}
      </Shelf>
    </div>
  </div>
);

// ═════════════════════════════════════════════════════════════════════════════
//  THE HEADLINE IS THE TABS: "Tonight in Uptown Harlem ▾ · Following"
//  The ▾ picks the place, which changes the whole feed.
// ═════════════════════════════════════════════════════════════════════════════
export const FeedHeadline = ({ tab, onTab, placeName, places, placeId, onPlaceChange, newCount }) => {
  const picker = useRef(null);
  const hour = new Date().getHours();
  const when = hour >= 17 || hour < 4 ? 'Tonight in' : 'Today in';
  const onPlace = tab === 'place';
  // Tapping the place you're already on opens the picker, the same as ▾.
  const pressPlace = () => {
    if (!onPlace) { onTab('place'); return; }
    picker.current?.focus();
    try { picker.current?.showPicker?.(); } catch { /* the ▾ still opens it */ }
  };
  return (
    <header className="fs-top">
      <h1 className="fs-when">
        {onPlace ? <>{when} <span className="mk-sr">{placeName}</span></> : <>From artists you follow</>}
      </h1>
      <div className="fs-heads">
        <div className="fs-tabs" role="tablist" aria-label="Feed">
          <button type="button" role="tab" id="fs-tab-place" aria-selected={onPlace} aria-controls="fs-panel"
            className={`fs-tab fs-tab--place${onPlace ? ' is-on' : ''}`} onClick={pressPlace}>
            {placeName}
          </button>
          <button type="button" role="tab" id="fs-tab-following" aria-selected={!onPlace} aria-controls="fs-panel"
            className={`fs-tab fs-tab--following${onPlace ? '' : ' is-on'}`} onClick={() => onTab('following')}>
            Following
            {newCount > 0 && <span className="fs-tab__new" role="img" aria-label={`${newCount} new`} />}
          </button>
        </div>
        {onPlace && (
          <span className="fs-pick">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9.5l6 6 6-6" /></svg>
            <select ref={picker} aria-label="Neighborhood" value={placeId || ''} onChange={(e) => onPlaceChange(e.target.value)}>
              {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </span>
        )}
      </div>
    </header>
  );
};

// ─── Songs | Artists, in one order everywhere on the page ───
const KindSwitch = ({ value, onChange, label, className = '' }) => (
  <div className={`fs-seg ${className}`.trim()} role="group" aria-label={label}>
    <button type="button" aria-pressed={value === 'song'} onClick={() => onChange('song')}>Songs</button>
    <button type="button" aria-pressed={value === 'artist'} onClick={() => onChange('artist')}>Artists</button>
  </div>
);

// ═════════════════════════════════════════════════════════════════════════════
//  TODAY'S RACE (songs and artists, plus your day)
//    two or three  → the painted wall, sized by points; dry once it's final
//    one           → that song and the artist who made it, no paint, no %
//    none yet      → the last finished race, dry
// ═════════════════════════════════════════════════════════════════════════════
const plural = (n, word) => `${formatCount(n)} ${word}${n === 1 ? '' : 's'}`;

/** One entry in the race: it and its other half. */
const SoloRace = ({ entry, isArtist, live, nowId, isPlaying, onOpenSong, onOpenArtist, onPlay, onSongMenu }) => {
  const artistId = isArtist ? entry.id : entry.artistId;
  const artistName = isArtist ? entry.name : entry.artistName;
  const artist = useRaceArtist(artistId, artistName);
  const theirs = useArtistSong(isArtist ? artistId : null, artistName);
  const song = isArtist ? theirs : entry;
  const leading = live ? 'Leading today' : 'Yesterday’s #1';

  const songHalf = song && (
    <SongPanel
      key="song"
      entry={song}
      song={entrySong(song)}
      tag={isArtist ? 'Their song' : leading}
      live={live && !isArtist}
      isNow={nowId != null && nowId === song.id}
      playing={isPlaying}
      onOpen={() => onOpenSong(song.id)}
      onPlay={onPlay}
      onMenu={onSongMenu}
    />
  );
  const artistHalf = artist && (
    <ArtistPanel
      key="artist"
      artist={{ ...artist, photo: artist.photo || (isArtist ? entry.artwork : null) }}
      tag={isArtist ? leading : 'Made by'}
      live={live && isArtist}
      onOpen={() => onOpenArtist(artist.id)}
    />
  );
  return isArtist ? <RaceDuo first={artistHalf} second={songHalf} /> : <RaceDuo first={songHalf} second={artistHalf} />;
};

export const RaceCard = ({
  placeName, category, onCategory, board, failed = false, onRetry, votedSong, votedArtist, myVote,
  isGuest, score, onVote, onOpenSong, onOpenArtist, onPlay, onStandings, nowId, isPlaying, onSongMenu,
}) => {
  const now = useNow();
  const isArtist = category === 'artist';
  const { mode, live, entries, shares, weights } = raceView(board);
  const clock = raceClock(live ? board?.closesAt : null, now);
  const votedHere = isArtist ? votedArtist : votedSong;
  const votesLeft = 2 - (votedSong ? 1 : 0) - (votedArtist ? 1 : 0);
  const status = live ? null : describeBoard(board);                  // "Yesterday's final", or still open somewhere west
  const finalTitle = status ? (status.tone === 'final' ? status.title : 'Yesterday') : '';
  const elsewhere = board?.place && board.place.name !== placeName ? board.place.name : null;
  const today = live ? ' today' : '';
  const subOf = (e) => {
    if (!isArtist) return e.artistName;
    if (e.votes > 0) return plural(e.votes, 'vote') + today;
    if (e.points > 0) return plural(e.points, 'point') + today;
    return e.homeJurisdictionName || '';
  };

  return (
    <section className="fs-race" aria-label={`Today's ${isArtist ? 'artist' : 'song'} race in ${placeName}`}>
      <div className="fs-race__view">
        {!board && !failed && <WallSkeleton />}

        {mode === 'race' && (
          <PaintWall
            key={category}
            entries={entries}
            weights={weights}
            shares={shares}
            kind={category}
            dry={!live}
            label={`${live ? 'The race right now' : finalTitle}: ${entries.map((e, i) => `${e.name}${shares?.[i] != null ? ` ${shares[i]} percent` : ''}`).join(', ')}`}
            subOf={subOf}
            songOf={isArtist ? undefined : entrySong}
            nowId={nowId}
            isPlaying={isPlaying}
            onOpen={(e) => (isArtist ? onOpenArtist(e.id) : onOpenSong(e.id))}
            onPlay={onPlay}
            onMenu={onSongMenu}
          />
        )}

        {mode === 'solo' && (
          <SoloRace key={`${category}-${entries[0].id}`} entry={entries[0]} isArtist={isArtist} live={live} nowId={nowId} isPlaying={isPlaying}
            onOpenSong={onOpenSong} onOpenArtist={onOpenArtist} onPlay={onPlay} onSongMenu={onSongMenu} />
        )}

        {/* Only before Harlem's very first upload, or when the race can't load. */}
        {board && mode === 'none' && (
          <div className="fs-race__blank"><p>The first {isArtist ? 'artist' : 'song'} in <em>{board.place?.name || placeName}</em> opens the race.</p></div>
        )}
        {failed && !board && (
          <div className="fs-race__blank" role="alert">
            <p>Today&rsquo;s race couldn&rsquo;t load.</p>
            <button type="button" className="mk-pill mk-pill--white" onClick={onRetry}>Try again</button>
          </div>
        )}

        <div className="fs-race__over">
          <KindSwitch value={category} onChange={onCategory} label="Race" />
          {board && (
            <span className="fs-race__clock">
              {live ? <><Eq />{clock.hours}h {clock.minutes}m left</> : finalTitle}
            </span>
          )}
        </div>
      </div>

      <div className="fs-race__under">
        {(!live || elsewhere) && mode !== 'none' && (
          <p className="fs-race__say">
            {elsewhere && <>{placeName} has no {isArtist ? 'artists' : 'songs'} yet, so this is {elsewhere}&rsquo;s race. </>}
            {status && status.tone !== 'final' && <>{status.title}. </>}
            {!live && <>Today&rsquo;s race starts with the first play, like or vote.</>}
          </p>
        )}
        <div className="fs-race__actions">
          {votedHere ? (
            <span className="fs-voted">
              {myVote?.image
                ? <Picture src={myVote.image} className={isArtist ? 'is-round' : ''} />
                : <span className="fs-voted__check"><CheckGlyph /></span>}
              {myVote?.name
                ? <span className="fs-voted__words has-name"><b>Your vote</b><span className="mk-cut">{myVote.name}</span></span>
                : <span className="fs-voted__words"><b>You voted for {isArtist ? 'an artist' : 'a song'} today</b></span>}
            </span>
          ) : (
            <button type="button" className="mk-pill mk-pill--vote" onClick={onVote}>
              <VoteGlyph />{isArtist ? 'Vote for an artist' : 'Vote for a song'}
            </button>
          )}
          <button type="button" className="mk-pill mk-pill--line fs-race__standings" onClick={onStandings}>Standings</button>
        </div>
        <p className="fs-race__day">
          {isGuest ? (
            <span><b>Sign up to vote:</b> one song and one artist a day in {placeName}.</span>
          ) : (
            <>
              <span>{votesLeft === 0 ? <b>Both votes used today</b> : <><b>{votesLeft} of 2</b> votes left today</>}</span>
              {score != null && <span>Your score <b>{formatCount(score)}</b></span>}
            </>
          )}
        </p>
      </div>
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  MOVING TODAY (most played since midnight; before the first plays of the
//  day, yesterday's most played, said plainly). The covers stand on one line,
//  the most played tallest. One song isn't a list, so one song doesn't show.
// ═════════════════════════════════════════════════════════════════════════════
const STEP = [216, 178, 148, 126, 112];        // each place's cover on a phone, in px
const GROW = [300, 244, 202, 168, 142];        // and its part of the row on a wide screen

const Mover = ({ item, rank, isNow, playing, onOpen, onPlay, onSongMenu, menuOpen }) => {
  const gestures = useSongMenuGestures(item, onSongMenu);
  return (
    <li className={`fs-mover${isNow ? ' is-now' : ''}`} style={{ '--step': `${STEP[rank - 1]}px`, '--grow': GROW[rank - 1] }} {...gestures}>
      <div className="fs-mover__art">
        <button type="button" className="fs-mover__open" onClick={() => onOpen(item)} aria-label={`Open ${item.title}`}>
          <Picture src={item.artworkUrl} morph={`song:${item.id}`} />
        </button>
        <PlayBtn title={item.title} isNow={isNow} playing={playing} onClick={(e) => onPlay(e, item)} className="fs-mover__play" />
      </div>
      <div className="fs-mover__cap">
        <span className="fs-mover__rank" aria-hidden="true">{rank}</span>
        <span className="fs-mover__words">
          <button type="button" className="fs-mover__title" onClick={() => onOpen(item)}>
            {isNow && <Eq on={playing} />}<span className="mk-cut">{item.title}</span>
          </button>
          <span className="fs-mover__sub mk-cut">{item.artist}</span>
        </span>
        <MoreBtn song={item} title={item.title} open={menuOpen} onMenu={onSongMenu} />
      </div>
    </li>
  );
};

export const MovingToday = ({
  placeName, mode = 'today', items, onPlayAll, onPlay, onOpen, onSongMenu, menuSongId, nowId, isPlaying,
}) => {
  if (items.length < 2) return null;
  const yesterday = mode === 'yesterday';
  return (
    <section className="mk-sec" aria-labelledby="fs-moving-title">
      <Head
        id="fs-moving-title"
        title={yesterday ? 'Yesterday’s most played' : 'Moving today'}
        sub={yesterday ? `In ${placeName}. Today’s list starts with the first play.` : `Most played in ${placeName} since midnight`}
      >
        <button type="button" className="mk-pill fs-playall" onClick={onPlayAll}><PlayGlyph size={17} />Play all</button>
      </Head>
      <ol className="fs-movers">
        {items.slice(0, STEP.length).map((item, i) => (
          <Mover key={item.id} item={item} rank={i + 1} isNow={nowId != null && nowId === item.id} playing={isPlaying}
            onOpen={onOpen} onPlay={onPlay} onSongMenu={onSongMenu} menuOpen={menuSongId === item.id} />
        ))}
      </ol>
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  NEW IN [PLACE] (what's out, then what drops next once the server has it)
// ═════════════════════════════════════════════════════════════════════════════
const SoonCard = ({ item }) => (
  <li className="mk-card fs-soon">
    <div className="mk-card__art"><Picture src={buildUrl(item.artworkUrl)} /></div>
    <div className="mk-card__cap">
      <span className="mk-card__words">
        <span className="mk-card__title"><span className="mk-cut">{item.title}</span></span>
        <span className="mk-card__sub mk-cut">{nameOf(item.artist) || 'Unknown'}</span>
        <span className="mk-card__note">{item.scheduledReleaseAt ? `Drops ${weekday(item.scheduledReleaseAt)}` : 'Soon'}</span>
      </span>
    </div>
  </li>
);

export const NewShelf = ({ placeName, released, upcoming, onOpen, onArtist, onPlay, nowId, isPlaying, onSongMenu, menuSongId }) => {
  const count = released.length + upcoming.length;
  if (!count) return null;
  return (
    <section className="mk-sec" aria-labelledby="fs-new-title">
      <Head id="fs-new-title" title={<>New in <em>{placeName}</em></>} />
      <Shelf count={count} cols={5} card={172}>
        {released.map((item) => (
          <SongCard key={item.id} song={item} note={outLabel(item.createdAt)} noteLive={daysAgo(item.createdAt) === 0}
            isNow={nowId != null && nowId === item.id} playing={isPlaying} onOpen={onOpen} onPlay={onPlay}
            onArtist={(s) => onArtist(s.artistId)} onMenu={onSongMenu} menuOpen={menuSongId === item.id} />
        ))}
        {upcoming.map((item) => <SoonCard key={item.songId} item={item} />)}
      </Shelf>
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  THIS WEEK'S WINNERS (the record cards: the card opens the song or artist,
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
  const initial = (s) => (String(s || '').trim().charAt(0).toUpperCase() || '?');
  const songNow = !!song && nowId != null && nowId === song.songId;
  return (
    <section className="fs-winners" aria-labelledby="fs-win-title">
      <Head id="fs-win-title" title={'This week’s winners'} sub={`${range ? `${range}, ` : ''}decided by ${placeName}’s votes`} action="See all" onAction={onSeeAll} />
      <ul className="fs-foils">
        {song && (
          <WinnerSongItem song={song} onSongMenu={onSongMenu}>
            <RecordCard
              type="song"
              finish="rainbow"
              award="Song of the Week"
              art={song.artworkUrl || undefined}
              initial={initial(song.title)}
              name={song.title}
              line={song.artistName}
              to={`/song/${song.songId}`}
              label={`Song of the Week: ${song.title} by ${song.artistName}. Open the song.`}
            />
            <div className="fs-foil__actions">
              <button type="button" className="mk-pill fs-foil__play" onClick={() => onPlay(song)}
                aria-label={songNow && isPlaying ? `Pause ${song.title}` : `Play ${song.title}`}>
                {songNow && isPlaying ? <><PauseGlyph size={17} />Pause</> : <><PlayGlyph size={17} />Play</>}
              </button>
              {song.awardId && <button type="button" className="mk-link fs-foil__award" onClick={() => onAward(song.awardId)}>See the award</button>}
            </div>
          </WinnerSongItem>
        )}
        {artist && (
          <li className="fs-foil">
            <RecordCard
              finish="rainbow"
              award="Artist of the Week"
              art={artist.photoUrl || undefined}
              initial={initial(nameOf(artist))}
              name={nameOf(artist)}
              line={artist.votesCount > 0 ? plural(artist.votesCount, 'vote') : awardPeriod('weekly', artist.awardDate)}
              to={`/artist/${artist.userId}`}
              label={`Artist of the Week: ${nameOf(artist)}. Open their page.`}
            />
            <div className="fs-foil__actions">
              <button type="button" className="mk-pill fs-foil__play" onClick={() => onPlayArtist(artist)}
                aria-label={`Play ${nameOf(artist)}’s featured song`}>
                <PlayGlyph size={17} />Play
              </button>
              {artist.awardId && <button type="button" className="mk-link fs-foil__award" onClick={() => onAward(artist.awardId)}>See the award</button>}
            </div>
          </li>
        )}
      </ul>
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  THIS WEEK'S CHART (songs / artists, top five). Each row is a stroke painted
//  with its own cover, as long as its points against #1's, the same paint as
//  the neighborhood page's chart. Until this week's first point it's last
//  week's final, and the heading says so.
// ═════════════════════════════════════════════════════════════════════════════
const ChartRow = ({ entry: e, rank, best, isArtist, isNow, playing, onOpen, onPlay, onSongMenu, menuOpen }) => {
  const song = isArtist ? null : entrySong(e);
  const gestures = useSongMenuGestures(song, song ? onSongMenu : null);
  const sub = isArtist ? e.homeJurisdictionName : e.artistName;
  return (
    <li
      className={`fs-stroke${rank <= 3 ? ' is-top' : ''}${isNow ? ' is-now' : ''}`}
      style={{ '--reach': best > 0 ? (e.points / best).toFixed(4) : 0, '--art': e.artwork ? `url("${e.artwork}")` : 'none' }}
      {...gestures}
    >
      <span className="fs-stroke__rank" aria-hidden="true">{isNow ? <Eq on={playing} /> : rank}</span>
      <span className="fs-stroke__lane">
        <span className="fs-stroke__paint" aria-hidden="true" />
        <button type="button" className="fs-stroke__open" onClick={() => onOpen(e)} aria-label={`${rank}. ${e.name}${sub ? `, ${sub}` : ''}${e.points > 0 ? `, ${plural(e.points, 'point')}` : ''}`}>
          <Picture src={e.artwork} morph={`${isArtist ? 'artist' : 'song'}:${e.id}`} initial={isArtist ? e.name : undefined} className={isArtist ? 'is-round' : ''} />
          <span className="fs-stroke__words">
            <span className="fs-stroke__name mk-cut">{e.name}</span>
            {sub && <span className="fs-stroke__sub mk-cut">{sub}</span>}
          </span>
        </button>
      </span>
      {/* No number on an entry without points: it's listed, not scored. */}
      <span className="fs-stroke__pts">{e.points > 0 ? formatCount(e.points) : ''}</span>
      <PlayBtn size={36} title={e.name} isNow={isNow} playing={playing} onClick={(ev) => onPlay(ev, e)} />
      <MoreBtn song={song} title={e.name} open={menuOpen} onMenu={song ? onSongMenu : null} className="fs-stroke__more" />
    </li>
  );
};

export const WeekChart = ({ type, onType, board, loading, onOpen, onPlay, onFull, nowId, isPlaying, onSongMenu, menuSongId }) => {
  const isArtist = type === 'artist';
  const entries = (board?.entries || []).slice(0, 5);
  const live = (board?.state || 'LIVE') === 'LIVE';
  const best = Math.max(0, ...entries.map((e) => e.points || 0));
  return (
    <section className="fs-chart" aria-labelledby="fs-chart-title">
      <Head id="fs-chart-title" title={loading || live ? 'This week’s chart' : 'Last week’s chart'} action="Full chart" onAction={onFull} />
      <KindSwitch value={type} onChange={onType} label="Chart" className="fs-chart__seg" />
      {loading && <div className="fs-strokes" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="mk-sk fs-sk--row" />)}</div>}
      {!loading && entries.length > 0 && (
        <ol className="fs-strokes">
          {entries.map((e, i) => (
            <ChartRow key={e.id} entry={e} rank={i + 1} best={best} isArtist={isArtist} isNow={!isArtist && nowId != null && nowId === e.id} playing={isPlaying}
              onOpen={onOpen} onPlay={onPlay} onSongMenu={onSongMenu} menuOpen={!isArtist && menuSongId === e.id} />
          ))}
        </ol>
      )}
      {!loading && entries.length === 0 && <p className="fs-chart__note">No {isArtist ? 'artists' : 'songs'} to rank here yet.</p>}
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  PLAYLISTS RISING
// ═════════════════════════════════════════════════════════════════════════════
export const PlaylistShelf = ({ playlists, onOpen, onPlay, busyId }) => {
  if (!playlists.length) return null;
  const by = (p) => (p.type === 'official' ? 'by Unis' : p.creatorName ? `by ${p.creatorName}` : plural(p.followerCount || 0, 'follower'));
  return (
    <section className="mk-sec" aria-labelledby="fs-pl-title">
      <Head id="fs-pl-title" title="Playlists rising" />
      <Shelf count={playlists.length} cols={6} min={4} card={172}>
        {playlists.map((p) => <PlaylistCard key={p.playlistId} playlist={p} by={by(p)} onOpen={onOpen} onPlay={onPlay} busy={busyId === p.playlistId} />)}
      </Shelf>
    </section>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
//  FOLLOWING (newest first, grouped by day, nothing slipped in). Today's drops
//  get their cover full size; older ones are compact.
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

const Heart = ({ filled }) => (
  <svg viewBox="0 0 24 24" width="25" height="25" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20.5S4.5 15.8 3 11.2C1.9 7.6 4.2 4.8 7.2 4.8c2 0 3.7 1.1 4.8 2.9 1.1-1.8 2.8-2.9 4.8-2.9 3 0 5.3 2.8 4.2 6.4-1.5 4.6-9 9.3-9 9.3z" />
  </svg>
);
const Plus = () => (
  <svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
);

const FollowPost = ({ d, big, liked, isNow, playing, onPlay, onOpen, onArtist, onLike, onAdd, onSongMenu, menuOpen }) => {
  const gestures = useSongMenuGestures(d, onSongMenu);
  const ago = shortAgo(d.createdAt);
  const length = songLength(d.duration);
  const actions = (
    <div className="fs-post__actions">
      <button type="button" className={`fs-post__act${liked ? ' is-on' : ''}`} onClick={() => onLike(d)} aria-pressed={liked}
        aria-label={liked ? `Unlike ${d.title}` : `Like ${d.title}`}><Heart filled={liked} /></button>
      <button type="button" className="fs-post__act" onClick={(e) => onAdd(e, d)} aria-label={`Save ${d.title} to a playlist`}><Plus /></button>
      <MoreBtn song={d} title={d.title} open={menuOpen} onMenu={onSongMenu} className="fs-post__more" />
    </div>
  );
  const cover = (
    <button type="button" className="fs-post__art" onClick={() => onOpen(d)} tabIndex={-1} aria-hidden="true">
      <Picture src={d.artworkUrl} morph={`song:${d.id}`} />
    </button>
  );
  const title = (
    <button type="button" className="fs-post__title" onClick={() => onOpen(d)}>{isNow && <Eq on={playing} />}{d.title}</button>
  );
  const play = <PlayBtn size={big ? 54 : 48} title={d.title} isNow={isNow} playing={playing} onClick={(e) => onPlay(e, d)} />;

  if (big) {
    return (
      <article className={`fs-post${isNow ? ' is-now' : ''}`} {...gestures}>
        <div className="fs-post__who">
          <button type="button" className="fs-post__face" onClick={() => onArtist(d.artistId)} aria-label={`Open ${d.artist}`}>
            <Picture src={d.artistPhoto} initial={d.artist} className="is-round" />
          </button>
          <span className="fs-post__line">
            <button type="button" className="fs-post__artist mk-cut" onClick={() => onArtist(d.artistId)}>{d.artist}</button>
            <span className="fs-post__when">Dropped a song {ago === 'now' ? 'just now' : `${ago} ago`}</span>
          </span>
        </div>
        {cover}
        <div className="fs-post__foot">
          <span className="fs-post__words">{title}<span className="fs-post__meta">{['Song', length].filter(Boolean).join(', ')}</span></span>
          {actions}
          {play}
        </div>
      </article>
    );
  }
  return (
    <article className={`fs-post fs-post--small${isNow ? ' is-now' : ''}`} {...gestures}>
      {cover}
      <div className="fs-post__words">
        <button type="button" className="fs-post__artist mk-cut" onClick={() => onArtist(d.artistId)} aria-label={`Open ${d.artist}`}>{d.artist}</button>
        {title}
        <span className="fs-post__meta">{[`${ago} ago`, length].filter(Boolean).join(', ')}</span>
        {actions}
      </div>
      {play}
    </article>
  );
};

export const FollowingStream = ({
  drops, isGuest, likedIds, onSignUp, onPlay, onOpen, onArtist, onLike, onAdd, onFind, nowId, isPlaying, children,
  onSongMenu, menuSongId,
}) => {
  if (isGuest) {
    return (
      <FeedEnd
        title="Follow artists to see their new music here"
        text="New songs from everyone you follow, newest first."
        actions={[{ label: 'Sign up free', onClick: onSignUp, main: true }]}
      />
    );
  }
  return (
    <>
      {children}
      {groupByDay(drops).map((g) => {
        const big = g.label === 'Today';
        return (
          <section key={g.label} className="mk-sec" aria-label={g.label}>
            <Head title={g.label} />
            <div className={`fs-posts${big ? '' : ' fs-posts--small'}`}>
              {g.posts.map((d) => (
                <FollowPost
                  key={d.id}
                  d={d}
                  big={big}
                  liked={likedIds.has(d.id)}
                  isNow={nowId != null && nowId === d.id}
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
        );
      })}
      <FeedEnd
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
export function FeedEnd({ title, text, actions = [] }) {
  return (
    <div className="fs-end">
      <p className="fs-end__title">{title}</p>
      {text && <p className="fs-end__text">{text}</p>}
      {actions.length > 0 && (
        <div className="fs-end__actions">
          {actions.map((a) => (
            <button key={a.label} type="button" className={`mk-pill${a.main ? ' mk-pill--white' : ''}`} onClick={a.onClick}>{a.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

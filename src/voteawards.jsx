// src/voteawards.jsx
// ─────────────────────────────────────────────────────────────
// The Vote tab: "The Bill" (Master Craftsmanship, Dec 18 2026).
//
//   • Your ballot is six tickets, one per period. Each has two stubs, artist
//     and song, for the genre on screen: an open stub is empty, a used one
//     shows your pick's face (GET /v1/vote/ballot). The server's rule is one
//     vote per artist or song, per genre, per period. Tapping a ticket opens
//     its race.
//   • The bill: the top three are posters made of their own art, and on wide
//     screens each poster's width is that nominee's share of the three's
//     points, so the art is also the scoreboard. A floor keeps a small share
//     readable (posterShares).
//   • Everyone else gets a card or a row in their own cover's colours. Covers
//     are read (hooks/useArtworkPalette) only once they're near the screen.
//     No cover: the user's theme colour, never grey.
//   • "3 votes from #1" turns the points gap into votes at this race's real
//     vote weight (INTERVAL_WEIGHTS).
//   • One tap rule: a picture or name opens the page, ▶ plays (and pauses)
//     it, ⋮ / long-press / right-click opens the song menu.
//   • The race on screen lives in the address (?type=&genre=&period=&place=),
//     so Back from an artist's page returns to the same race.
//   • Vote opens the vote sheet (votingWizard.jsx): one sheet, hold to vote.
//
// Nominees come from /v1/awards/standings (utils/standings.js), ranked by the
// same formula that decides the award. Plays are counted by the Player after
// real listening — never here.
// ─────────────────────────────────────────────────────────────
import React, { useState, useContext, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PlayerContext } from './context/playercontext';
import { useAuth } from './context/AuthContext';
import { apiCall } from './components/axiosInstance';
import { useFeedback } from './context/FeedbackContext';
import Layout from './layout';
import RankMove from './components/RankMove';
import VotingWizard from './votingWizard';
import AuthGateSheet, { useAuthGate } from './AuthGateSheet';
import SongMenu, { KebabIcon, anchorFromEvent, hasSongMenu, useSongMenuGestures } from './SongMenu';
import useArtworkPalette from './hooks/useArtworkPalette';
import { INTERVAL_WEIGHTS } from './data/helpContent';
import { GENRE_IDS, JURISDICTION_IDS, JURISDICTION_NAMES, CANONICAL_GENRES } from './utils/idMappings';
import { fetchStandings, describeBoard, playEntry, formatCount } from './utils/standings';
import { PERIODS, periodOf, normalizeBallot, reopensLabel, formatLeft, periodClosesAt } from './utils/ballot';
import './voteawards.scss';

const NOMINEE_PAGE = 48;
const POSTERS = 3;   // the bill
const FIRST = 8;     // the bill + 5 cards, then "See all"

const PLACES = [
  { key: 'uptown-harlem', label: 'Uptown Harlem' },
  { key: 'downtown-harlem', label: 'Downtown Harlem' },
  { key: 'harlem', label: 'Harlem' },
];
const placeLabel = (key) => (PLACES.find((p) => p.key === key) || PLACES[2]).label;

const TYPES = [
  { key: 'artist', label: 'Artist' },
  { key: 'song', label: 'Song' },
];

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const plural = (n, one) => `${formatCount(n)} ${one}${n === 1 ? '' : 's'}`;
const weightOf = (period) => INTERVAL_WEIGHTS.find((i) => i.key === period)?.weight || 10;
const initialsOf = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2)
  .map((w) => w.charAt(0).toUpperCase()).join('') || '?';

/** Poster widths: each one's share of the points, with a floor so it stays readable. */
const posterShares = (points) => {
  const n = points.length;
  const sum = points.reduce((a, b) => a + b, 0);
  if (n < 2 || !sum) return points.map(() => 1);
  const floor = n === 2 ? 0.34 : 0.22;
  const raw = points.map((p) => Math.max(floor, p / sum));
  const total = raw.reduce((a, b) => a + b, 0);
  return raw.map((r) => Math.round((r / total) * 1000));
};

/** Where this voter's vote counts when they vote on this board. */
const whereItCounts = (home, place, type, visitor) => {
  if (visitor) return 'You’re visiting, so your vote counts in the Unis race. Local races are decided by the people who live there.';
  if (!home) return null;
  const homeName = placeLabel(home);
  if (place === home) {
    return home === 'harlem' ? 'Your vote counts in Harlem and on Unis.' : `Your vote counts in ${homeName}, in Harlem and on Unis.`;
  }
  if (place === 'harlem') {
    return `Your vote counts in Harlem and on Unis, and in ${homeName} too when the ${type} is from there.`;
  }
  return `You’re looking at ${placeLabel(place)}. You live in ${homeName}, so a vote here counts in Harlem and on Unis.`;
};

// ── Hooks ────────────────────────────────────────────────────

/** A cover's colours as CSS variables, read once it's near the screen. */
function useTint(src) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near) return undefined;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return undefined; }
    const io = new IntersectionObserver((list) => {
      if (list.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); }
      // scrollMargin: the page sits in its own scroll box (layout.scss), which
      // rootMargin alone can't see past.
    }, { rootMargin: '300px', scrollMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  const palette = useArtworkPalette(near && src ? src : null);
  const style = palette.ready ? {
    '--va-glow': palette.glow, '--va-deep': palette.deep, '--va-rest': palette.rest1, '--va-rest2': palette.rest2,
  } : undefined;
  return [ref, style];
}

// ── Small pieces ─────────────────────────────────────────────

const CheckIcon = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Eq = ({ on }) => <span className={`va-eq ${on ? 'is-on' : ''}`} aria-hidden="true"><i /><i /><i /></span>;

/** The nominee's picture; their initials on the theme colour when there's none (or it fails). */
const Art = ({ entry, eager = false }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [entry.artwork]);
  if (!entry.artwork || failed) return <span className="va-art va-art--initials" aria-hidden="true">{initialsOf(entry.name)}</span>;
  return (
    <img
      className="va-art"
      src={entry.artwork}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
};

/** Time left, on its own timer so the page doesn't re-render with it. */
const Clock = ({ closesAt }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  return (
    <p className="va-clock">
      <span>Closes in</span>
      <b>{formatLeft(closesAt - now)}</b>
    </p>
  );
};

/** One ballot stub: empty while the vote is open, your pick's face once it's used. */
const Stub = ({ type, vote }) => {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`va-stub ${vote ? 'is-used' : ''}`}>
      <span className={`va-stub__slot va-stub__slot--${type}`}>
        {vote && (vote.nomineeArtwork && !failed
          ? <img src={vote.nomineeArtwork} alt="" onError={() => setFailed(true)} />
          : <CheckIcon size={13} />)}
      </span>
      {vote ? 'Voted' : cap(type)}
    </span>
  );
};

/**
 * One nominee. `look` is how it's drawn:
 *   poster  the bill: full-bleed art with the words on it
 *   card    #4 to #8 on wide screens (a row on phones)
 *   row     everyone after "See all", and short lists
 * The markup is the same for all three; voteawards.scss does the rest.
 */
const Nominee = ({
  entry, look, lead = false, share, rank, line, sub, won, mine, canVote,
  isNow, isPlaying, menuSong, menuOpen, onOpen, onPlay, onVote, onMenu,
}) => {
  const [ref, tint] = useTint(entry.artwork);
  const gestures = useSongMenuGestures(menuSong, onMenu);
  const pausing = isNow && isPlaying;
  const playLabel = entry.type === 'artist' ? `${entry.name}’s featured song` : entry.name;
  const Tag = look === 'poster' ? 'article' : 'li';
  return (
    <Tag
      ref={ref}
      className={`va-nom va-nom--${look} ${lead ? 'is-lead' : ''} ${mine ? 'is-mine' : ''} ${isNow ? 'is-now' : ''} ${menuSong ? 'has-menu' : ''}`}
      style={{ ...tint, ...(share ? { '--va-share': share } : null) }}
      {...(lead ? { role: 'region', 'aria-label': 'Leader' } : null)}
      {...gestures}
    >
      <div className="va-nom__art">
        <Art entry={entry} eager={look === 'poster'} />
        <button type="button" className="va-nom__open" onClick={() => onOpen(entry)} aria-label={`Open ${entry.name}`} />
        {rank != null && <span className="va-nom__rank" aria-hidden="true">{rank}</span>}
        <button
          type="button"
          className="va-nom__play"
          onClick={() => onPlay(entry)}
          aria-label={`${pausing ? 'Pause' : 'Play'} ${playLabel}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={pausing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5.5v13l11-6.5z'} />
          </svg>
        </button>
      </div>

      <div className="va-nom__body">
        {(won || mine) && (
          <p className="va-nom__tags">
            {won && <span className="va-tag va-tag--won">{won}</span>}
            {mine && <span className="va-tag"><CheckIcon size={13} />Your vote</span>}
          </p>
        )}
        <div className="va-nom__title">
          <button type="button" className="va-nom__name" onClick={() => onOpen(entry)}>{entry.name}</button>
          {isNow && <Eq on={isPlaying} />}
          {entry.points > 0 && (entry.isNew || !!entry.movement) && <RankMove movement={entry.movement} isNew={entry.isNew} />}
        </div>
        {sub && <p className="va-nom__sub">{sub}</p>}
        <p className="va-nom__pts">
          {entry.points > 0 && <span><b>{formatCount(entry.points)}</b> pts</span>}
          {line && <span className="va-nom__line">{line}</span>}
        </p>
      </div>

      {menuSong && (
        <button
          type="button"
          className={`va-nom__menu ${menuOpen ? 'is-open' : ''}`}
          aria-label={`More options for ${entry.name}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onMenu(menuSong, anchorFromEvent(e)); }}
        >
          <KebabIcon />
        </button>
      )}

      {canVote && (
        <button type="button" className="va-nom__vote" onClick={() => onVote(entry)} aria-label={`Vote for ${entry.name}`}>
          {look === 'poster' && <CheckIcon />}
          <span>Vote{lead && <i> for {entry.name}</i>}</span>
        </button>
      )}
    </Tag>
  );
};

/** The race while it loads: the final layout in quiet theme colour. */
const Skeleton = () => (
  <div role="status" aria-label="Loading the race">
    <div className="va-bill">
      {[420, 340, 240].map((s, i) => (
        <span key={s} className={`va-sk va-sk--poster ${i === 0 ? 'is-lead' : ''}`} style={{ '--va-share': s }} />
      ))}
    </div>
  </div>
);

// ── The page ─────────────────────────────────────────────────

const VoteAwards = () => {
  const navigate = useNavigate();
  const feedback = useFeedback();
  const { requestPlay, currentMedia, isPlaying, togglePlayPause } = useContext(PlayerContext) || {};
  const { user, isGuest } = useAuth();
  const { triggerGate, gateProps } = useAuthGate();
  const signedIn = !!user && !isGuest;
  const userId = signedIn ? (user.userId || user.id || null) : null;

  // ── The race on screen: the address, else the voter's own area and genre ──
  const [params, setParams] = useSearchParams();
  const voterHome = JURISDICTION_NAMES[user?.jurisdiction?.jurisdictionId] || null;
  const ownGenre = String(user?.genre?.name || '').toLowerCase();
  const fromAddress = (key, allowed, fallback) => {
    const v = params.get(key);
    return allowed.includes(v) ? v : fallback;
  };
  const place = fromAddress('place', PLACES.map((p) => p.key), voterHome || 'harlem');
  const genre = fromAddress('genre', CANONICAL_GENRES, CANONICAL_GENRES.includes(ownGenre) ? ownGenre : 'rap');
  const type = fromAddress('type', TYPES.map((t) => t.key), 'artist');
  const period = fromAddress('period', PERIODS.map((p) => p.key), 'daily');
  const showAll = params.get('all') === '1';

  // replace: switching races isn't a step Back should walk through.
  const change = useCallback((patch) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (!('all' in patch)) next.delete('all');
      Object.entries(patch).forEach(([k, v]) => next.set(k, v));
      return next;
    }, { replace: true, state: { preserveScroll: true } });
  }, [setParams]);

  const [placeMenu, setPlaceMenu] = useState(false);
  const placeMenuRef = useRef(null);

  const [board, setBoard] = useState(null);
  const [nominees, setNominees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);

  const [ballot, setBallot] = useState(null);             // normalized, or null
  const [ballotState, setBallotState] = useState('idle'); // idle | ready | error

  const [selectedNominee, setSelectedNominee] = useState(null);
  const [showWizard, setShowWizard] = useState(false);
  const [songMenu, setSongMenu] = useState(null);         // { song, anchor, key }

  // ── Loading ──────────────────────────────────────────────
  // Only the newest request may fill the page. Without this, tapping Rock and
  // then Pop could leave Rock's nominees on screen under Pop.
  const raceRef = useRef(0);

  const loadBoard = useCallback(async ({ quiet = false } = {}) => {
    raceRef.current += 1;
    const mine = raceRef.current;
    setLoadingMore(false);
    if (!quiet) {
      setLoading(true);
      setBoard(null);
      setNominees([]);
    }
    setError('');
    try {
      const b = await fetchStandings({
        type, jurisdictionId: JURISDICTION_IDS[place], genre, period, limit: NOMINEE_PAGE, offset: 0,
      });
      if (mine !== raceRef.current) return;
      setBoard(b);
      setNominees(b.entries || []);
    } catch (err) {
      if (mine !== raceRef.current) return;
      console.error('[Vote] standings failed:', { type, place, genre, period, err });
      if (!quiet) setError('We couldn’t load this race.');
    } finally {
      if (mine === raceRef.current) setLoading(false);
    }
  }, [type, place, genre, period]);

  useEffect(() => {
    loadBoard();
    return () => { raceRef.current += 1; };
  }, [loadBoard]);

  const loadBallot = useCallback(async () => {
    if (!signedIn) { setBallot(null); setBallotState('idle'); return; }
    try {
      const res = await apiCall({ method: 'get', url: '/v1/vote/ballot', useCache: false });
      setBallot(normalizeBallot(res.data));
      setBallotState('ready');
    } catch (err) {
      console.error('[Vote] ballot failed (open/voted marks hidden):', err?.response?.status, err?.message);
      setBallot(null);
      setBallotState('error');
    }
  }, [signedIn]);

  useEffect(() => { loadBallot(); }, [loadBallot]);

  const loadMore = async () => {
    if (!board || loadingMore) return;
    const mine = raceRef.current;
    setLoadingMore(true);
    try {
      const b = await fetchStandings({
        type, jurisdictionId: JURISDICTION_IDS[place], genre, period, limit: NOMINEE_PAGE, offset: nominees.length,
      });
      if (mine !== raceRef.current) return;
      setNominees((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...(b.entries || []).filter((e) => !seen.has(e.id))];
      });
      setBoard((prev) => ({ ...prev, total: b.total }));
    } catch (err) {
      console.error('[Vote] more nominees failed:', err);
      if (mine === raceRef.current) feedback.error('Couldn’t load more. Try again.');
    } finally {
      if (mine === raceRef.current) setLoadingMore(false);
    }
  };

  // The place menu closes on an outside click or Escape.
  useEffect(() => {
    if (!placeMenu) return undefined;
    const onDown = (e) => {
      if (placeMenuRef.current && !placeMenuRef.current.contains(e.target)) setPlaceMenu(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setPlaceMenu(false); };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [placeMenu]);

  // On phones the tickets scroll sideways: keep the open one in view.
  const ticketsRef = useRef(null);
  useEffect(() => {
    const box = ticketsRef.current;
    const on = box?.querySelector('.is-on');
    if (!on || box.scrollWidth <= box.clientWidth) return;
    box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [period]);

  // ── The ballot ───────────────────────────────────────────
  const genreId = GENRE_IDS[genre];
  const voteIn = (periodKey, t) => (ballot?.[periodKey]?.votes || [])
    .find((v) => v.targetType === t && (!v.genreId || v.genreId === genreId)) || null;
  const ballotKnown = ballotState !== 'error' && (ballotState === 'ready' || !signedIn);

  const myVote = voteIn(period, type);
  const otherType = type === 'artist' ? 'song' : 'artist';
  const otherOpen = !!myVote && !voteIn(period, otherType);

  // ── The race ─────────────────────────────────────────────
  const p = periodOf(period);
  const placeName = placeLabel(place);
  const genreLabel = cap(genre);
  const live = (board?.state || 'LIVE') === 'LIVE';
  const status = board && !live ? describeBoard(board) : null;

  // The race you'd vote in is always open, even while the board still shows
  // the period before it: then the clock comes from the calendar.
  const serverClose = live && board?.closesAt ? Date.parse(board.closesAt) : NaN;
  const closesAt = Number.isFinite(serverClose) ? serverClose : periodClosesAt(period);

  const total = Math.max(board?.total || 0, nominees.length);
  const bill = nominees.slice(0, POSTERS);
  const shares = posterShares(bill.map((e) => e.points));
  const cards = nominees.slice(POSTERS, FIRST);
  const rows = showAll ? nominees.slice(FIRST) : [];
  const canSeeAll = !showAll && total > FIRST;
  const canLoadMore = showAll && nominees.length < total;
  const emptyRace = !loading && !error && nominees.length === 0;

  const counts = whereItCounts(voterHome, place, type, Boolean(user?.visitor));
  const away = !!voterHome && place !== voterHome && place !== 'harlem';

  // What one more vote does here. Only while the race is live: last period's
  // final points can't be caught.
  const weight = weightOf(period);
  const lineFor = (e, i) => {
    if (!live) return '';
    if (!(e.points > 0)) return i === 0 ? 'The first vote takes the lead' : `One vote puts ${type === 'song' ? 'it' : 'them'} on the board`;
    if (i === 0) {
      const next = nominees[1];
      if (!next) return '';
      return e.points > next.points ? `Leads by ${formatCount(e.points - next.points)}` : 'Tied for #1';
    }
    const gap = nominees[i - 1].points - e.points;
    return gap > 0 ? `${plural(Math.floor(gap / weight) + 1, 'vote')} from #${i}` : `Tied with #${i}`;
  };

  // ── Actions ──────────────────────────────────────────────
  const openPage = useCallback((e) => navigate(e.type === 'artist' ? `/artist/${e.id}` : `/song/${e.id}`), [navigate]);

  const nowSong = currentMedia?.songId || currentMedia?.id || null;
  const isNowOf = (e) => (e.type === 'artist'
    ? !!currentMedia?.artistId && currentMedia.artistId === e.id
    : !!nowSong && nowSong === e.id);

  const play = async (e) => {
    if (isNowOf(e) && togglePlayPause) { togglePlayPause(); return; }
    const played = await playEntry(e, requestPlay, 'voteawards');
    if (!played) {
      feedback.info(e.type === 'artist'
        ? `${e.name} hasn’t picked a song to feature yet`
        : 'This song can’t play right now');
    }
  };

  // The shared song menu. Pressing the same ⋮ again closes it.
  const openSongMenu = useCallback((song, anchor) => {
    setSongMenu((cur) => (
      cur && cur.song.id === song.id && anchor && anchor.left !== anchor.right && cur.anchor?.trigger === anchor.trigger
        ? null
        : { song, anchor, key: Date.now() }
    ));
  }, []);

  const vote = (e) => {
    setSelectedNominee({
      id: e.id,
      name: e.name,
      type: e.type,
      genreKey: genre,
      artist: e.type === 'song' ? (e.artistName || 'Unknown artist') : undefined,
      artistName: e.artistName || undefined,
      artistId: e.artistId,
      imageUrl: e.artwork || undefined,
      artwork: e.artwork || undefined,
      fileUrl: e.fileUrl,
      rank: e.points > 0 ? e.rank : null,
      points: e.points,
      jurisdiction: e.homeJurisdictionName || '',
      jurisdictionId: e.homeJurisdictionId || null,
    });
    setShowWizard(true);
  };

  // The new standings slide in under the old ones; no loading flash.
  const onVoted = async () => {
    setShowWizard(false);
    setSelectedNominee(null);
    await Promise.all([loadBoard({ quiet: true }), loadBallot()]);
  };

  const wizardFilters = useMemo(() => ({
    selectedGenre: genre,
    selectedType: type,
    selectedInterval: period,
    selectedJurisdiction: place,
    fromBallot: true,
  }), [genre, type, period, place]);

  // ── Pieces ───────────────────────────────────────────────
  const renderNominee = (e, i, look) => {
    const song = e.type === 'song' ? {
      id: e.id, songId: e.id, type: 'song', title: e.name, artist: e.artistName, artistId: e.artistId,
      artwork: e.artwork, artworkUrl: e.artwork, url: e.fileUrl || null, fileUrl: e.fileUrl || null,
    } : null;
    const menuSong = hasSongMenu(song) ? song : null;
    const home = place === 'harlem' && e.homeJurisdictionName !== 'Harlem' ? e.homeJurisdictionName : '';
    return (
      <Nominee
        key={e.id}
        entry={e}
        look={look}
        lead={look === 'poster' && i === 0}
        share={look === 'poster' ? shares[i] : undefined}
        rank={e.points > 0 ? e.rank : null}
        line={lineFor(e, i)}
        sub={e.type === 'song' ? (e.artistName || 'Unknown artist') : home}
        won={e.winner && board?.state === 'PREVIOUS_FINAL' ? `Won ${period === 'daily' ? 'yesterday' : 'last time'}` : ''}
        mine={!!myVote && String(myVote.targetId) === String(e.id)}
        canVote={!myVote}
        isNow={isNowOf(e)}
        isPlaying={!!isPlaying}
        menuSong={menuSong}
        menuOpen={!!menuSong && songMenu?.song?.id === e.id}
        onOpen={openPage}
        onPlay={play}
        onVote={vote}
        onMenu={openSongMenu}
      />
    );
  };

  const ticketLabel = (periodKey, label) => {
    if (!ballotKnown) return `${label}, ${genreLabel}`;
    const said = TYPES.map((t) => {
      const v = voteIn(periodKey, t.key);
      return v ? `${t.key} vote used on ${v.nomineeName || 'your pick'}` : `${t.key} vote open`;
    });
    return `${label}, ${genreLabel}: ${said.join(', ')}`;
  };

  return (
    <Layout>
      <div className="va">
        <header className="va-top">
          <h1>
            Vote{' '}
            <span className="va-place" ref={placeMenuRef}>
              <button
                type="button"
                className="va-place__btn"
                onClick={() => setPlaceMenu((o) => !o)}
                aria-haspopup="listbox"
                aria-expanded={placeMenu}
                aria-label={`Neighborhood: ${placeName}. Change`}
              >
                in {placeName}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 10l5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              {placeMenu && (
                <ul className="va-place__menu" role="listbox" aria-label="Neighborhood">
                  {PLACES.map((pl) => (
                    <li key={pl.key}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={pl.key === place}
                        className={pl.key === place ? 'is-on' : ''}
                        onClick={() => { change({ place: pl.key }); setPlaceMenu(false); }}
                      >
                        {pl.label}
                        {pl.key === place && <CheckIcon />}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </span>
          </h1>

          <div className="va-controls">
            <div className="va-seg" role="tablist" aria-label="Artist or song">
              {TYPES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={type === t.key}
                  className={type === t.key ? 'is-on' : ''}
                  onClick={() => change({ type: t.key })}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="va-seg" role="group" aria-label="Genre">
              {CANONICAL_GENRES.map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={genre === g}
                  className={genre === g ? 'is-on' : ''}
                  onClick={() => change({ genre: g })}
                >
                  {cap(g)}
                </button>
              ))}
            </div>
          </div>
        </header>

        <section aria-label="Your ballot">
          <div className="va-tickets" role="group" aria-label="Pick a period" ref={ticketsRef}>
            {PERIODS.map((pp) => (
              <button
                key={pp.key}
                type="button"
                className={`va-ticket ${pp.key === period ? 'is-on' : ''}`}
                onClick={() => change({ period: pp.key })}
                aria-pressed={pp.key === period}
                aria-label={ticketLabel(pp.key, pp.chip)}
              >
                <span className="va-ticket__head"><b>{pp.chip}</b><i>{genreLabel}</i></span>
                <span className="va-ticket__stubs">
                  {ballotKnown
                    ? TYPES.map((t) => <Stub key={t.key} type={t.key} vote={voteIn(pp.key, t.key)} />)
                    : <span className="va-stub">Artist and song</span>}
                </span>
              </button>
            ))}
          </div>
        </section>

        <Stage art={nominees[0]?.artwork}>
          <div className="va-race">
            <h2>{genreLabel} {cap(type)} <em>of the {p.race}</em></h2>
            <Clock closesAt={closesAt} />
          </div>

          {away && !myVote && <p className="va-note">{counts}</p>}
          {status && !emptyRace && <p className="va-note" role="status">{status.title}. {status.detail}</p>}

          {myVote && (
            <div className="va-voted">
              <p role="status">
                <CheckIcon />
                <span>
                  Your {type} vote for {p.noun} went to <strong>{myVote.nomineeName || 'your pick'}</strong>.
                  {' '}The next one opens {reopensLabel(period, ballot?.[period]?.periodEnd)}.
                </span>
              </p>
              {otherOpen && (
                <button type="button" onClick={() => change({ type: otherType })}>
                  Vote in {p.possessive} {cap(otherType)} race
                </button>
              )}
            </div>
          )}

          {loading && <Skeleton />}

          {error && !loading && (
            <div className="va-empty" role="alert">
              <h3>{error}</h3>
              <p>Check your connection and try again.</p>
              <button type="button" className="va-btn" onClick={() => loadBoard()}>Try again</button>
            </div>
          )}

          {emptyRace && (
            <div className="va-empty">
              <span className="va-empty__poster" aria-hidden="true">?</span>
              <h3>No {genre} {type}s in {placeName} yet</h3>
              <p>Know one? Send them your invite code. Their first song puts them in the race.</p>
              {place !== 'harlem' && (
                <button type="button" className="va-btn" onClick={() => change({ place: 'harlem' })}>
                  See Harlem’s {genre} race
                </button>
              )}
            </div>
          )}

          {!loading && !error && bill.length > 0 && (
            <div className="va-bill" data-n={bill.length}>
              {bill.map((e, i) => renderNominee(e, i, 'poster'))}
            </div>
          )}
        </Stage>

        {!loading && !error && cards.length > 0 && (
          <ol className={`va-cards ${cards.length < 4 ? 'va-cards--few' : ''}`} style={{ '--va-n': cards.length }} start={POSTERS + 1} aria-label="Next in the race">
            {cards.map((e, i) => renderNominee(e, POSTERS + i, cards.length < 4 ? 'row' : 'card'))}
          </ol>
        )}
        {!loading && !error && rows.length > 0 && (
          <ol className="va-rows" start={FIRST + 1} aria-label="Everyone else in the race">
            {rows.map((e, i) => renderNominee(e, FIRST + i, 'row'))}
          </ol>
        )}

        {canSeeAll && !loading && !error && (
          <button type="button" className="va-btn va-btn--more" onClick={() => change({ all: '1' })}>
            See all {formatCount(total)} in the race
          </button>
        )}
        {canLoadMore && !loading && !error && (
          <button type="button" className="va-btn va-btn--more" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : `Show ${Math.min(NOMINEE_PAGE, total - nominees.length)} more`}
          </button>
        )}

        <p className="va-foot">
          {!away && counts && <span>{counts} </span>}
          <a href="/help#voting" onClick={(ev) => { ev.preventDefault(); navigate('/help#voting'); }}>How voting works</a>
        </p>
      </div>

      <VotingWizard
        show={showWizard}
        onClose={() => { setShowWizard(false); setSelectedNominee(null); }}
        onVoteSuccess={onVoted}
        nominee={selectedNominee}
        userId={userId}
        filters={wizardFilters}
      />
      <AuthGateSheet {...gateProps} />
      {songMenu && (
        <SongMenu
          key={songMenu.key}
          song={songMenu.song}
          anchor={songMenu.anchor}
          onClose={() => setSongMenu(null)}
          onPlayNow={(s) => requestPlay?.({ ...s, source: 'voteawards' })}
          isGuest={!signedIn}
          onRequireAccount={() => triggerGate('generic')}
          showArtist
        />
      )}
    </Layout>
  );
};

/** The race's card, in the leader's colours. */
function Stage({ art, children }) {
  const [ref, tint] = useTint(art);
  return <section ref={ref} className="va-stage" style={tint} aria-label="The race">{children}</section>;
}

export default VoteAwards;

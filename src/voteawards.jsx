// src/voteawards.jsx
// ─────────────────────────────────────────────────────────────
// The Vote tab (Dec 2026 redesign: Scout, Sketch, Ship).
//
// It opens straight on a live race: your neighborhood, Today, Artist and your
// genre are picked for you. No dropdowns.
//
//   • Your ballot: every period (Today … Year) and how many of its two votes
//     (artist, song) are still open in the chosen genre, from
//     GET /v1/vote/ballot. The server's rule is one vote per artist or song,
//     per genre, per period (VoteService). Tapping a period opens its race.
//     On computers the ballot is a panel on the right.
//   • The race: Artist or Song, Rap / Rock / Pop, the countdown to the close
//     and how much of the period has gone.
//   • The leader gets a big card; everyone else is a ranked row with a bar
//     against the leader. Rows open the artist or song page.
//   • Voted in this race already: a line says who got your vote and when the
//     next one opens; the Vote buttons step aside and your pick is marked.
//   • Vote opens the vote sheet (votingWizard.jsx): one sheet, hold to vote.
//
// Nominees come from /v1/awards/standings (utils/standings.js), ranked by the
// same formula that decides the award. Plays are counted by the Player after
// real listening — never here.
// ─────────────────────────────────────────────────────────────
import React, { useState, useContext, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlayerContext } from './context/playercontext';
import { useAuth } from './context/AuthContext';
import { apiCall } from './components/axiosInstance';
import { useFeedback } from './context/FeedbackContext';
import Layout from './layout';
import UnisLoader from './components/UnisLoader';
import VotingWizard from './votingWizard';
import { GENRE_IDS, JURISDICTION_IDS, JURISDICTION_NAMES, CANONICAL_GENRES } from './utils/idMappings';
import { fetchStandings, describeBoard, playEntry, formatCount, formatCloseTime } from './utils/standings';
import { PERIODS, periodOf, normalizeBallot, reopensLabel, formatLeft } from './utils/ballot';
import './voteawards.scss';

const NOMINEE_PAGE = 48;
const FIRST_ROWS = 8; // the leader + 7 rows, then "See all"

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

// A steady gradient per name, for nominees without a picture.
const initialsOf = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';
const gradientOf = (name) => {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `linear-gradient(140deg, hsl(${h} 72% 66%), hsl(${(h + 40) % 360} 58% 34%))`;
};

const Picture = ({ entry, size, round }) => (
  <span
    className={`va-pic ${round ? 'va-pic--round' : ''}`}
    style={{ width: size, height: size, background: entry.artwork ? undefined : gradientOf(entry.name) }}
    aria-hidden="true"
  >
    {entry.artwork ? <img src={entry.artwork} alt="" loading="lazy" /> : initialsOf(entry.name)}
  </span>
);

const Move = ({ entry }) => {
  if (entry.isNew) return <span className="va-move va-move--new">New</span>;
  if (!entry.movement) return null;
  const up = entry.movement > 0;
  return (
    <span className={`va-move ${up ? 'va-move--up' : 'va-move--down'}`} aria-label={`${up ? 'Up' : 'Down'} ${Math.abs(entry.movement)}`}>
      {up ? '▲' : '▼'} {Math.abs(entry.movement)}
    </span>
  );
};

const CheckIcon = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const VoteAwards = () => {
  const navigate = useNavigate();
  const feedback = useFeedback();
  const { requestPlay } = useContext(PlayerContext) || {};
  const { user, isGuest } = useAuth();
  const signedIn = !!user && !isGuest;
  const userId = signedIn ? (user.userId || user.id || null) : null;

  // ── The race on screen ───────────────────────────────────
  const homePlace = JURISDICTION_NAMES[user?.jurisdiction?.jurisdictionId] || 'harlem';
  const homeGenre = CANONICAL_GENRES.includes(String(user?.genre?.name || '').toLowerCase())
    ? String(user.genre.name).toLowerCase()
    : 'rap';

  const [place, setPlace] = useState(homePlace);
  const [genre, setGenre] = useState(homeGenre);
  const [type, setType] = useState('artist');
  const [period, setPeriod] = useState('daily');
  const [placeMenu, setPlaceMenu] = useState(false);
  const placeMenuRef = useRef(null);

  // Once the account loads, start on the voter's own neighborhood and genre.
  useEffect(() => { setPlace(homePlace); }, [homePlace]);
  useEffect(() => { setGenre(homeGenre); }, [homeGenre]);

  const [board, setBoard] = useState(null);
  const [nominees, setNominees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [ballot, setBallot] = useState(null);           // normalized, or null
  const [ballotState, setBallotState] = useState('idle'); // idle | ready | error

  const [selectedNominee, setSelectedNominee] = useState(null);
  const [showWizard, setShowWizard] = useState(false);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // ── Loading ──────────────────────────────────────────────
  const loadBoard = useCallback(async () => {
    setLoading(true);
    setError('');
    setShowAll(false);
    try {
      const b = await fetchStandings({
        type,
        jurisdictionId: JURISDICTION_IDS[place],
        genre,
        period,
        limit: NOMINEE_PAGE,
        offset: 0,
      });
      setBoard(b);
      setNominees(b.entries || []);
    } catch (err) {
      console.error('[Vote] standings failed:', { type, place, genre, period, err });
      setBoard(null);
      setNominees([]);
      setError('We couldn’t load this race.');
    } finally {
      setLoading(false);
    }
  }, [type, place, genre, period]);

  useEffect(() => { loadBoard(); }, [loadBoard]);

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
    setLoadingMore(true);
    try {
      const b = await fetchStandings({
        type,
        jurisdictionId: JURISDICTION_IDS[place],
        genre,
        period,
        limit: NOMINEE_PAGE,
        offset: nominees.length,
      });
      setNominees((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...(b.entries || []).filter((e) => !seen.has(e.id))];
      });
      setBoard((prev) => ({ ...prev, total: b.total }));
    } catch (err) {
      console.error('[Vote] more nominees failed:', err);
      feedback.error('Couldn’t load more. Try again.');
    } finally {
      setLoadingMore(false);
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

  // ── The ballot ───────────────────────────────────────────
  const genreId = GENRE_IDS[genre];
  const voteIn = useCallback((periodKey, t) => {
    if (!ballot) return null;
    const votes = ballot[periodKey]?.votes || [];
    return votes.find((v) => v.targetType === t && (!v.genreId || v.genreId === genreId)) || null;
  }, [ballot, genreId]);

  const ballotKnown = ballotState === 'ready' || !signedIn;
  const openCount = (periodKey) => TYPES.filter((t) => !voteIn(periodKey, t.key)).length;
  const totalOpen = PERIODS.reduce((n, p) => n + openCount(p.key), 0);

  const chips = PERIODS.map((p) => {
    const open = openCount(p.key);
    return {
      ...p,
      selected: p.key === period,
      done: ballotKnown && open === 0,
      sub: !ballotKnown ? '' : open === 0 ? 'Voted' : `${open} open`,
    };
  });

  const myVote = voteIn(period, type);
  const otherType = type === 'artist' ? 'song' : 'artist';
  const otherOpen = signedIn && ballotKnown && !voteIn(period, otherType);

  // ── The race ─────────────────────────────────────────────
  const p = periodOf(period);
  const typeLabel = cap(type);
  const placeName = placeLabel(place);
  const genreLabel = cap(genre);
  const live = (board?.state || 'LIVE') === 'LIVE';
  const status = board && !live ? describeBoard(board) : null;

  const closesAt = board?.closesAt ? Date.parse(board.closesAt) : NaN;
  const startAt = board?.periodStart ? new Date(`${board.periodStart}T00:00:00`).getTime() : NaN;
  const leftMs = closesAt - now;
  const elapsed = Number.isFinite(closesAt) && Number.isFinite(startAt) && closesAt > startAt
    ? Math.min(100, Math.max(0, Math.round(((now - startAt) / (closesAt - startAt)) * 100)))
    : null;

  const leader = nominees[0] || null;
  const runnerUp = nominees[1] || null;
  const leadBy = leader && runnerUp && leader.points > 0 ? leader.points - runnerUp.points : null;
  const total = Math.max(board?.total || 0, nominees.length);
  const rows = nominees.slice(1, showAll ? nominees.length : FIRST_ROWS);
  const canSeeAll = !showAll && total > FIRST_ROWS;
  const canLoadMore = showAll && nominees.length < total;

  const metaOf = (e) => {
    const who = type === 'song' ? (e.artistName || 'Unknown artist') : (e.homeJurisdictionName || placeName);
    return `${who} · ${formatCount(e.points)} pts`;
  };
  const pct = (e) => (leader?.points > 0 ? Math.max(4, Math.round((e.points / leader.points) * 100)) : 0);

  // ── Actions ──────────────────────────────────────────────
  const openPage = (e) => navigate(e.type === 'artist' ? `/artist/${e.id}` : `/song/${e.id}`);

  const playLeader = async () => {
    if (!leader) return;
    const played = await playEntry({ ...leader, type: leader.type || type }, requestPlay, 'voteawards');
    if (!played) {
      feedback.info(leader.type === 'artist'
        ? `${leader.name} hasn’t picked a song to feature yet`
        : 'This song can’t play right now');
    }
  };

  const vote = (e) => {
    setSelectedNominee({
      id: e.id,
      name: e.name,
      type: e.type || type,
      genreKey: genre,
      artist: (e.type || type) === 'song' ? (e.artistName || 'Unknown artist') : undefined,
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

  const onVoted = async () => {
    setShowWizard(false);
    setSelectedNominee(null);
    await Promise.all([loadBoard(), loadBallot()]);
  };

  const wizardFilters = useMemo(() => ({
    selectedGenre: genre,
    selectedType: type,
    selectedInterval: period,
    selectedJurisdiction: place,
    fromBallot: true,
  }), [genre, type, period, place]);

  const pickPeriod = (key) => setPeriod(key);
  const pickPlace = (key) => { setPlace(key); setPlaceMenu(false); };

  // ── Pieces ───────────────────────────────────────────────
  const ballotStrip = (
    <section className="va-ballot va-ballot--strip" aria-label="Your ballot">
      <div className="va-ballot__head">
        <h2>Your ballot</h2>
        {ballotKnown && <span className="va-ballot__count">{totalOpen} of 12 votes open</span>}
      </div>
      <div className="va-ballot__chips" role="group" aria-label="Pick a period">
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            className={`va-chip ${c.selected ? 'is-selected' : ''} ${c.done ? 'is-done' : ''}`}
            onClick={() => pickPeriod(c.key)}
            aria-pressed={c.selected}
          >
            <span className="va-chip__label">{c.chip}</span>
            {c.sub && <span className="va-chip__sub">{c.sub}</span>}
          </button>
        ))}
      </div>
    </section>
  );

  const panelValue = (periodKey, t) => {
    if (!signedIn) return { text: 'Open', open: true };
    if (!ballotKnown) return { text: '—', open: true };
    const v = voteIn(periodKey, t);
    return v ? { text: v.nomineeName || 'Voted', open: false } : { text: 'Open', open: true };
  };

  const ballotPanel = (
    <aside className="va-ballot va-ballot--panel" aria-label="Your ballot">
      <div className="va-ballot__head">
        <h2>Your ballot</h2>
        {ballotKnown && <span className="va-ballot__count">{totalOpen} of 12 open</span>}
      </div>
      <div className="va-panel__list">
        {PERIODS.map((pp) => {
          const a = panelValue(pp.key, 'artist');
          const s = panelValue(pp.key, 'song');
          return (
            <button
              key={pp.key}
              type="button"
              className={`va-panel__row ${pp.key === period ? 'is-selected' : ''}`}
              onClick={() => pickPeriod(pp.key)}
              aria-pressed={pp.key === period}
            >
              <span className="va-panel__label">{pp.panel}</span>
              <span className="va-panel__line"><span>Artist</span><b className={a.open ? 'is-open' : ''}>{a.text}</b></span>
              <span className="va-panel__line"><span>Song</span><b className={s.open ? 'is-open' : ''}>{s.text}</b></span>
            </button>
          );
        })}
      </div>
    </aside>
  );

  const placeButton = (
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
                className={pl.key === place ? 'is-selected' : ''}
                onClick={() => pickPlace(pl.key)}
              >
                {pl.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </span>
  );

  const renderLeader = () => {
    if (!leader) return null;
    const mine = myVote && String(myVote.targetId) === String(leader.id);
    return (
      <section className={`va-leader ${mine ? 'is-mine' : ''}`} aria-label="Leader">
        <div className="va-leader__top">
          <button type="button" className="va-leader__pic" onClick={() => openPage(leader)} aria-label={`Open ${leader.name}`}>
            <Picture entry={leader} size={84} round={type === 'artist'} />
          </button>
          <div className="va-leader__text">
            <div className="va-leader__tags">
              {leader.points > 0 && <span className="va-tag">#1{live ? ' now' : ''}</span>}
              {mine && <span className="va-tag va-tag--mine">Your vote</span>}
            </div>
            <button type="button" className="va-leader__name" onClick={() => openPage(leader)}>{leader.name}</button>
            <p className="va-leader__meta">{metaOf(leader)}</p>
            {leadBy != null && <p className="va-leader__lead">Leads by {formatCount(leadBy)} pts</p>}
          </div>
        </div>
        <div className="va-leader__actions">
          {!myVote && (
            <button type="button" className="va-btn va-btn--primary" onClick={() => vote(leader)}>
              <CheckIcon />
              <span className="va-btn__text">Vote<span className="va-btn__who"> for {leader.name}</span></span>
            </button>
          )}
          <button
            type="button"
            className="va-btn va-btn--round"
            onClick={playLeader}
            aria-label={type === 'artist' ? `Play ${leader.name}'s featured song` : `Play ${leader.name}`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
          </button>
        </div>
      </section>
    );
  };

  const renderRow = (e) => {
    const mine = myVote && String(myVote.targetId) === String(e.id);
    return (
      <li key={e.id} className={`va-row ${mine ? 'is-mine' : ''}`}>
        <span className="va-row__rank">{e.points > 0 ? e.rank : '–'}</span>
        <button type="button" className="va-row__open" onClick={() => openPage(e)}>
          <Picture entry={e} size={46} round={type === 'artist'} />
          <span className="va-row__text">
            <span className="va-row__name">{e.name}</span>
            <span className="va-row__meta">{metaOf(e)} <Move entry={e} /></span>
            <span className="va-row__bar" aria-hidden="true"><span style={{ width: `${pct(e)}%` }} /></span>
          </span>
        </button>
        {mine ? (
          <span className="va-tag va-tag--mine">Your vote</span>
        ) : !myVote ? (
          <button type="button" className="va-btn va-btn--outline" onClick={() => vote(e)} aria-label={`Vote for ${e.name}`}>
            Vote
          </button>
        ) : null}
      </li>
    );
  };

  const emptyRace = !loading && !error && nominees.length === 0;

  return (
    <Layout>
      <div className="va">
        <div className="va-main">
          <header className="va-title">
            <h1>Vote <span className="va-title__place">{placeButton}</span></h1>
            <p className="va-title__sub">Your vote counts here, in Harlem and across Unis.</p>
          </header>

          {ballotStrip}

          <div className="va-controls">
            <div className="va-seg" role="tablist" aria-label="Artist or song">
              {TYPES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={type === t.key}
                  className={type === t.key ? 'is-selected' : ''}
                  onClick={() => setType(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="va-genres" role="group" aria-label="Genre">
              {CANONICAL_GENRES.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`va-pill ${genre === g ? 'is-selected' : ''}`}
                  aria-pressed={genre === g}
                  onClick={() => setGenre(g)}
                >
                  {cap(g)}
                </button>
              ))}
            </div>
          </div>

          <section className="va-race" aria-label="The race">
            <div className="va-race__head">
              <div>
                <p className="va-race__where">{placeName} · {genreLabel}</p>
                <h2 className="va-race__title">{typeLabel} <em>of the {p.race}</em></h2>
              </div>
              {board && Number.isFinite(closesAt) && (
                <div className="va-race__clock">
                  <p>{live ? 'Closes in' : 'Final at'}</p>
                  <p className="va-race__time">{live ? formatLeft(leftMs) : formatCloseTime(board.closesAt)}</p>
                </div>
              )}
            </div>
            {elapsed != null && live && (
              <div
                className="va-race__progress"
                role="progressbar"
                aria-label={`${cap(p.noun)} is ${elapsed}% over`}
                aria-valuenow={elapsed}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${elapsed}%` }} />
              </div>
            )}
            {status && <p className="va-race__status" role="status">{status.title}. {status.detail} Nominees are in that order until then.</p>}
          </section>

          {myVote && (
            <div className="va-voted" role="status">
              <span className="va-voted__check" aria-hidden="true"><CheckIcon size={20} /></span>
              <p>
                Your {type} vote for {p.noun} went to <strong>{myVote.nomineeName || 'your pick'}</strong>.
                {' '}The next one opens {reopensLabel(period, ballot?.[period]?.periodEnd, new Date(now))}.
              </p>
            </div>
          )}
          {myVote && otherOpen && (
            <button type="button" className="va-btn va-btn--outline va-btn--block" onClick={() => setType(otherType)}>
              Vote in {p.possessive} {cap(otherType)} race
            </button>
          )}

          {loading && <UnisLoader size="section" label="Loading the race..." />}

          {error && !loading && (
            <div className="va-empty" role="alert">
              <h2>{error}</h2>
              <p>Check your connection and try again.</p>
              <button type="button" className="va-btn va-btn--primary" onClick={loadBoard}>Try again</button>
            </div>
          )}

          {emptyRace && (
            <div className="va-empty">
              <span className="va-empty__icon" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
              <h2>No {genre} {type}s in {placeName} yet</h2>
              <p>Know one? Send them your invite code. Their first song puts them in the race.</p>
              {place !== 'harlem' && (
                <button type="button" className="va-btn va-btn--primary" onClick={() => pickPlace('harlem')}>
                  See Harlem’s {genre} race
                </button>
              )}
            </div>
          )}

          {!loading && !error && leader && (
            <>
              {renderLeader()}
              {rows.length > 0 && (
                <ol className="va-rows" aria-label="Everyone in the race">
                  {rows.map(renderRow)}
                </ol>
              )}
              {canSeeAll && (
                <button type="button" className="va-btn va-btn--ghost va-btn--block" onClick={() => setShowAll(true)}>
                  See all {formatCount(total)} in the race
                </button>
              )}
              {canLoadMore && (
                <button type="button" className="va-btn va-btn--ghost va-btn--block" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore ? 'Loading…' : `Show ${Math.min(NOMINEE_PAGE, total - nominees.length)} more`}
                </button>
              )}
              <p className="va-how"><a href="/help#voting" onClick={(ev) => { ev.preventDefault(); navigate('/help#voting'); }}>How voting works</a></p>
            </>
          )}
        </div>

        {ballotPanel}
      </div>

      <VotingWizard
        show={showWizard}
        onClose={() => { setShowWizard(false); setSelectedNominee(null); }}
        onVoteSuccess={onVoted}
        nominee={selectedNominee}
        userId={userId}
        filters={wizardFilters}
      />
    </Layout>
  );
};

export default VoteAwards;

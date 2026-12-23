import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from './layout';
import { PlayerContext } from './context/playercontext';
import { useAuth } from './context/AuthContext';
import { useFeedback } from './context/FeedbackContext';
import { JURISDICTION_IDS, JURISDICTION_NAMES } from './utils/idMappings';
import { loadUnisId } from './utils/unisRace';
import RankMove from './components/RankMove';
import {
  PERIODS,
  periodByKey,
  fetchStandings,
  describeBoard,
  formatCount,
  playEntry,
} from './utils/standings';
import { formatLeft } from './utils/ballot';
import { clampToCompletedPeriod } from './utils/periodBounds';
import { wordsFor } from './utils/winners';
import ChartsWinners, { RecentWinners } from './chartsWinners';
import './chartsPage.scss';

// ─────────────────────────────────────────────────────────────────────────────
// CHARTS — one page for who's ahead now and who won.
//
// Scout, Sketch, Ship (Dec 2026, canvas "Unis Charts: one page for live charts
// and winners"). This page replaces Charts, Leaderboards, Milestones and the
// Hall of fame archive; their old addresses redirect here (chartsRedirects.jsx).
//
//   Live     /v1/awards/standings — the ranked list, the #1 hero with its lead,
//            Play the chart, Share. Opens on This week: early on, a week holds
//            more votes and plays than a day, so the numbers read stronger.
//   Winners  /v1/awards/past — closed periods only (chartsWinners.jsx).
//
// The filters (place, period, Songs/Artists, genre) are shared by both tabs
// and live in the address, so every view can be linked:
//   /charts?tab=winners&type=artist&period=monthly&genre=rap&place=uptown-harlem
//
// This page never counts plays — requestPlay / requestPlayCollection hand
// songs to the Player, which does.
// ─────────────────────────────────────────────────────────────────────────────

const PAGE_SIZE = 50;

const TABS = [
  { key: 'live', label: 'Live' },
  { key: 'winners', label: 'Winners' },
];

const TYPES = [
  { key: 'song', label: 'Songs' },
  { key: 'artist', label: 'Artists' },
];

const GENRES = [
  { key: 'all', label: 'All' },
  { key: 'rap', label: 'Rap' },
  { key: 'rock', label: 'Rock' },
  { key: 'pop', label: 'Pop' },
];

// The races open today: all of Unis, then each open place. Harlem includes
// Uptown and Downtown.
const PLACES = [
  { key: 'unis', label: 'Unis' },
  { key: 'harlem', label: 'Harlem' },
  { key: 'uptown-harlem', label: 'Uptown Harlem' },
  { key: 'downtown-harlem', label: 'Downtown Harlem' },
];

// Chip words differ by tab: Live is the period now, Winners is the award kind.
const LIVE_CHIPS = { daily: 'Today', weekly: 'This week', monthly: 'This month', quarterly: 'Quarter', midterm: 'Half year', annual: 'Year' };
const WINNER_CHIPS = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', midterm: 'Half-year', annual: 'Yearly' };

const pick = (list, value, fallback) => (list.some((o) => o.key === value) ? value : fallback);

const DESKTOP_QUERY = '(min-width: 1100px)';
function useDesktop() {
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches;
  const [desktop, setDesktop] = useState(get);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(DESKTOP_QUERY);
    const on = () => setDesktop(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return desktop;
}

// ── Small pieces ────────────────────────────────────────────────────────────

const PlayGlyph = ({ size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
);
const PauseGlyph = ({ size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /></svg>
);
const ShareGlyph = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v5h14v-5" /></svg>
);
const PinGlyph = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><path d="M12 7.5v3M12 13.5v.01" /></svg>
);
const Equalizer = () => (
  <span className="chx-eq" aria-hidden="true"><i /><i /><i /></span>
);

const Art = ({ src, label, className, morph }) => {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return <span className={`${className} chx-art--none`} aria-hidden="true">{(label || '?').trim().charAt(0).toUpperCase()}</span>;
  }
  return <img src={src} alt="" className={className} loading="lazy" data-morph={morph} onError={() => setBroken(true)} />;
};

const Chips = ({ label, options, value, onChange, className = '' }) => (
  <div className={`chx-chips ${className}`} role="group" aria-label={label}>
    {options.map((o) => (
      <button
        key={o.key}
        type="button"
        className={`chx-chip${o.key === value ? ' is-on' : ''}`}
        aria-pressed={o.key === value}
        onClick={() => onChange(o.key)}
      >
        {o.label}
      </button>
    ))}
  </div>
);

/** "12 votes · 340 plays · 4 likes", leaving out what's zero. */
const reasonLine = (e) => {
  const parts = [];
  if (e.votes) parts.push(`${formatCount(e.votes)} vote${e.votes === 1 ? '' : 's'}`);
  if (e.plays) parts.push(`${formatCount(e.plays)} play${e.plays === 1 ? '' : 's'}`);
  if (e.likes) parts.push(`${formatCount(e.likes)} like${e.likes === 1 ? '' : 's'}`);
  return parts.join(' · ');
};

const toTrack = (e) => ({
  type: 'song', id: e.id, songId: e.id, url: e.fileUrl, fileUrl: e.fileUrl,
  title: e.name, artist: e.artistName, artistId: e.artistId, artwork: e.artwork, artworkUrl: e.artwork,
  source: 'charts',
});

// ── Page ────────────────────────────────────────────────────────────────────

const ChartsPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const feedback = useFeedback();
  const { requestPlay, requestPlayCollection, currentMedia, isPlaying, togglePlayPause } = useContext(PlayerContext) || {};
  const [params, setParams] = useSearchParams();
  const desktop = useDesktop();

  const homeKey = JURISDICTION_NAMES[user?.jurisdiction?.jurisdictionId];
  const tab = pick(TABS, params.get('tab'), 'live');
  const type = pick(TYPES, params.get('type'), 'song');
  const period = PERIODS.some((p) => p.key === params.get('period')) ? params.get('period') : 'weekly';
  const genre = pick(GENRES, params.get('genre'), 'all');
  const place = pick(PLACES, params.get('place'), pick(PLACES, homeKey, 'harlem'));
  const [unisId, setUnisId] = useState(null);
  useEffect(() => {
    if (place !== 'unis' || unisId) return undefined;
    let alive = true;
    loadUnisId().then((id) => { if (alive && id) setUnisId(id); });
    return () => { alive = false; };
  }, [place, unisId]);
  const jurisdictionId = place === 'unis' ? unisId : JURISDICTION_IDS[place];
  const placeLabel = PLACES.find((p) => p.key === place)?.label || 'Harlem';
  const rawDate = params.get('date');
  const before = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? clampToCompletedPeriod(rawDate, period) : null;

  const setFilters = useCallback((changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v == null ? next.delete(k) : next.set(k, v)));
    setParams(next, { replace: true, state: { preserveScroll: true } });
  }, [params, setParams]);

  // A jump date belongs to one period kind; changing the period drops it.
  const setPeriod = (v) => setFilters({ period: v, date: null });

  // ── Live data ─────────────────────────────────────────────────────────────
  const [board, setBoard] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [moreFailed, setMoreFailed] = useState(false);
  const requestRef = useRef(0);
  const live = tab === 'live';

  const loadFirst = useCallback(async () => {
    const id = ++requestRef.current;
    setLoading(true);
    setError(null);
    setMoreFailed(false);
    setEntries([]);
    setBoard(null);
    // The Unis-wide race's id is still on its way; this runs again when it lands.
    if (!jurisdictionId) {
      const found = await loadUnisId();
      if (id !== requestRef.current) return;
      if (found) setUnisId(found);
      else {
        setError("The chart didn't load. Check your connection and try again.");
        setLoading(false);
      }
      return;
    }
    try {
      const b = await fetchStandings({ type, jurisdictionId, genre, period, limit: PAGE_SIZE, offset: 0 });
      if (id !== requestRef.current) return;
      setBoard(b);
      setEntries(b.entries);
    } catch (err) {
      if (id !== requestRef.current) return;
      console.error('[Charts] load failed:', err?.message || err);
      setError("The chart didn't load. Check your connection and try again.");
    } finally {
      if (id === requestRef.current) setLoading(false);
    }
  }, [type, jurisdictionId, genre, period]);

  useEffect(() => { if (live) loadFirst(); }, [live, loadFirst]);

  const hasMore = !!board && entries.length < board.total;

  const loadMore = useCallback(async (force = false) => {
    if (loading || loadingMore || (moreFailed && !force) || !board || entries.length >= board.total) return;
    setMoreFailed(false);
    const id = requestRef.current;
    setLoadingMore(true);
    try {
      const b = await fetchStandings({ type, jurisdictionId, genre, period, limit: PAGE_SIZE, offset: entries.length });
      if (id !== requestRef.current) return;
      // A period closed between pages (midnight): start again from the top.
      if (b.state !== board.state || b.periodStart !== board.periodStart) {
        loadFirst();
        return;
      }
      setEntries((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...b.entries.filter((e) => !seen.has(e.id))];
      });
      setBoard((prev) => ({ ...prev, total: b.total }));
    } catch (err) {
      if (id !== requestRef.current) return;
      console.error('[Charts] next page failed:', err?.message || err);
      setMoreFailed(true);
    } finally {
      if (id === requestRef.current) setLoadingMore(false);
    }
  }, [loading, loadingMore, moreFailed, board, entries.length, type, jurisdictionId, genre, period, loadFirst]);

  // Keep loading as the end of the list comes into view.
  const sentinelRef = useRef(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (items) => { if (items[0]?.isIntersecting) loadMore(); },
      { rootMargin: '800px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  // The countdown ticks once a minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  // ── Playing ───────────────────────────────────────────────────────────────
  const playingSongId = currentMedia?.songId || currentMedia?.id || null;
  const isCurrent = (e) => (e.type === 'song'
    ? !!playingSongId && e.id === playingSongId
    : !!currentMedia?.artistId && e.id === currentMedia.artistId);

  const handlePlay = async (e) => {
    if (isCurrent(e)) { togglePlayPause?.(); return; }
    const ok = await playEntry(e, requestPlay, 'charts');
    if (!ok) feedback.error(`${e.name} has nothing to play right now.`);
  };

  const scored = entries.filter((e) => e.points > 0);
  const playable = scored.filter((e) => e.type === 'song' && e.fileUrl);

  const playChart = () => {
    if (!playable.length || !requestPlayCollection) return;
    requestPlayCollection({ tracks: playable.map(toTrack), title: `${placeLabel} chart` });
  };

  const shareChart = async () => {
    const qs = params.toString();
    const url = `${typeof window !== 'undefined' ? window.location.origin : ''}/charts${qs ? `?${qs}` : ''}`;
    const title = `${placeLabel} charts on Unis`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      feedback.success('Link to this chart copied');
    } catch (err) {
      if (err?.name === 'AbortError') return;
      feedback.error("Couldn't copy the link. Copy it from the address bar.");
    }
  };

  const openEntry = (e) => navigate(e.type === 'artist' ? `/artist/${e.id}` : `/song/${e.id}`);
  const openArtist = (e) => { if (e.artistId) navigate(`/artist/${e.artistId}`); };

  // ── Derived ───────────────────────────────────────────────────────────────
  const shownPeriod = periodByKey(board?.periodKey || period);
  const words = wordsFor(board?.periodKey || period);
  const awardName = `${type === 'artist' ? 'Artist' : 'Song'} of the ${words.name}`;
  const periodPhrase = board?.state === 'LIVE' || !board ? shownPeriod.current : shownPeriod.previous.toLowerCase();
  const noun = type === 'artist' ? 'artist' : 'song';

  const lead = entries[0] && entries[0].points > 0 ? entries[0] : null;
  const runnerUp = entries[1] || null;
  const rows = lead ? entries.slice(1) : entries;
  const firstUnscored = rows.findIndex((e) => e.points === 0);

  let leadLine = null;
  if (lead) {
    if (!runnerUp || runnerUp.points === 0) leadLine = 'nobody else has scored';
    else if (runnerUp.points === lead.points) leadLine = 'tied, ahead on the tiebreak';
    else leadLine = `leads by ${formatCount(lead.points - runnerUp.points)}`;
  }
  const leadBadge = board?.state === 'PREVIOUS_FINAL'
    ? `#1 ${shownPeriod.previous.toLowerCase()}`
    : board?.state === 'PREVIOUS_CLOSING' ? '#1, still counting' : `#1 ${shownPeriod.current}`;

  // Votes only count at home. Harlem includes both halves, so it's always fine.
  const awayFromHome = !!homeKey && homeKey !== place && place !== 'harlem' && place !== 'unis';
  const homeLabel = PLACES.find((p) => p.key === homeKey)?.label || '';

  let status = null;
  if (board) {
    if (board.state === 'LIVE') {
      const left = board.closesAt ? new Date(board.closesAt).getTime() - now : NaN;
      status = { tone: 'live', text: awardName, detail: Number.isFinite(left) && left > 0 ? formatLeft(left) : null };
    } else {
      const d = describeBoard(board);
      status = { tone: d.tone, text: d.title, sentence: d.detail };
    }
  }

  const periodChips = PERIODS.map((p) => ({ key: p.key, label: (live ? LIVE_CHIPS : WINNER_CHIPS)[p.key] }));

  return (
    <Layout>
      <div className="chx">
        {/* ── Title, place and tabs ─────────────────────────────────────── */}
        <header className="chx-head">
          <div className="chx-title-block">
            <h1 className="chx-title">Charts</h1>
            <label className="chx-place">
              <span className="chx-place-text" aria-hidden="true">{place === 'unis' ? 'on' : 'in'} {placeLabel}</span>
              <svg className="chx-place-caret" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
              <select aria-label="Neighborhood" value={place} onChange={(ev) => setFilters({ place: ev.target.value })}>
                {PLACES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
            </label>
          </div>
          <div className="chx-tabs" role="tablist" aria-label="Live or winners">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`chx-tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls={`chx-panel-${t.key}`}
                className={`chx-tab${tab === t.key ? ' is-on' : ''}`}
                onClick={() => setFilters({ tab: t.key === 'live' ? null : t.key })}
              >
                {t.key === 'live' && <span className="chx-live-dot" aria-hidden="true" />}
                {t.label}
              </button>
            ))}
          </div>
        </header>

        {/* ── Filters, shared by both tabs ──────────────────────────────── */}
        <div className="chx-filters">
          <Chips label="Period" options={periodChips} value={period} onChange={setPeriod} className="chx-chips--scroll" />
          <div className="chx-filter-row">
            <div className="chx-seg" role="group" aria-label="Songs or artists">
              {TYPES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className={`chx-seg-btn${type === t.key ? ' is-on' : ''}`}
                  aria-pressed={type === t.key}
                  onClick={() => setFilters({ type: t.key })}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Chips label="Genre" options={GENRES} value={genre} onChange={(v) => setFilters({ genre: v })} className="chx-chips--genre" />
          </div>
        </div>

        {/* ── Winners ───────────────────────────────────────────────────── */}
        {!live && (
          <div id="chx-panel-winners" role="tabpanel" aria-labelledby="chx-tab-winners" className="chx-panel chx-panel--narrow">
            <ChartsWinners
              type={type}
              period={period}
              genre={genre}
              jurisdictionId={jurisdictionId}
              placeLabel={placeLabel}
              before={before}
              onPickDate={(d) => setFilters({ date: d || null })}
            />
          </div>
        )}

        {/* ── Live ──────────────────────────────────────────────────────── */}
        {live && (
          <div id="chx-panel-live" role="tabpanel" aria-labelledby="chx-tab-live" className="chx-panel chx-live-grid">
            <section className="chx-live" aria-label="Live chart">
              {status && (
                <div className="chx-status-row">
                  <p className={`chx-status chx-status--${status.tone}`} role="status">
                    <span className="chx-status-dot" aria-hidden="true" />
                    <span>
                      {status.text}
                      {status.detail && <> · closes in <strong>{status.detail}</strong></>}
                      {status.sentence && <span className="chx-status-sentence"> {status.sentence}</span>}
                    </span>
                  </p>
                  {board?.state === 'LIVE' && !awayFromHome && (
                    <button type="button" className="chx-vote-link" onClick={() => navigate('/voteawards')}>Vote</button>
                  )}
                </div>
              )}

              {awayFromHome && (
                <div className="chx-away">
                  <span className="chx-away-icon"><PinGlyph /></span>
                  <p>You vote in {homeLabel}. You can play and like here, but votes only count at home.</p>
                  <button type="button" className="chx-btn" onClick={() => setFilters({ place: homeKey })}>Back to {homeLabel}</button>
                </div>
              )}

              {loading ? (
                <div className="chx-skeleton" aria-busy="true" aria-label="Loading the chart">
                  <div className="chx-skeleton-hero" />
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="chx-skeleton-row" style={{ opacity: 1 - i * 0.14 }}>
                      <span /><span /><span />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div className="chx-empty" role="alert">
                  <p>{error}</p>
                  <button type="button" className="chx-btn" onClick={loadFirst}>Try again</button>
                </div>
              ) : entries.length === 0 ? (
                <div className="chx-empty">
                  <p className="chx-empty-title">Nothing ranked yet {periodPhrase}</p>
                  <p>The first vote, play or like puts a {noun} on the chart.</p>
                  {!awayFromHome && <button type="button" className="chx-btn chx-btn--solid" onClick={() => navigate('/voteawards')}>Cast the first vote</button>}
                  <button type="button" className="chx-btn" onClick={() => setFilters({ tab: 'winners' })}>See past winners</button>
                </div>
              ) : (
                <>
                  {lead && (
                    <section className="chx-hero" aria-label={`Number one: ${lead.name}`}>
                      {lead.artwork && <div className="chx-hero-glow" aria-hidden="true" style={{ backgroundImage: `url(${lead.artwork})` }} />}
                      <div className="chx-hero-top">
                        <button type="button" className="chx-hero-art-btn" onClick={() => openEntry(lead)} aria-label={`Open ${lead.name}`} tabIndex={-1}>
                          <Art src={lead.artwork} label={lead.name} className={`chx-hero-art${lead.type === 'artist' ? ' is-round' : ''}`} morph={`${lead.type}:${lead.id}`} />
                        </button>
                        <div className="chx-hero-text">
                          <span className="chx-hero-badge">{leadBadge}</span>
                          <button type="button" className="chx-hero-name" onClick={() => openEntry(lead)}>{lead.name}</button>
                          {lead.type === 'song' && lead.artistName && (
                            <button type="button" className="chx-hero-artist" onClick={() => openArtist(lead)}>{lead.artistName}</button>
                          )}
                          <p className="chx-hero-why">{reasonLine(lead)}</p>
                        </div>
                      </div>
                      <div className="chx-hero-foot">
                        <p className="chx-hero-points">
                          <strong>{formatCount(lead.points)}</strong> pts
                          {leadLine && <> · <span className="chx-hero-lead">{leadLine}</span></>}
                        </p>
                        <button
                          type="button"
                          className={`chx-hero-play${isCurrent(lead) ? ' is-current' : ''}`}
                          onClick={() => handlePlay(lead)}
                          aria-label={isCurrent(lead) && isPlaying ? `Pause ${lead.name}` : `Play ${lead.name}`}
                        >
                          {isCurrent(lead) && isPlaying ? <PauseGlyph size={18} /> : <PlayGlyph size={18} />}
                        </button>
                      </div>
                    </section>
                  )}

                  {lead && (
                    <div className="chx-actions">
                      {type === 'song' && playable.length > 0 && (
                        <button type="button" className="chx-btn chx-btn--solid chx-btn--grow" onClick={playChart}>
                          <PlayGlyph /> Play the chart
                        </button>
                      )}
                      <button type="button" className="chx-icon-btn" onClick={shareChart} aria-label="Share this chart">
                        <ShareGlyph />
                      </button>
                    </div>
                  )}

                  {!lead && (
                    <p className="chx-note">Nothing has scored {periodPhrase} yet. Everyone below is listed by all-time points.</p>
                  )}

                  <ol className="chx-list" aria-label="The chart">
                    {desktop && (
                      <li className="chx-row chx-row--head" aria-hidden="true">
                        <span>#</span><span /><span>{type === 'artist' ? 'Artist' : 'Song'}</span>
                        <span>Votes</span><span>Plays</span><span>Likes</span><span>Points</span>
                      </li>
                    )}
                    {rows.map((e, i) => {
                      const unscored = e.points === 0;
                      const current = isCurrent(e);
                      return (
                        <React.Fragment key={e.id}>
                          {lead && i === firstUnscored && (
                            <li className="chx-divider" role="presentation"><span>No points {periodPhrase} yet</span></li>
                          )}
                          <li className={`chx-row${unscored ? ' is-unscored' : ''}${current ? ' is-current' : ''}`}>
                            <span className="chx-rank">
                              <span className="chx-rank-num">{unscored ? '–' : e.rank}</span>
                              {!unscored && <RankMove movement={e.movement} isNew={e.isNew} />}
                            </span>
                            <button
                              type="button"
                              className="chx-row-art-btn"
                              onClick={() => handlePlay(e)}
                              aria-label={current && isPlaying ? `Pause ${e.name}` : `Play ${e.name}`}
                            >
                              <Art src={e.artwork} label={e.name} className={`chx-row-art${e.type === 'artist' ? ' is-round' : ''}`} morph={`${e.type}:${e.id}`} />
                              <span className="chx-row-art-over" aria-hidden="true">
                                {current && isPlaying ? <PauseGlyph size={14} /> : <PlayGlyph size={14} />}
                              </span>
                            </button>
                            <span className="chx-row-main">
                              <button type="button" className="chx-name" onClick={() => openEntry(e)}>
                                {e.name}
                                {e.winner && <span className="chx-won">Won</span>}
                              </button>
                              {e.type === 'song' && e.artistName && (
                                <button type="button" className="chx-artist" onClick={() => openArtist(e)}>{e.artistName}</button>
                              )}
                              {!unscored && <span className="chx-why">{reasonLine(e)}</span>}
                            </span>
                            <span className="chx-stat">{unscored ? '' : formatCount(e.votes)}</span>
                            <span className="chx-stat">{unscored ? '' : formatCount(e.plays)}</span>
                            <span className="chx-stat">{unscored ? '' : formatCount(e.likes)}</span>
                            <span className="chx-points">
                              {current && isPlaying && <Equalizer />}
                              {unscored ? '' : formatCount(e.points)}
                            </span>
                          </li>
                        </React.Fragment>
                      );
                    })}
                  </ol>

                  <div ref={sentinelRef} className="chx-sentinel" aria-hidden="true" />

                  <footer className="chx-foot">
                    {hasMore && (
                      <button type="button" className="chx-btn chx-btn--wide" onClick={() => loadMore(true)} disabled={loadingMore}>
                        {loadingMore ? 'Loading…' : moreFailed ? 'Try loading more again' : 'Load more'}
                      </button>
                    )}
                    <p className="chx-foot-note">
                      Showing {formatCount(entries.length)} of {formatCount(board?.total || entries.length)} {noun}{(board?.total || entries.length) === 1 ? '' : 's'}.
                      {' '}Ranked by points: votes count most, then plays, then likes.{' '}
                      <button type="button" className="chx-link" onClick={() => navigate('/help')}>How charts work</button>
                    </p>
                  </footer>
                </>
              )}
            </section>

            {desktop && (
              <RecentWinners
                type={type}
                period={period}
                genre={genre}
                jurisdictionId={jurisdictionId}
                onAll={() => setFilters({ tab: 'winners' })}
              />
            )}
          </div>
        )}
      </div>
    </Layout>
  );
};

export default ChartsPage;

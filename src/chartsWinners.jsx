import React, { useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlayerContext } from './context/playercontext';
import { useFeedback } from './context/FeedbackContext';
import IntervalDatePicker from './intervalDatePicker';
import { getLastCompletedPeriodEnd } from './utils/periodBounds';
import { playEntry, formatCount } from './utils/standings';
import { fetchWinners, fetchFinalTop, wordsFor } from './utils/winners';

// ─────────────────────────────────────────────────────────────────────────────
// The Charts page's Winners tab: closed periods only, newest first.
//
//   • The latest winner gets a feature card with its streak and award card.
//   • Earlier periods are rows; one opens at a time to its final top 5, so
//     every win comes with its receipt.
//   • "Go to a date" starts the list at any closed period (it replaces the old
//     Milestones date picker and keeps its period-safety rules).
//
// RecentWinners is the short version for the desktop Live tab's side column.
// ─────────────────────────────────────────────────────────────────────────────

const MIN_DATE = '2025-10-26';
const PAGE = 10;

const PlayGlyph = ({ size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
);
const Chevron = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
);
const CalendarGlyph = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16v13H4zM4 11h16M8 4v4M16 4v4" /></svg>
);
const Star = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>
);

const Art = ({ src, label, className }) => {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return <span className={`${className} chx-art--none`} aria-hidden="true">{(label || '?').trim().charAt(0).toUpperCase()}</span>;
  }
  return <img src={src} alt="" className={className} loading="lazy" onError={() => setBroken(true)} />;
};

const asEntry = (w) => ({
  type: w.type, id: w.targetId, name: w.name, artistName: w.artistName,
  artistId: w.artistId, artwork: w.artwork, fileUrl: w.fileUrl,
});

/** Loads winners for the given filters. `count` trims the list for short views. */
function useWinners({ type, period, genre, jurisdictionId, before }) {
  const [state, setState] = useState({ loading: true, error: null, rows: [] });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ loading: true, error: null, rows: [] });
    if (!jurisdictionId) return undefined; // the Unis-wide race's id is on its way
    fetchWinners({ type, period, genre, jurisdictionId, before })
      .then((rows) => { if (active) setState({ loading: false, error: null, rows }); })
      .catch((err) => {
        if (!active) return;
        console.error('[Charts] winners load failed:', err?.message || err);
        setState({ loading: false, error: "Past winners didn't load. Check your connection and try again.", rows: [] });
      });
    return () => { active = false; };
  }, [type, period, genre, jurisdictionId, before, nonce]);

  return { ...state, retry: () => setNonce((n) => n + 1) };
}

// ── The final top 5 under an opened row ─────────────────────────────────────

const FinalTop = ({ winner, period, genre, jurisdictionId, onAward }) => {
  const [state, setState] = useState({ loading: true, rows: null, error: false });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ loading: true, rows: null, error: false });
    fetchFinalTop({ winner, period, genre, jurisdictionId })
      .then((rows) => { if (active) setState({ loading: false, rows, error: false }); })
      .catch((err) => {
        if (!active) return;
        console.error('[Charts] final top 5 failed:', err?.message || err);
        setState({ loading: false, rows: null, error: true });
      });
    return () => { active = false; };
  }, [winner, period, genre, jurisdictionId, nonce]);

  const top = state.rows?.[0]?.points || 0;

  return (
    <div className="chw-final">
      {state.loading ? (
        <p className="chw-final-note" aria-busy="true">Loading the final top 5…</p>
      ) : state.error ? (
        <p className="chw-final-note">
          The final top 5 didn&apos;t load.{' '}
          <button type="button" className="chx-link" onClick={() => setNonce((n) => n + 1)}>Try again</button>
        </p>
      ) : state.rows?.length ? (
        <>
          <p className="chw-final-note">Final top 5</p>
          <ol className="chw-final-list">
            {state.rows.map((r) => (
              <li key={r.id || r.rank} className={`chw-final-row${r.rank === 1 ? ' is-first' : ''}`}>
                <span className="chw-final-rank">{r.rank}</span>
                <span className="chw-final-main">
                  <span className="chw-final-name">{r.name}</span>
                  <span className="chw-final-bar" aria-hidden="true">
                    <span style={{ width: `${top > 0 ? Math.max(4, Math.round((r.points / top) * 100)) : 0}%` }} />
                  </span>
                </span>
                <span className="chw-final-pts">{formatCount(r.points)} pts</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      {winner.id && (
        <button type="button" className="chx-link chw-final-award" onClick={() => onAward(winner)}>
          See the award card →
        </button>
      )}
    </div>
  );
};

// ── The Winners tab ─────────────────────────────────────────────────────────

const ChartsWinners = ({ type, period, genre, jurisdictionId, placeLabel, before, onPickDate }) => {
  const navigate = useNavigate();
  const { requestPlay } = useContext(PlayerContext) || {};
  const feedback = useFeedback();
  const { loading, error, rows, retry } = useWinners({ type, period, genre, jurisdictionId, before });
  const [openId, setOpenId] = useState(null);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => { setOpenId(null); setShown(PAGE); }, [type, period, genre, jurisdictionId, before]);

  const words = wordsFor(period);
  const award = `${type === 'artist' ? 'Artist' : 'Song'} of the ${words.name}`;
  const streakText = (n) => `${n} ${n === 1 ? words.noun : words.nouns} running`;

  const play = useCallback(async (w) => {
    const ok = await playEntry(asEntry(w), requestPlay, 'charts-winners');
    if (!ok) feedback.error(`${w.name} has nothing to play right now.`);
  }, [requestPlay, feedback]);

  const openAward = (w) => navigate(`/award/${w.id}`);
  const openTarget = (w) => navigate(w.type === 'artist' ? `/artist/${w.targetId}` : `/song/${w.targetId}`);

  const [latest, ...earlier] = rows;
  const visible = earlier.slice(0, shown);
  const maxDate = getLastCompletedPeriodEnd(period);

  return (
    <section className="chw" aria-label="Winners">
      {before && (
        <p className="chw-jump">
          Showing winners from {latest?.label || 'that date'} back.{' '}
          <button type="button" className="chx-link" onClick={() => onPickDate(null)}>Back to the latest</button>
        </p>
      )}

      {loading ? (
        <div className="chw-skeleton" aria-busy="true" aria-label="Loading past winners">
          <div className="chw-skeleton-card" />
          {[0, 1, 2].map((i) => <div key={i} className="chw-skeleton-row" />)}
        </div>
      ) : error ? (
        <div className="chx-empty" role="alert">
          <p>{error}</p>
          <button type="button" className="chx-btn" onClick={retry}>Try again</button>
        </div>
      ) : !latest ? (
        <div className="chx-empty">
          <p className="chx-empty-title">No {award} yet in {placeLabel}</p>
          <p>When this {words.noun} closes, its #1 lands here.</p>
        </div>
      ) : (
        <>
          <article className={`chw-latest${latest.quiet ? ' is-quiet' : ''}`}>
            {latest.artwork && <div className="chw-latest-glow" aria-hidden="true" style={{ backgroundImage: `url(${latest.artwork})` }} />}
            <div className="chw-latest-head">
              <span className="chw-medal" aria-hidden="true"><Star /></span>
              <p className="chw-latest-award">{award}</p>
              <p className="chw-latest-when">{latest.label}</p>
            </div>
            <div className="chw-latest-body">
              <button type="button" className="chw-latest-art-btn" onClick={() => openTarget(latest)} aria-label={`Open ${latest.name}`} tabIndex={-1}>
                <Art src={latest.artwork} label={latest.name} className={`chw-latest-art${latest.type === 'artist' ? ' is-round' : ''}`} />
              </button>
              <div className="chw-latest-text">
                <h2 className="chw-latest-name"><button type="button" onClick={() => openTarget(latest)}>{latest.name}</button></h2>
                {latest.artistName && <p className="chw-latest-artist">{latest.artistName}</p>}
                <div className="chw-tags">
                  {latest.streak > 1 && <span className="chw-tag chw-tag--streak">{streakText(latest.streak)}</span>}
                  {latest.quiet && <span className="chw-tag">Quiet {words.noun} · decided on score</span>}
                </div>
              </div>
            </div>
            <div className="chw-latest-actions">
              {latest.id && (
                <button type="button" className="chx-btn chx-btn--solid" onClick={() => openAward(latest)}>See the award card</button>
              )}
              <button type="button" className="chx-icon-btn" onClick={() => play(latest)} aria-label={`Play ${latest.name}`}>
                <PlayGlyph />
              </button>
            </div>
          </article>

          <div className="chw-earlier-head">
            <h2 className="chw-earlier-title">Earlier {words.nouns}</h2>
            <div className="chw-date">
              <span className="chw-date-icon" aria-hidden="true"><CalendarGlyph /></span>
              <IntervalDatePicker
                interval={period}
                value={before}
                onChange={onPickDate}
                maxDate={maxDate}
                minDate={MIN_DATE}
                placeholder="Go to a date"
              />
            </div>
          </div>

          {earlier.length === 0 ? (
            <p className="chw-none">No earlier {words.nouns} yet.</p>
          ) : (
            <ul className="chw-list">
              {visible.map((w) => {
                const open = openId === w.id;
                return (
                  <li key={w.id || w.awardDate} className={`chw-row${open ? ' is-open' : ''}${w.quiet ? ' is-quiet' : ''}`}>
                    <button
                      type="button"
                      className="chw-row-btn"
                      aria-expanded={open}
                      onClick={() => setOpenId(open ? null : w.id)}
                    >
                      <span className="chw-row-when">{w.label}</span>
                      <Art src={w.artwork} label={w.name} className={`chw-row-art${w.type === 'artist' ? ' is-round' : ''}`} />
                      <span className="chw-row-main">
                        <span className="chw-row-name">{w.name}</span>
                        <span className="chw-row-sub">
                          {[
                            w.artistName,
                            w.streak > 1 ? streakText(w.streak) : null,
                            w.quiet ? `Quiet ${words.noun}` : null,
                          ].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="chw-row-chev"><Chevron /></span>
                    </button>
                    {open && (
                      <FinalTop winner={w} period={period} genre={genre} jurisdictionId={jurisdictionId} onAward={openAward} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {earlier.length > shown && (
            <button type="button" className="chx-btn chx-btn--wide" onClick={() => setShown((n) => n + PAGE)}>
              Show {Math.min(PAGE, earlier.length - shown)} more {words.nouns}
            </button>
          )}
        </>
      )}
    </section>
  );
};

// ── The desktop Live tab's side column ──────────────────────────────────────

export const RecentWinners = ({ type, period, genre, jurisdictionId, onAll }) => {
  const navigate = useNavigate();
  const { loading, error, rows } = useWinners({ type, period, genre, jurisdictionId, before: null });
  const words = wordsFor(period);
  if (loading || error || rows.length === 0) return null;
  const [latest, ...rest] = rows;

  return (
    <aside className="chx-aside" aria-label="Recent winners">
      <div className="chx-aside-card">
        <p className="chx-aside-kicker">Last {words.noun}&apos;s winner</p>
        <div className="chx-aside-latest">
          <Art src={latest.artwork} label={latest.name} className={`chx-aside-art${latest.type === 'artist' ? ' is-round' : ''}`} />
          <div className="chx-aside-text">
            <p className="chx-aside-name">{latest.name}</p>
            <p className="chx-aside-sub">
              {[latest.artistName, latest.streak > 1 ? `${latest.streak} ${words.nouns} running` : null].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        {latest.id && (
          <button type="button" className="chx-link" onClick={() => navigate(`/award/${latest.id}`)}>See the award card →</button>
        )}
      </div>
      {rest.length > 0 && (
        <div className="chx-aside-list">
          {rest.slice(0, 4).map((w) => (
            <div key={w.id || w.awardDate} className="chx-aside-row">
              <span className="chx-aside-when">{w.label}</span>
              <Art src={w.artwork} label={w.name} className={`chx-aside-row-art${w.type === 'artist' ? ' is-round' : ''}`} />
              <span className="chx-aside-text">
                <span className="chx-aside-row-name">{w.name}</span>
                {w.artistName && <span className="chx-aside-sub">{w.artistName}</span>}
              </span>
            </div>
          ))}
          <button type="button" className="chx-link chx-aside-all" onClick={onAll}>All winners →</button>
        </div>
      )}
    </aside>
  );
};

export default ChartsWinners;

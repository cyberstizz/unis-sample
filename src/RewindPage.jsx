// src/RewindPage.jsx
//
// Rewind — /rewind/:year. The year-end recap: tap-through story cards, then
// one share card. Counts Jan 1 to Nov 30 and opens Dec 1
// (GET /v1/stats/rewind/:year, ListeningStatsService.rewind).
//
// Full screen, drawn in a portal on <body> so the app's layout can't clip it.
// Tap the right side (or →) for next, the left side (or ←) to go back,
// Escape or ✕ to close. Real numbers only: no AI stories. Reduce motion:
// no fade between cards.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { apiCall } from './components/axiosInstance';
import { useAuth } from './context/AuthContext';
import { useFeedback, errorMessage } from './context/FeedbackContext';
import { buildUrl } from './utils/buildUrl';
import { shareStatsCard } from './utils/statsCard';
import { durationLabel, count, plural, MONTHS, logoForTheme } from './utils/statsFormat';
import './rewindPage.scss';

const ANGLES = [160, 200, 140, 180, 120, 220, 170];

export default function RewindPage() {
  const { year: yearParam } = useParams();
  const year = Number(yearParam);
  const navigate = useNavigate();
  const feedback = useFeedback();
  const { theme } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [i, setI] = useState(0);
  const [sharing, setSharing] = useState(false);
  const stageRef = useRef(null);

  useEffect(() => {
    let alive = true;
    apiCall({ method: 'get', url: `/v1/stats/rewind/${year}`, useCache: false })
      .then((res) => { if (alive) setData(res.data); })
      .catch((err) => { if (alive) setError(errorMessage(err, 'Your Rewind didn’t load. Try again.')); });
    return () => { alive = false; };
  }, [year]);

  useEffect(() => { stageRef.current?.focus(); }, [data]);

  const close = useCallback(() => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/stats');
  }, [navigate]);

  // ── The cards, from the data ──
  const slides = [];
  if (data?.enough) {
    const secs = data.listenedSeconds;
    slides.push({ key: 'intro' });
    slides.push({ key: 'numbers', secs });
    if (data.topArtists?.length) slides.push({ key: 'artist' });
    if (data.topSongs?.length) slides.push({ key: 'songs' });
    if (data.local) slides.push({ key: 'local' });
    if (data.votes?.cast || data.dayOnes?.spots) slides.push({ key: 'votes' });
    slides.push({ key: 'share' });
  }
  const last = Math.max(0, slides.length - 1);
  const at = Math.min(i, last);
  const slide = slides[at];

  const next = () => setI((v) => Math.min(last, v + 1));
  const prev = () => setI((v) => Math.max(0, v - 1));

  const onKey = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  };

  const share = async () => {
    if (!data || sharing) return;
    setSharing(true);
    try {
      const secs = data.listenedSeconds;
      const result = await shareStatsCard({
        title: `Rewind ${year}`,
        dates: `Jan 1 – Nov 30, ${year}`,
        artists: (data.topArtists || []).map((a) => a.name),
        song: data.topSongs?.[0]?.title || '',
        bigStat: secs ? { value: durationLabel(secs), label: 'listened' } : { value: count(data.plays), label: 'plays' },
        localStat: data.local ? { value: `${data.local.percent}%`, label: `${data.local.areaName} artists` } : null,
        logoSrc: logoForTheme(theme),
      }, `unis-rewind-${year}.png`);
      if (result === 'downloaded') feedback.success('Your Rewind card is downloaded, ready to post');
    } catch (err) {
      feedback.error(errorMessage(err, 'The card didn’t make it. Try again.'));
    } finally {
      setSharing(false);
    }
  };

  const top = data?.topArtists?.[0];
  const streak = data?.streak;
  const streakLine = streak && top && String(streak.artistId) === String(top.id)
    ? ` Your longest streak was ${streak.days} days in a row, in ${MONTHS[Number(String(streak.start).slice(5, 7)) - 1]}.`
    : '';

  let body = null;
  if (error) {
    body = <div className="rw-msg"><p>{error}</p><button type="button" className="rw-btn" onClick={close}>Close</button></div>;
  } else if (!data) {
    body = <div className="rw-msg" aria-busy="true"><p>Getting your year ready…</p></div>;
  } else if (!data.enough) {
    body = (
      <div className="rw-msg">
        <div className="rw-k">Rewind {year}</div>
        <p>Rewind needs {data.minPlays} plays in the year. You had {plural(data.plays, 'play', 'plays')} from Jan 1 to Nov 30.</p>
        <button type="button" className="rw-btn" onClick={() => navigate('/stats')}>See your stats</button>
      </div>
    );
  } else if (slide) {
    switch (slide.key) {
      case 'intro':
        body = (
          <div>
            <div className="rw-k">Your {year} on Unis</div>
            <div className="rw-serif rw-hero">Rewind</div>
            <p className="rw-p">Jan 1 to Nov 30. Only you see this until you share it.</p>
          </div>
        );
        break;
      case 'numbers':
        body = slide.secs ? (
          <div>
            <div className="rw-k">This year you listened for</div>
            <div className="rw-big rw-big--xl">{durationLabel(slide.secs)}</div>
            <p className="rw-p">That’s {count(Math.round(slide.secs / 60))} minutes across {plural(data.plays, 'play', 'plays')} and {plural(data.artists, 'artist', 'artists')}.</p>
          </div>
        ) : (
          <div>
            <div className="rw-k">This year you played</div>
            <div className="rw-big rw-big--xl">{count(data.plays)}</div>
            <p className="rw-p">songs for 30 seconds or more, across {plural(data.artists, 'artist', 'artists')}.</p>
          </div>
        );
        break;
      case 'artist':
        body = (
          <div>
            <div className="rw-k">Your #1 artist</div>
            <div className="rw-artist" aria-hidden="true">
              {top.photoUrl ? <img src={buildUrl(top.photoUrl)} alt="" /> : null}
            </div>
            <div className="rw-big">{top.name}</div>
            <p className="rw-p">{plural(top.plays, 'play', 'plays')}.{streakLine}</p>
          </div>
        );
        break;
      case 'songs':
        body = (
          <div>
            <div className="rw-k">Your top songs</div>
            <ol className="rw-songs">
              {data.topSongs.map((s, n) => (
                <li key={s.id}>
                  <span className="rw-serif rw-songs__n">{n + 1}</span>
                  <span><span className="rw-songs__t">{s.title}</span><span className="rw-songs__a">{s.artistName}</span></span>
                </li>
              ))}
            </ol>
          </div>
        );
        break;
      case 'local':
        body = (
          <div>
            <div className="rw-k">Your {data.local.areaName}</div>
            <div className="rw-big rw-big--xxl">{data.local.percent}%</div>
            <p className="rw-p">
              of your year was artists from your own area. {count(data.local.localArtists)} of your {plural(data.artists, 'artist', 'artists')} are from {data.local.areaName}.
            </p>
          </div>
        );
        break;
      case 'votes':
        body = (
          <div>
            <div className="rw-k">Your votes</div>
            {data.votes?.cast ? (
              <div className="rw-big">{plural(data.votes.cast, 'vote', 'votes')}.<br />{count(data.votes.won)} of your picks won their race.</div>
            ) : (
              <div className="rw-big">Day one, every time.</div>
            )}
            {data.dayOnes?.spots ? (
              <p className="rw-p">
                You were a First fan on {plural(data.dayOnes.spots, 'song', 'songs')}
                {data.dayOnes.calledIt ? `, and called it on ${count(data.dayOnes.calledIt)} of them before they won.` : '.'}
              </p>
            ) : null}
          </div>
        );
        break;
      default:
        body = (
          <div className="rw-final">
            <div className="rw-card">
              <div className="rw-serif rw-card__t">Rewind {year}</div>
              <dl className="rw-card__grid">
                <div><dt>Top artist</dt><dd>{top?.name || '—'}</dd></div>
                <div><dt>Top song</dt><dd>{data.topSongs?.[0]?.title || '—'}</dd></div>
                <div><dt>{data.listenedSeconds ? 'Listened' : 'Plays'}</dt><dd>{data.listenedSeconds ? durationLabel(data.listenedSeconds) : count(data.plays)}</dd></div>
                <div><dt>Local</dt><dd>{data.local ? `${data.local.percent}% ${data.local.areaName}` : '—'}</dd></div>
              </dl>
            </div>
            <button type="button" className="rw-btn rw-btn--white" onClick={share} disabled={sharing}>{sharing ? 'Making your card…' : 'Share my Rewind'}</button>
            <button type="button" className="rw-btn" onClick={() => setI(0)}>Watch again</button>
          </div>
        );
    }
  }

  const angle = ANGLES[at % ANGLES.length];
  const showNav = !!(data?.enough && slide);

  return createPortal(
    <div
      className="rw"
      role="dialog"
      aria-modal="true"
      aria-label={`Rewind ${year}`}
      style={{ '--rw-angle': `${angle}deg` }}
      onKeyDown={onKey}
    >
      <div className="rw-stage" ref={stageRef} tabIndex={-1}>
        {showNav && (
          <div className="rw-bars" aria-hidden="true">
            {slides.map((s, n) => <span key={s.key} className={n <= at ? 'is-on' : ''} />)}
          </div>
        )}
        <div className="rw-top">
          <span className="rw-top__t">Rewind {year}</span>
          <button type="button" className="rw-close" aria-label="Close Rewind" onClick={close}><X size={18} aria-hidden="true" /></button>
        </div>

        <div className="rw-body" key={at} aria-live="polite">{body}</div>

        {showNav && at < last && (
          <>
            <button type="button" className="rw-tap rw-tap--prev" aria-label="Previous" onClick={prev} disabled={at === 0} />
            <button type="button" className="rw-tap rw-tap--next" aria-label="Next" onClick={next} />
            <div className="rw-hint" aria-hidden="true">{at === 0 ? 'Tap to start' : 'Tap the right side for next, left to go back'}</div>
          </>
        )}
        {showNav && at === last && at > 0 && (
          <button type="button" className="rw-tap rw-tap--prev rw-tap--edge" aria-label="Previous" onClick={prev} />
        )}
      </div>
    </div>,
    document.body,
  );
}

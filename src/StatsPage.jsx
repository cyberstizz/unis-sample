// src/StatsPage.jsx
//
// Your stats — /stats. A listener's own numbers, private to them.
//
// Designed with Scout → Sketch → Ship (canvas "Unis — Your Stats & Rewind").
// Two periods: the last 4 weeks (like Spotify's Listening stats) and this
// year (like Apple Music Replay). What only Unis shows: how local your
// listening is, your votes and how many picks won, your Day ones spots, and
// the artist you support. Only real plays count, and any song or artist can be
// hidden from your stats (kids' songs, sleep sounds) without touching anything
// else. Share makes a story-size picture (utils/statsCard.js).
//
// Data: GET /v1/stats/me?period=weeks|year (ListeningStatsService). Listening
// time comes from the player's ListenMeter; until it has reported anything
// for the period, the first tile shows plays instead.

import React, { useCallback, useContext, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MoreHorizontal, Share2, Play, BarChart3 } from 'lucide-react';
import Layout from './layout';
import { PlayerContext } from './context/playercontext';
import { useAuth } from './context/AuthContext';
import { apiCall } from './components/axiosInstance';
import { useFeedback, errorMessage } from './context/FeedbackContext';
import { buildUrl } from './utils/buildUrl';
import { songToTrack } from './utils/songTrack';
import { shareStatsCard } from './utils/statsCard';
import {
  rangeLabel, durationLabel, perDayLabel, count, plural, shortDate, MONTHS, logoForTheme,
} from './utils/statsFormat';
import './statsPage.scss';

const AVATAR_COLORS = ['#7a3df0', '#e2524b', '#1f8a70', '#c98a14', '#2f6fd6'];

const toTrack = (s) => songToTrack({
  songId: s.id, fileUrl: s.fileUrl, artworkUrl: s.artworkUrl, title: s.title,
  artist: { username: s.artistName, userId: s.artistId },
}, 'stats');

function RowMenu({ label, openLabel, onOpen, onHide }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if (e.type === 'mousedown' && e.target.closest?.('.us-menu-wrap')) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <span className="us-menu-wrap">
      <button type="button" className="us-ic" aria-label={`Options for ${label}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal size={17} aria-hidden="true" />
      </button>
      {open && (
        <span className="us-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onOpen(); }}>{openLabel}</button>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onHide(); }}>Hide from my stats</button>
        </span>
      )}
    </span>
  );
}

export default function StatsPage() {
  const navigate = useNavigate();
  const feedback = useFeedback();
  const { theme } = useAuth();
  const { requestPlay, requestPlayCollection } = useContext(PlayerContext);
  const [period, setPeriod] = useState('weeks');
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState([]);
  const [rewinds, setRewinds] = useState([]);
  const [sharing, setSharing] = useState(false);

  const load = useCallback(async (p) => {
    setFailed(false);
    try {
      const res = await apiCall({ method: 'get', url: `/v1/stats/me?period=${p}`, useCache: false });
      setData(res.data);
    } catch (err) {
      console.warn('[Stats] action=load status=fail', err?.message);
      setFailed(true);
    }
  }, []);

  const loadHidden = useCallback(async () => {
    try {
      const res = await apiCall({ method: 'get', url: '/v1/stats/hidden', useCache: false });
      setHidden(Array.isArray(res.data) ? res.data : []);
    } catch { /* the list just stays as it was */ }
  }, []);

  useEffect(() => { setData(null); load(period); }, [period, load]);
  useEffect(() => {
    loadHidden();
    apiCall({ method: 'get', url: '/v1/stats/rewind/status', useCache: false })
      .then((res) => setRewinds(res.data?.years || []))
      .catch(() => {});
  }, [loadHidden]);

  const setHiddenState = async (type, id, name, hide) => {
    try {
      if (hide) await apiCall({ method: 'post', url: '/v1/stats/hidden', data: { type, id } });
      else await apiCall({ method: 'delete', url: `/v1/stats/hidden/${type}/${id}` });
      await Promise.all([load(period), loadHidden()]);
      if (hide) {
        feedback.info(`${name} is hidden from your stats`, {
          action: { label: 'Undo', onClick: () => setHiddenState(type, id, name, false) },
        });
      } else {
        feedback.success(`${name} is back in your stats`);
      }
    } catch (err) {
      feedback.error(errorMessage(err, 'That didn’t save. Try again.'));
    }
  };

  const year = period === 'year';
  const enough = data?.enough;
  const secs = data?.listenedSeconds;

  const share = async () => {
    if (!data || !enough || sharing) return;
    setSharing(true);
    try {
      const to = data.to ? new Date(`${data.to}T12:00:00`) : new Date();
      const result = await shareStatsCard({
        title: year ? `My ${to.getFullYear()} so far` : 'My last 4 weeks',
        dates: rangeLabel(data.from, data.to),
        artists: (data.topArtists || []).map((a) => a.name),
        song: data.topSongs?.[0]?.title || '',
        bigStat: secs ? { value: durationLabel(secs), label: 'listened' } : { value: count(data.plays), label: 'plays' },
        localStat: data.local ? { value: `${data.local.percent}%`, label: `${data.local.areaName} artists` } : null,
        logoSrc: logoForTheme(theme),
      }, year ? 'unis-my-year.png' : 'unis-my-4-weeks.png');
      if (result === 'downloaded') feedback.success('Your stats card is downloaded, ready to post');
    } catch (err) {
      feedback.error(errorMessage(err, 'The card didn’t make it. Try again.'));
    } finally {
      setSharing(false);
    }
  };

  const tiles = data && enough ? [
    secs
      ? { label: 'Listening time', value: durationLabel(secs), sub: perDayLabel(secs, data.days) }
      : { label: 'Plays', value: count(data.plays), sub: 'each one 30 seconds or more' },
    secs
      ? { label: 'Plays', value: count(data.plays), sub: 'each one 30 seconds or more' }
      : { label: 'Songs', value: count(data.songs), sub: 'different songs played' },
    { label: 'Artists', value: count(data.artists), sub: 'different artists played' },
    { label: 'New to you', value: count(data.newArtists), sub: 'artists you heard for the first time' },
  ] : [];

  const highlights = [];
  if (data?.streak) {
    highlights.push({
      title: `${data.streak.days}-day streak`,
      sub: year
        ? `Your longest: ${data.streak.artistName}, from ${shortDate(data.streak.start)}`
        : `You played ${data.streak.artistName} ${data.streak.days} days in a row`,
    });
  }
  if (data?.topGenre) highlights.push({ title: `Top genre: ${data.topGenre.name}`, sub: `${data.topGenre.percent}% of your plays` });
  if (!year && data?.newFind) {
    highlights.push({ title: `New find: ${data.newFind.artistName}`, sub: `First play ${shortDate(data.newFind.firstDate)} · now #${data.newFind.rank}` });
  }
  if (year && data?.bestMonth) {
    highlights.push({ title: `Biggest month: ${MONTHS[data.bestMonth.month - 1]}`, sub: plural(data.bestMonth.plays, 'play', 'plays') });
  }

  const songs = data?.topSongs || [];
  const playAll = () => {
    const tracks = songs.map(toTrack).filter(Boolean);
    if (tracks.length) requestPlayCollection({ tracks, title: 'Your top songs' });
  };

  return (
    <Layout>
      <div className="us-page">
        <header className="us-head">
          <div className="us-head__text">
            <h1 className="us-title">Your <em>stats</em></h1>
            <p className="us-range">
              {data ? `${rangeLabel(data.from, data.to, year)} · ` : ''}Only you can see this.
            </p>
          </div>
          <div className="us-tabs" role="tablist" aria-label="Period">
            <button type="button" role="tab" aria-selected={!year} className={`us-tab ${!year ? 'is-on' : ''}`} onClick={() => setPeriod('weeks')}>Last 4 weeks</button>
            <button type="button" role="tab" aria-selected={year} className={`us-tab ${year ? 'is-on' : ''}`} onClick={() => setPeriod('year')}>This year</button>
          </div>
          {enough && (
            <button type="button" className="us-btn us-btn--primary us-share" onClick={share} disabled={sharing} aria-label="Share your stats">
              <Share2 size={16} aria-hidden="true" /><span>{sharing ? 'Making…' : 'Share'}</span>
            </button>
          )}
        </header>

        {failed && (
          <div className="us-card us-empty">
            <p className="us-empty__title">Your stats didn’t load.</p>
            <button type="button" className="us-btn" onClick={() => load(period)}>Try again</button>
          </div>
        )}

        {!failed && !data && (
          <div className="us-grid4" aria-busy="true" aria-label="Loading your stats">
            {[0, 1, 2, 3].map((i) => <div key={i} className="us-card us-ghost" />)}
          </div>
        )}

        {data && !enough && (
          <div className="us-card us-empty">
            <BarChart3 size={26} aria-hidden="true" />
            <p className="us-empty__title">Your stats show up after {data.minPlays} plays.</p>
            <p className="us-empty__text">
              {plural(data.plays, 'play', 'plays')} so far {year ? 'this year' : 'in the last 4 weeks'}. Every song you play for 30 seconds counts.
            </p>
            <div className="us-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (data.plays / data.minPlays) * 100)}%` }} /></div>
            <button type="button" className="us-btn us-btn--primary" onClick={() => navigate('/discover')}>Find something to play</button>
          </div>
        )}

        {data && enough && (
          <>
            <div className="us-grid4">
              {tiles.map((t) => (
                <div key={t.label} className="us-card us-tile">
                  <div className="us-lab">{t.label}</div>
                  <div className="us-big">{t.value}</div>
                  {t.sub && <div className="us-sub">{t.sub}</div>}
                </div>
              ))}
            </div>

            <div className="us-grid2">
              <section className="us-card" aria-labelledby="us-ta">
                <h2 id="us-ta" className="us-h2">Top artists</h2>
                <ol className="us-list">
                  {(data.topArtists || []).map((a, i) => (
                    <li key={a.id} className="us-row">
                      <span className="us-rank">{i + 1}</span>
                      <Link to={`/artist/${a.id}`} className="us-row__main">
                        <span className="us-avatar" style={a.photoUrl ? undefined : { background: AVATAR_COLORS[i % AVATAR_COLORS.length] }} aria-hidden="true">
                          {a.photoUrl ? <img src={buildUrl(a.photoUrl)} alt="" loading="lazy" /> : (a.name || '?').slice(0, 2).toUpperCase()}
                        </span>
                        <span className="us-row__text">
                          <span className="us-row__name">{a.name}</span>
                          <span className="us-row__meta">{plural(a.plays, 'play', 'plays')}</span>
                        </span>
                      </Link>
                      <RowMenu
                        label={a.name}
                        openLabel="Go to artist"
                        onOpen={() => navigate(`/artist/${a.id}`)}
                        onHide={() => setHiddenState('artist', a.id, a.name, true)}
                      />
                    </li>
                  ))}
                </ol>
              </section>

              <section className="us-card" aria-labelledby="us-ts">
                <div className="us-h2row">
                  <h2 id="us-ts" className="us-h2">Top songs</h2>
                  <button type="button" className="us-btn us-btn--small" onClick={playAll}><Play size={14} aria-hidden="true" />Play all</button>
                </div>
                <ol className="us-list">
                  {songs.map((s, i) => (
                    <li key={s.id} className="us-row">
                      <span className="us-rank">{i + 1}</span>
                      <button type="button" className="us-row__main" onClick={() => { const t = toTrack(s); if (t?.url) requestPlay(t); }} aria-label={`Play ${s.title} by ${s.artistName}`}>
                        <span className="us-art" aria-hidden="true">
                          {s.artworkUrl ? <img src={buildUrl(s.artworkUrl)} alt="" loading="lazy" /> : null}
                        </span>
                        <span className="us-row__text">
                          <span className="us-row__name">{s.title}</span>
                          <span className="us-row__meta">{s.artistName} · {plural(s.plays, 'play', 'plays')}</span>
                        </span>
                      </button>
                      <RowMenu
                        label={s.title}
                        openLabel="Go to song"
                        onOpen={() => navigate(`/song/${s.id}`)}
                        onHide={() => setHiddenState('song', s.id, s.title, true)}
                      />
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <div className="us-grid4">
              {data.local && (
                <div className="us-card us-tile">
                  <div className="us-lab">Your {data.local.areaName}</div>
                  <div className="us-big">{data.local.percent}%</div>
                  <div className="us-sub">of your plays were artists from your area</div>
                  <div className="us-bar" aria-hidden="true"><span style={{ width: `${data.local.percent}%` }} /></div>
                </div>
              )}
              {data.votes && (
                <div className="us-card us-tile">
                  <div className="us-lab">Your votes</div>
                  <div className="us-big">{count(data.votes.cast)}</div>
                  <div className="us-sub">
                    {data.votes.cast ? `votes cast · ${count(data.votes.won)} of your picks won their race` : 'Vote in today’s race to see your picks here'}
                  </div>
                </div>
              )}
              {data.dayOnes && (
                <div className="us-card us-tile">
                  <div className="us-lab">Day ones</div>
                  <div className="us-big">{count(data.dayOnes.spots)}</div>
                  <div className="us-sub">
                    {data.dayOnes.spots
                      ? `First fans ${data.dayOnes.spots === 1 ? 'spot' : 'spots'}${data.dayOnes.calledIt ? ` · Called it on ${count(data.dayOnes.calledIt)}` : ''}`
                      : 'Be one of the first ten to hear a new song'}
                  </div>
                </div>
              )}
              {data.supporting && (
                <div className="us-card us-tile">
                  <div className="us-lab">You support</div>
                  <Link to={`/artist/${data.supporting.id}`} className="us-support">
                    <span className="us-avatar us-avatar--lg" aria-hidden="true" style={data.supporting.photoUrl ? undefined : { background: AVATAR_COLORS[0] }}>
                      {data.supporting.photoUrl ? <img src={buildUrl(data.supporting.photoUrl)} alt="" loading="lazy" /> : (data.supporting.name || '?').slice(0, 2).toUpperCase()}
                    </span>
                    <span className="us-support__name">{data.supporting.name}</span>
                  </Link>
                  <div className="us-sub">
                    {data.supporting.plus ? 'Half of your Unis Plus goes to them every month.' : 'The artist you support on Unis.'}
                  </div>
                </div>
              )}
            </div>

            {highlights.length > 0 && (
              <section className="us-card us-highlights" aria-labelledby="us-hl">
                <h2 id="us-hl" className="us-h2 us-h2--serif">Highlights</h2>
                {highlights.map((h) => (
                  <div key={h.title} className="us-hl">
                    <div className="us-hl__title">{h.title}</div>
                    <div className="us-sub">{h.sub}</div>
                  </div>
                ))}
              </section>
            )}
          </>
        )}

        {rewinds.length > 0 && (
          <section className="us-rewinds" aria-labelledby="us-rw">
            <h2 id="us-rw" className="us-h2">Rewind</h2>
            <div className="us-rewinds__row">
              {rewinds.map((y) => (
                <Link key={y} to={`/rewind/${y}`} className="us-rewind-card" aria-label={`Watch Rewind ${y}`}>
                  <span>{y}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {hidden.length > 0 && (
          <section className="us-card us-hidden" aria-labelledby="us-hd">
            <h2 id="us-hd" className="us-h2">Hidden from your stats</h2>
            <p className="us-sub">Hiding only changes your stats and Rewind. The plays still count for the artist and the race.</p>
            <ul className="us-hidden__list">
              {hidden.map((h) => (
                <li key={`${h.type}-${h.id}`}>
                  <span>{h.name} · {h.type}</span>
                  <button type="button" className="us-btn us-btn--small" onClick={() => setHiddenState(h.type, h.id, h.name, false)}>Show again</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Layout>
  );
}

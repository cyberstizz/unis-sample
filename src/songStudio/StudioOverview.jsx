// src/songStudio/StudioOverview.jsx
// Song studio → Overview: one song's numbers.
//
//   period switch (Today · 7 days · 30 days · Year · All time) + listener filter
//   four tiles: plays, listeners, plays per listener, played to the end
//   Plays by day (hour / day / week / month buckets from the server, zero-filled)
//   From listener to supporter: every bar on the same track, % of listeners
//   Where plays come from
//
// One read: GET /v1/artist-analytics/artist/{artistId}/song/{songId}/funnel
//   ?period=&gender=&age=&jurisdictionId=   (ArtistFanbaseService.getSongFunnel)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FilterIcon, RetryIcon } from '../icons/UnisIcons';
import { apiCall } from '../components/axiosInstance';
import { fmt } from './studioUtils';

const PERIODS = [
  { key: 'today', label: 'Today', short: 'Today', prev: 'yesterday', days: 0 },
  { key: 'week', label: '7 days', short: '7 d', prev: 'the 7 days before', days: 7 },
  { key: 'month', label: '30 days', short: '30 d', prev: 'the 30 days before', days: 30 },
  { key: 'year', label: 'Year', short: 'Year', prev: 'the year before', days: 365 },
  { key: 'all', label: 'All time', short: 'All', prev: null, days: null },
];

const GENDERS = [
  ['all', 'All genders'], ['male', 'Men'], ['female', 'Women'], ['non-binary', 'Non-binary'], ['unknown', 'Not given'],
];
const AGES = [
  ['all', 'All ages'], ['13-17', '13–17'], ['18-24', '18–24'], ['25-34', '25–34'], ['35-44', '35–44'], ['45+', '45 and up'], ['unknown', 'Not given'],
];

const STAGES = [
  { key: 'listeners', label: 'Listened', tip: 'People who played this song long enough for the play to count (15 seconds or a quarter of the song). Each person counts once.' },
  { key: 'likers', label: 'Liked it', tip: 'People who liked this song.' },
  { key: 'voters', label: 'Voted for it', tip: 'People who spent a vote on this song in a race.' },
  { key: 'followers', label: 'Follow you', tip: 'Your followers who have played this song.' },
  { key: 'supporters', label: 'Support you', tip: 'People who chose you as their artist and have played this song.' },
];

const SOURCE_LABELS = {
  feed: 'Feed',
  jurisdiction: 'Neighborhood pages',
  song: 'Song page',
  playlist: 'Playlists',
  share: 'Shared links',
  shared: 'Shared links',
  artist: 'Your artist page',
  profile: 'Listener profiles',
  'profile-support': 'Listener profiles',
  dashboard: 'Your dashboard',
  'dashboard-support': 'Your dashboard',
  search: 'Search',
  unknown: 'Direct or unknown',
};
const sourceLabel = (s) => SOURCE_LABELS[s] || String(s || 'unknown').replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;

function rangeLabel(period) {
  const p = PERIODS.find((x) => x.key === period);
  if (!p || p.days === null) return 'All time';
  if (p.days === 0) return 'Today';
  const now = new Date();
  const from = new Date(now);
  from.setDate(now.getDate() - p.days);
  return `${dayLabel(from)} – ${dayLabel(now)}`;
}

// Buckets arrive as text: "2026-12-20" or "2026-12-20T14:00". Read the parts
// directly so no timezone shifts the label.
function bucketLabel(t, unit) {
  const [y, m, d] = String(t).slice(0, 10).split('-').map(Number);
  if (!y) return String(t);
  if (unit === 'hour') {
    const h = Number(String(t).slice(11, 13));
    if (Number.isNaN(h)) return '';
    const hh = h % 12 === 0 ? 12 : h % 12;
    return `${hh} ${h < 12 ? 'AM' : 'PM'}`;
  }
  if (unit === 'month') return `${MONTHS[m - 1]} ${y}`;
  if (unit === 'week') return `Week of ${MONTHS[m - 1]} ${d}`;
  return `${MONTHS[m - 1]} ${d}`;
}

const BEST_WORD = { hour: 'Best hour', day: 'Best day', week: 'Best week', month: 'Best month' };

function niceMax(n) {
  if (n <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(n));
  const f = n / p;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return step * p;
}

const Delta = ({ value }) => {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!n) return <span className="sso-delta">no change</span>;
  return <span className={`sso-delta ${n > 0 ? 'is-up' : 'is-down'}`}>{n > 0 ? '+' : '−'}{fmt(Math.abs(n))}</span>;
};

const Question = ({ id, open, onToggle, label }) => (
  <button type="button" className="ss-q" aria-expanded={open} aria-controls={id} aria-label={label} onClick={onToggle}>?</button>
);

const StudioOverview = ({ artistId, songId }) => {
  const [period, setPeriod] = useState('month');
  const [gender, setGender] = useState('all');
  const [age, setAge] = useState('all');
  const [place, setPlace] = useState('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [openTip, setOpenTip] = useState(null);
  const [allSources, setAllSources] = useState(false);
  const filterRef = useRef(null);

  const load = useCallback(async () => {
    if (!artistId || !songId) return;
    setLoading(true);
    setError(false);
    try {
      const params = new URLSearchParams({ period });
      if (gender !== 'all') params.set('gender', gender);
      if (age !== 'all') params.set('age', age);
      if (place !== 'all') params.set('jurisdictionId', place);
      const res = await apiCall({
        url: `/v1/artist-analytics/artist/${artistId}/song/${songId}/funnel?${params.toString()}`,
        method: 'get',
        useCache: false,
      });
      setData(res.data || null);
    } catch (err) {
      console.error('[SongStudio] song stats failed:', err);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [artistId, songId, period, gender, age, place]);

  useEffect(() => { load(); }, [load]);

  // The filter panel closes on an outside click or Escape (without closing the studio).
  useEffect(() => {
    if (!filtersOpen) return undefined;
    const onDown = (e) => { if (!filterRef.current?.contains(e.target)) setFiltersOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [filtersOpen]);

  const stage = (key) => (data?.funnel || []).find((s) => s.key === key) || { value: 0, delta: null };
  const plays = stage('plays');
  const listeners = stage('listeners');
  const listenerCount = Number(listeners.value || 0);
  const completion = Number(data?.completion?.completionRate || 0);
  const ratio = Number(data?.repeatListenRatio || 0);
  const p = PERIODS.find((x) => x.key === period);
  const places = data?.availableJurisdictions || [];

  const filterSummary = [
    gender !== 'all' ? GENDERS.find(([k]) => k === gender)?.[1] : null,
    age !== 'all' ? AGES.find(([k]) => k === age)?.[1] : null,
    place !== 'all' ? places.find((j) => String(j.id) === String(place))?.name : null,
  ].filter(Boolean);

  const series = useMemo(() => (data?.series || []).map((b) => ({ t: b.t, plays: Number(b.plays || 0) })), [data]);
  const unit = data?.seriesUnit || 'day';
  const peak = series.reduce((best, b) => (b.plays > (best?.plays ?? -1) ? b : best), null);
  const top = niceMax(peak?.plays || 0);
  const hasPlays = series.some((b) => b.plays > 0);

  const sources = [...(data?.sources || [])].sort((a, b) => Number(b.count) - Number(a.count));
  const sourceTotal = sources.reduce((n, s) => n + Number(s.count || 0), 0);
  const shownSources = allSources ? sources : sources.slice(0, 6);

  const tip = (key) => ({
    id: `sso-tip-${key}`,
    open: openTip === key,
    onToggle: () => setOpenTip((t) => (t === key ? null : key)),
  });

  return (
    <div className="sso">
      <div className="sso-controls">
        <div className="ss-seg" role="group" aria-label="Period">
          {PERIODS.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-pressed={period === x.key}
              className={period === x.key ? 'is-on' : ''}
              onClick={() => setPeriod(x.key)}
            >
              <span className="ss-seg__long">{x.label}</span>
              <span className="ss-seg__short" aria-hidden="true">{x.short}</span>
            </button>
          ))}
        </div>

        <div className="sso-filter" ref={filterRef}>
          <button
            type="button"
            className={`ss-btn ss-btn--quiet sso-filter__btn ${filterSummary.length ? 'is-set' : ''}`}
            aria-expanded={filtersOpen}
            aria-haspopup="dialog"
            aria-label={filterSummary.length ? `Listeners: ${filterSummary.join(', ')}` : 'Filter listeners'}
            onClick={() => setFiltersOpen((o) => !o)}
          >
            <FilterIcon size={16} />
            <span className="sso-filter__text">{filterSummary.length ? filterSummary.join(' · ') : 'Everyone'}</span>
          </button>
          {filtersOpen && (
            <div
              className="sso-pop"
              role="dialog"
              aria-label="Filter listeners"
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setFiltersOpen(false); } }}
            >
              <label className="sso-pop__field">
                <span>Gender</span>
                <select value={gender} onChange={(e) => setGender(e.target.value)}>
                  {GENDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="sso-pop__field">
                <span>Age</span>
                <select value={age} onChange={(e) => setAge(e.target.value)}>
                  {AGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="sso-pop__field">
                <span>Where they live</span>
                <select value={place} onChange={(e) => setPlace(e.target.value)} disabled={places.length === 0}>
                  <option value="all">Everywhere</option>
                  {places.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                </select>
              </label>
              <div className="sso-pop__actions">
                <button type="button" className="ss-btn ss-btn--quiet" onClick={() => { setGender('all'); setAge('all'); setPlace('all'); }} disabled={!filterSummary.length}>
                  Show everyone
                </button>
                <button type="button" className="ss-btn ss-btn--primary" onClick={() => setFiltersOpen(false)}>Done</button>
              </div>
            </div>
          )}
        </div>

        <span className="sso-range">{rangeLabel(period)}</span>
      </div>

      {error ? (
        <div className="ss-state">
          <p>Couldn&apos;t load this song&apos;s numbers.</p>
          <button type="button" className="ss-btn ss-btn--quiet" onClick={load}><RetryIcon size={16} /> Try again</button>
        </div>
      ) : (
        <div className={`sso-content ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
          <div className="sso-tiles">
            <div className="sso-tile">
              <span className="sso-tile__label">Plays</span>
              <strong className="sso-tile__value">{loading && !data ? '—' : fmt(plays.value)}</strong>
              <Delta value={plays.delta} />
            </div>
            <div className="sso-tile">
              <span className="sso-tile__label">Listeners</span>
              <strong className="sso-tile__value">{loading && !data ? '—' : fmt(listeners.value)}</strong>
              <Delta value={listeners.delta} />
            </div>
            <div className="sso-tile">
              <span className="sso-tile__label">Plays per listener</span>
              <strong className="sso-tile__value">{listenerCount > 0 ? `${ratio.toFixed(1)}×` : '—'}</strong>
              <span className="sso-tile__note">{ratio >= 1.5 ? 'People come back to it' : 'Each listener'}</span>
            </div>
            <div className="sso-tile">
              <span className="sso-tile__label">Played to the end</span>
              <strong className="sso-tile__value">{Number(plays.value || 0) > 0 ? `${Math.round(completion)}%` : '—'}</strong>
              <span className="sso-tile__note">of plays</span>
            </div>
          </div>
          {p?.prev && <p className="sso-compare">Green and red numbers compare with {p.prev}.</p>}

          <section className="ss-card" aria-labelledby="sso-chart-h">
            <div className="ss-card__head">
              <h3 id="sso-chart-h">Plays by {unit === 'hour' ? 'hour' : unit}</h3>
              <Question {...tip('chart')} label="What counts as a play" />
              <span className="ss-card__aside">
                {hasPlays && peak ? `${BEST_WORD[unit] || 'Best'}: ${bucketLabel(peak.t, unit)}, ${fmt(peak.plays)} ${peak.plays === 1 ? 'play' : 'plays'}` : ''}
              </span>
            </div>
            {openTip === 'chart' && (
              <p id="sso-tip-chart" className="ss-tip">A play counts once someone listens for 15 seconds or a quarter of the song, whichever comes first. Replays count too.</p>
            )}
            {hasPlays ? (
              <>
                <div className="sso-chart">
                  <div className="sso-chart__y" aria-hidden="true"><span>{fmt(top)}</span><span>{fmt(top / 2)}</span><span>0</span></div>
                  <div
                    className="sso-chart__plot"
                    role="img"
                    aria-label={`Plays by ${unit}, ${rangeLabel(period)}. ${BEST_WORD[unit] || 'Best'}: ${bucketLabel(peak.t, unit)} with ${fmt(peak.plays)}.`}
                  >
                    {series.map((b) => (
                      <span
                        key={b.t}
                        className={`sso-bar ${b === peak ? 'is-best' : ''}`}
                        style={{ height: `${(b.plays / top) * 100}%` }}
                        title={`${bucketLabel(b.t, unit)}: ${fmt(b.plays)} ${b.plays === 1 ? 'play' : 'plays'}`}
                      />
                    ))}
                  </div>
                </div>
                <div className="sso-chart__x" aria-hidden="true">
                  <span>{bucketLabel(series[0].t, unit)}</span>
                  {series.length > 2 && <span>{bucketLabel(series[Math.floor(series.length / 2)].t, unit)}</span>}
                  <span>{bucketLabel(series[series.length - 1].t, unit)}</span>
                </div>
              </>
            ) : (
              <p className="ss-empty">{loading ? 'Loading…' : 'No plays in this period yet. When people play this song, they show up here.'}</p>
            )}
          </section>

          <div className="sso-two">
            <section className="ss-card" aria-labelledby="sso-journey-h">
              <div className="ss-card__head">
                <h3 id="sso-journey-h">From listener to supporter</h3>
                <Question {...tip('journey')} label="How this is counted" />
              </div>
              {openTip === 'journey' && (
                <p id="sso-tip-journey" className="ss-tip">How many of this song&apos;s listeners went on to like it, vote for it, follow you and choose you as their artist. Each person counts once.</p>
              )}
              {listenerCount > 0 ? (
                <ul className="sso-rows">
                  {STAGES.map((s, i) => {
                    const st = stage(s.key);
                    const value = Number(st.value || 0);
                    const pct = i === 0 ? 100 : Math.round((value / listenerCount) * 100);
                    return (
                      <li key={s.key} className="sso-row" title={s.tip}>
                        <div className="sso-row__top">
                          <span className="sso-row__label">{s.label}</span>
                          {i > 0 && <span className="sso-row__pct">{pct}%{i === 1 ? ' of listeners' : ''}</span>}
                          <span className="sso-row__fill" />
                          <strong className="sso-row__value">{fmt(value)}</strong>
                          <Delta value={st.delta} />
                        </div>
                        <div className="ss-track"><span style={{ width: `${Math.max(value > 0 ? 1.5 : 0, Math.min(100, (value / listenerCount) * 100))}%` }} className={s.key === 'supporters' ? 'is-strong' : ''} /></div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="ss-empty">{loading ? 'Loading…' : 'Nobody has played this song in this period yet.'}</p>
              )}
              {listenerCount > 0 && <p className="ss-foot">Follow and Support count only people who played this song.</p>}
            </section>

            <section className="ss-card" aria-labelledby="sso-sources-h">
              <div className="ss-card__head">
                <h3 id="sso-sources-h">Where plays come from</h3>
                <Question {...tip('sources')} label="What each source means" />
              </div>
              {openTip === 'sources' && (
                <p id="sso-tip-sources" className="ss-tip">The page someone was on when they pressed play. Neighborhood pages are the place pages and charts.</p>
              )}
              {sourceTotal > 0 ? (
                <>
                  <ul className="sso-rows">
                    {shownSources.map((s) => {
                      const count = Number(s.count || 0);
                      const pct = Math.round((count / sourceTotal) * 100);
                      return (
                        <li key={s.source} className="sso-row">
                          <div className="sso-row__top">
                            <span className="sso-row__label">{sourceLabel(s.source)}</span>
                            <span className="sso-row__fill" />
                            <span className="sso-row__count">{fmt(count)}</span>
                            <strong className="sso-row__value">{pct}%</strong>
                          </div>
                          <div className="ss-track"><span style={{ width: `${Math.max(1.5, pct)}%` }} /></div>
                        </li>
                      );
                    })}
                  </ul>
                  {sources.length > 6 && (
                    <button type="button" className="ss-link" onClick={() => setAllSources((v) => !v)}>
                      {allSources ? 'Show fewer' : `Show ${sources.length - 6} more`}
                    </button>
                  )}
                </>
              ) : (
                <p className="ss-empty">{loading ? 'Loading…' : 'No plays in this period yet.'}</p>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudioOverview;

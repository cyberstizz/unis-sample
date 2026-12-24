// src/artistFans/FansTab.jsx
// The artist dashboard's Fans tab (Dec 2026 craft pass, Drop 3; canvas "Unis
// artist dashboard craft pass", page "Drop 3 · Fans").
//
// Three moments: how far the music reaches (FanStream), who stands with the
// artist (FanCrowd), where they are (FanMap). Then how people listen.
//
// Colour: the stream wears the featured song's cover. Everything else, the
// stage lights and the map included, follows the user's theme.
//
// GET /v1/artist-analytics/artist/{id}/fanbase?period&gender&age&jurisdictionId
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { FilterIcon } from '../icons/UnisIcons';
import { apiCall } from '../components/axiosInstance';
import useArtworkPalette from '../hooks/useArtworkPalette';
import FanStream from './FanStream';
import FanCrowd from './FanCrowd';
import FanMap from './FanMap';
import { fmt, plural, rgb, useThemeColours, useWidth } from './fansUtils';
import './artistFans.scss';

const PERIODS = [
  { key: 'today', label: 'Today', short: 'Today', heard: 'heard you today', of: 'your plays today' },
  { key: 'week', label: '7 days', short: '7d', heard: 'heard you this week', of: 'your plays in 7 days' },
  { key: 'month', label: '30 days', short: '30d', heard: 'heard you this month', of: 'your plays in 30 days' },
  { key: 'year', label: 'Year', short: 'Year', heard: 'heard you this year', of: 'your plays this year' },
  { key: 'all', label: 'All time', short: 'All', heard: null, of: 'all your plays' },
];
const GENDERS = [['all', 'All genders'], ['male', 'Men'], ['female', 'Women'], ['non-binary', 'Non-binary'], ['unknown', 'Not given']];
const AGES = [['all', 'All ages'], ['13-17', '13 to 17'], ['18-24', '18 to 24'], ['25-34', '25 to 34'], ['35-44', '35 to 44'], ['45+', '45 and up'], ['unknown', 'Not given']];

const STAGES = [
  { key: 'listeners', all: 'Listened', now: 'Listened' },
  { key: 'likers', all: 'Liked a song', now: 'Liked a song' },
  { key: 'voters', all: 'Voted for you', now: 'Voted for you' },
  { key: 'followers', all: 'Follow you', now: 'Followed you' },
  { key: 'supporters', all: 'Support you', now: 'Backed you' },
];

const SOURCES = {
  feed: 'Feed', jurisdiction: 'Neighborhood pages', song: 'Song page', playlist: 'Playlists', share: 'Shared links', shared: 'Shared links',
  artist: 'Artist page', profile: 'Listener profiles', 'profile-support': 'Listener profiles', dashboard: 'Your dashboard', 'dashboard-support': 'Your dashboard',
  search: 'Search', unknown: 'Direct',
};
const sourceName = (s) => SOURCES[s] || String(s || 'unknown').replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

// "1 in 7" of everyone who listened. More than half reads better as a share.
const odds = (n, listeners) => {
  if (!listeners) return '';
  if (!n) return 'nobody yet';
  if (n > listeners) return '';
  const x = Math.round(listeners / n);
  return x < 2 ? `${Math.round((n / listeners) * 100)}% of listeners` : `1 in ${fmt(x)}`;
};

const Change = ({ value }) => {
  const n = Number(value || 0);
  if (!n) return <>same as last time</>;
  return <><span className={n > 0 ? 'is-up' : 'is-down'}>{n > 0 ? '+' : '−'}{fmt(Math.abs(n))}</span> on last time</>;
};

// ── Moment 1: the stream ───────────────────────────────────────────────────
const Reach = ({ data, loading, error, onRetry, period, picked, setPicked, filters, setFilters, cover }) => {
  const [ref, width] = useWidth();
  const [open, setOpen] = useState(false);
  const filterRef = useRef(null);
  const palette = useArtworkPalette(cover);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!filterRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const by = Object.fromEntries((data?.funnel || []).map((s) => [s.key, s]));
  const values = STAGES.map((s) => Number(by[s.key]?.value || 0));
  const [listeners, , , , backers] = values;
  const places = data?.availableJurisdictions || [];
  const p = PERIODS.find((x) => x.key === period);
  const allTime = period === 'all';
  const narrow = width > 0 && width < 620;
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));

  const chosen = [
    filters.gender !== 'all' && GENDERS.find(([k]) => k === filters.gender)?.[1],
    filters.age !== 'all' && AGES.find(([k]) => k === filters.age)?.[1],
    filters.place !== 'all' && places.find((j) => String(j.id) === String(filters.place))?.name,
  ].filter(Boolean).join(', ');

  const who = listeners === 1 ? '1 person' : `${fmt(listeners)} people`;
  let title = allTime ? `${who} ${listeners === 1 ? 'has' : 'have'} heard you.` : `${who} ${p.heard}.`;
  let sub = '';
  if (backers) sub = allTime ? `${fmt(backers)} of them chose to back you.` : `${fmt(backers)} ${backers === 1 ? 'person' : 'people'} started backing you.`;
  if (!data) title = error ? 'Couldn’t load your fans.' : 'Counting your listeners…';
  else if (!listeners) {
    title = chosen ? 'No one matches that yet.' : allTime ? 'Your first listener is out there.' : 'Quiet so far.';
    sub = chosen ? 'Try fewer filters or a longer time.' : allTime ? 'Share a song and watch this fill with light.' : 'Try a longer time.';
  }

  const text = STAGES.map((s, i) => ({
    key: s.key,
    value: fmt(values[i]),
    label: allTime ? s.all : s.now,
    note: allTime ? (i === 0 ? (narrow ? 'pressed play' : 'everyone who pressed play') : odds(values[i], listeners)) : <Change value={by[s.key]?.delta} />,
  }));
  const label = `${fmt(listeners)} listeners narrowing to ${plural(backers, 'supporter')}`;
  const col = width / 5;

  return (
    <section
      ref={ref}
      className={`af-flow ${narrow ? 'is-narrow' : ''} ${data && !listeners ? 'is-empty' : ''} ${loading && data ? 'is-loading' : ''}`}
      style={palette.ready ? { '--af-glow': palette.glow, '--af-a1': `color-mix(in oklab, ${palette.rest1}, ${palette.rest2} 50%)`, '--af-a2': palette.rest2 } : undefined}
      aria-labelledby="af-flow-h"
      aria-busy={loading}
    >
      <div className="af-flow__head">
        <div className="af-flow__say">
          <h2 className="af-h1" id="af-flow-h">{title}</h2>
          {sub && <p>{sub}</p>}
          {error && <button type="button" className="artist-btn artist-btn--primary" onClick={onRetry}><RefreshCw size={16} aria-hidden="true" /> Try again</button>}
        </div>
        <div className="af-flow__tools">
          <div className="af-seg" role="group" aria-label="Period">
            {PERIODS.map((x) => (
              <button key={x.key} type="button" aria-pressed={picked === x.key} aria-label={x.label} className={picked === x.key ? 'is-on' : ''} onClick={() => setPicked(x.key)}>
                {narrow ? x.short : x.label}
              </button>
            ))}
          </div>
          <div className="af-filter" ref={filterRef}>
            <button type="button" className={`af-filter__btn ${chosen ? 'is-set' : ''}`} aria-expanded={open} aria-haspopup="dialog" aria-label={chosen ? `Listeners: ${chosen}` : 'Filter listeners'} onClick={() => setOpen((o) => !o)}>
              <FilterIcon size={17} tone="on" />{!narrow && <span>{chosen || 'Everyone'}</span>}
            </button>
            {open && (
              <div className="af-filter__pop" role="dialog" aria-label="Filter listeners">
                <label>Gender<select value={filters.gender} onChange={set('gender')}>{GENDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label>Age<select value={filters.age} onChange={set('age')}>{AGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label>
                  Where they live
                  <select value={filters.place} onChange={set('place')} disabled={!places.length}>
                    <option value="all">Everywhere</option>
                    {places.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                  </select>
                </label>
                <div>
                  {chosen && <button type="button" className="af-quiet" onClick={() => setFilters({ gender: 'all', age: 'all', place: 'all' })}>Show everyone</button>}
                  <button type="button" className="artist-btn artist-btn--primary" onClick={() => setOpen(false)}>Done</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {data && listeners > 0 && width > 0 && (
        <div className="af-flow__art">
          {narrow
            ? <FanStream vertical width={width} height={540} stops={[50, 154, 258, 362, 466]} values={values} thick={Math.min(164, width * 0.46)} centre={width * 0.28} label={label} />
            : <FanStream width={width} height={304} stops={[0, 1, 2, 3, 4].map((i) => Math.round(28 + i * col + 70))} values={values} thick={206} centre={158} label={label} />}
          <ol className="af-stages">
            {text.map((s, i) => (
              <li key={s.key} style={narrow ? { top: 18 + i * 104 } : { left: 28 + i * col, width: col - 30 }}>
                <b>{s.value}</b><span>{s.label}</span><small>{s.note}</small>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
};

// ── How they listen ────────────────────────────────────────────────────────
const MAX_SOURCES = 6;

const Listening = ({ data, period }) => {
  const p = PERIODS.find((x) => x.key === period);
  const plays = Number(data.totalPlays || 0);
  if (!plays) return null;
  const done = Math.round(Number(data.completion?.completionRate || 0));
  const each = Number(data.repeatListenRatio || 0);
  const eachText = each % 1 < 0.05 || each % 1 > 0.95 ? fmt(Math.round(each)) : each.toFixed(1);

  const merged = {};
  (data.sources || []).forEach((s) => { const n = sourceName(s.source); merged[n] = (merged[n] || 0) + Number(s.count || 0); });
  const sorted = Object.entries(merged).sort((a, b) => b[1] - a[1]);
  const shown = sorted.length > MAX_SOURCES
    ? [...sorted.slice(0, MAX_SOURCES - 1), ['Other', sorted.slice(MAX_SOURCES - 1).reduce((n, s) => n + s[1], 0)]]
    : sorted;
  const total = shown.reduce((n, s) => n + s[1], 0);
  const shade = (i) => `color-mix(in srgb, var(--unis-tint), var(--unis-surface-2, #111624) ${i * 15}%)`;
  const C = 2 * Math.PI * 54;

  return (
    <div className="af-listen">
      <section className="af-panel af-finish" aria-label="How they listen">
        <svg viewBox="0 0 128 128" role="img" aria-label={`${done}% of plays reach the end`}>
          <circle cx="64" cy="64" r="54" />
          {done > 0 && <circle cx="64" cy="64" r="54" className="is-on" strokeDasharray={`${(C * done) / 100} ${C}`} transform="rotate(-90 64 64)" />}
          <text x="64" y="74" textAnchor="middle">{done}%</text>
        </svg>
        <div>
          <p><b>Play it to the end</b>of {p.of}</p>
          {each > 0 && <p><b>{eachText} {eachText === '1' ? 'play' : 'plays'} each</b>{each >= 1.5 ? 'They come back for more.' : 'Most play you once so far.'}</p>}
        </div>
      </section>
      {total > 0 && (
        <section className="af-panel" aria-labelledby="af-src-h">
          <div className="af-panel__head"><h3 id="af-src-h">Where they press play</h3><span>Of {plural(plays, 'play')}</span></div>
          <div className="af-src" aria-hidden="true">{shown.map(([n, c], i) => <i key={n} style={{ flexGrow: c, background: shade(i) }} />)}</div>
          <ul className="af-src__key">
            {shown.map(([n, c], i) => (
              <li key={n}><i style={{ background: shade(i) }} aria-hidden="true" />{n}<b>{Math.round((c / total) * 100)}%</b></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

// ── The tab ────────────────────────────────────────────────────────────────
const FansTab = ({ artistId, featuredCover, canEdit = true }) => {
  const theme = useThemeColours();
  const [period, setPeriod] = useState('all');
  const [filters, setFilters] = useState({ gender: 'all', age: 'all', place: 'all' });
  const [state, setState] = useState({ data: null, loading: true, error: false, period: 'all' });

  const load = useCallback(() => {
    let stale = false;
    setState((s) => ({ ...s, loading: true, error: false }));
    const q = new URLSearchParams({ period });
    if (filters.gender !== 'all') q.set('gender', filters.gender);
    if (filters.age !== 'all') q.set('age', filters.age);
    if (filters.place !== 'all') q.set('jurisdictionId', filters.place);
    apiCall({ url: `/v1/artist-analytics/artist/${artistId}/fanbase?${q}`, method: 'get', useCache: false })
      .then((res) => { if (!stale) setState({ data: res.data || null, loading: false, error: false, period }); })
      .catch((err) => {
        console.error('Fans failed:', err);
        if (!stale) setState({ data: null, loading: false, error: true, period });
      });
    return () => { stale = true; };
  }, [artistId, period, filters]);
  useEffect(() => load(), [load]);

  return (
    <div className="af" style={{ '--af-lit': rgb(theme.lit) }}>
      <Reach {...state} onRetry={load} picked={period} setPicked={setPeriod} filters={filters} setFilters={setFilters} cover={featuredCover} />
      <FanCrowd artistId={artistId} canMessage={canEdit} />
      <FanMap artistId={artistId} theme={theme} />
      {state.data && <Listening data={state.data} period={state.period} />}
    </div>
  );
};

export default FansTab;

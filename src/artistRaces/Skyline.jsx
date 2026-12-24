// src/artistRaces/Skyline.jsx
// How high the artist stands in every place they belong to, home to the whole
// of Unis. Each place is a tower, taller with more artists in it; the lit
// floor is the artist's rank, and the top floor is 1st.
//
//   GET /v1/artist-analytics/artist/{id}/territory-rank   (computed each night)
import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { fmt, plural, seeded, useWidth } from '../artistFans/fansUtils';
import { ordinal } from './racesUtils';

const PERIODS = [
  { key: 'today', label: 'Yesterday' }, // ranks are staged nightly, for the last full day
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
];

const box = (x, y, w, h) => `M${x.toFixed(1)} ${y.toFixed(1)}h${w}v${h}h-${w}z`;

function build(towers, width, phone) {
  const n = towers.length;
  const ground = phone ? 316 : 452;
  const reach = phone ? 232 : n > 3 ? 330 : 300;
  const pitch = Math.min(width / n, phone ? 130 : 330);
  const bw = Math.min(pitch * (phone ? 0.68 : 0.53), phone ? 74 : 150);
  const left = (width - pitch * n) / 2;
  const r = seeded(7);
  const between = (a, b) => a + (b - a) * r();

  // The rest of the city, far off.
  let far = '';
  let farLights = '';
  for (let x = -10; x < width + 20;) {
    const w = between(22, 58);
    const h = between(0.12, 0.42) * reach;
    far += box(x, ground - h, w, h);
    for (let k = 0; k < (w * h) / 420; k += 1) farLights += box(x + between(3, w - 6), ground - h + between(5, Math.max(6, h - 8)), 2, 3);
    x += w + between(-4, 6);
  }

  const most = Math.log(Math.max(...towers.map((t) => t.overallTotal || 1)) + 10);
  const least = Math.log(20);
  const list = towers.map((t, i) => {
    const cx = left + pitch * (i + 0.5);
    const total = Math.max(1, t.overallTotal || 1);
    const size = most > least ? Math.max(0, (Math.log(total + 10) - least) / (most - least)) : 1;
    const h = reach * (0.5 + 0.5 * size);
    const x = cx - bw / 2;
    const y = ground - h;
    const side = bw * 0.2;
    const floors = Math.floor((h - 14) / 13);
    const cols = Math.max(2, Math.floor((bw - 8) / 11));
    const pad = (bw - (cols * 11 - 4)) / 2;
    const mine = Math.min(floors - 1, Math.floor(((t.overallRank - 1) / total) * floors));
    // Windows in four strengths, one path each.
    const lit = ['', '', ''];
    let off = '';
    for (let a = 0; a < floors; a += 1) {
      if (a === mine) continue;
      for (let b = 0; b < cols; b += 1) {
        const d = box(x + pad + b * 11, y + 10 + a * 13, 7, 8);
        if (r() < 0.62 - (0.35 * a) / floors) lit[Math.floor(r() * 3)] += d; else off += d;
      }
    }
    return { t, cx, x, y, bw, side, lit, off, floor: y + 14 + mine * 13 };
  });
  return { ground, far, farLights, list, pitch };
}

const Skyline = ({ artistId, photoUrl, displayName }) => {
  const [state, setState] = useState({ data: null, loading: true, error: false });
  const [period, setPeriod] = useState('week');
  const [retry, setRetry] = useState(0);
  const [ref, width] = useWidth();

  useEffect(() => {
    let stale = false;
    setState((s) => ({ ...s, loading: true, error: false }));
    apiCall({ url: `/v1/artist-analytics/artist/${artistId}/territory-rank`, method: 'get', useCache: false })
      .then((res) => { if (!stale) setState({ data: res.data || null, loading: false, error: false }); })
      .catch((err) => {
        console.error('Territory rank failed:', err);
        if (!stale) setState({ data: null, loading: false, error: true });
      });
    return () => { stale = true; };
  }, [artistId, retry]);

  const phone = width > 0 && width < 700;
  const towers = useMemo(
    () => (state.data?.periods?.[period] || []).filter((t) => t.overallRank != null),
    [state.data, period]
  );
  const city = useMemo(() => (towers.length && width ? build(towers, width, phone) : null), [towers, width, phone]);

  let title = 'Your ranks land tonight.';
  let say = 'Every place you belong to is counted once a night. Come back tomorrow to see how high you stand.';
  if (state.loading) { title = 'Finding your floor…'; say = ''; }
  else if (state.error) { title = 'Couldn’t load your ranks.'; say = ''; }
  else if (towers.length) {
    const home = towers[0];
    const last = towers[towers.length - 1];
    const all = last.jurisdictionName === 'Unis' ? 'on all of Unis' : `in all of ${last.jurisdictionName}`;
    title = `${ordinal(home.overallRank)} in ${home.jurisdictionName}.`;
    if (towers.length === 2) title = <>{title}<br />{`${ordinal(last.overallRank)} ${last.jurisdictionName === 'Unis' ? 'on Unis' : `in ${last.jurisdictionName}`}.`}</>;
    if (towers.length > 2) title = `${ordinal(home.overallRank)} at home. ${ordinal(last.overallRank)} ${all}.`;
    say = 'Each tower is a place, and your light is your floor. The top floor is 1st.';
  }
  const genre = state.data?.genreName;
  const face = phone ? 32 : 44;

  return (
    <section className={`ar-sky ${phone ? 'is-phone' : ''} ${city ? '' : 'is-empty'}`} ref={ref} aria-labelledby="ar-sky-h" aria-busy={state.loading}>
      <div className="ar-sky__head">
        <div>
          <h2 className="af-h1" id="ar-sky-h">{title}</h2>
          {say && <p>{say}</p>}
          {state.error && <button type="button" className="artist-btn artist-btn--ghost" onClick={() => setRetry((n) => n + 1)}><RefreshCw size={16} aria-hidden="true" /> Try again</button>}
        </div>
        {state.data?.status === 'ok' && (
          <div className="af-seg" role="group" aria-label="Period">
            {PERIODS.map((p) => (
              <button key={p.key} type="button" aria-pressed={period === p.key} className={period === p.key ? 'is-on' : ''} onClick={() => setPeriod(p.key)}>{p.label}</button>
            ))}
          </div>
        )}
      </div>

      {city && (
        <div className="ar-city" style={{ height: phone ? 430 : 590 }}>
          <svg width={width} height={phone ? 430 : 590} aria-hidden="true">
            <defs>
              <linearGradient id="ar-tower" x1="0" y1="0" x2="0" y2="1"><stop className="ar-t0" /><stop offset="1" stopColor="#0e1428" /></linearGradient>
              <linearGradient id="ar-mirror" x1="0" y1="0" x2="0" y2="1"><stop className="ar-m0" /><stop offset="1" className="ar-m1" /></linearGradient>
              <filter id="ar-soft" x="-80%" y="-300%" width="260%" height="700%"><feGaussianBlur stdDeviation="13" /></filter>
            </defs>
            <path d={city.far} fill="#0d1326" />
            <path d={city.farLights} className="ar-far" />
            {city.list.map((b) => (
              <g key={b.t.jurisdictionId}>
                <path d={`M${b.x} ${city.ground}V${b.y}h${b.bw}V${city.ground}z`} fill="url(#ar-tower)" />
                <path d={`M${b.x + b.bw} ${city.ground}V${b.y}l${b.side} -${b.side * 0.55}V${city.ground}z`} fill="#0a0f1f" />
                <path d={`M${b.x} ${b.y}l${b.side} -${b.side * 0.55}h${b.bw}l-${b.side} ${b.side * 0.55}z`} className="ar-roof" />
                <path d={b.off} fill="#1b2542" opacity=".8" />
                {b.lit.map((d, i) => <path key={i} d={d} className="ar-lit" opacity={[0.3, 0.48, 0.66][i]} />)}
                <ellipse cx={b.cx} cy={b.floor} rx={b.bw * 0.95} ry="26" className="ar-lit" opacity=".75" filter="url(#ar-soft)" />
                <rect x={b.x - 3} y={b.floor - 6} width={b.bw + 6} height="13" rx="3" fill="#fff" />
                <path d={`M${b.x} ${city.ground}h${b.bw}l-6 60h-${b.bw - 12}z`} fill="url(#ar-mirror)" />
              </g>
            ))}
            <path d={`M0 ${city.ground}H${width}`} className="ar-street" />
          </svg>
          {city.list.map((b) => (
            <span key={b.t.jurisdictionId} className="ar-flag" aria-hidden="true" style={{ left: b.cx + b.bw * 0.1, top: b.y - b.bw * 0.11 - 10 - face, width: face, height: face }}>
              {photoUrl ? <img src={photoUrl} alt="" /> : String(displayName || '?').charAt(0).toUpperCase()}
            </span>
          ))}
          <ol>
            {city.list.map((b) => (
              <li key={b.t.jurisdictionId} style={{ left: b.cx, top: city.ground + 16, width: Math.min(city.pitch - 6, 190) }}>
                <b>{ordinal(b.t.overallRank)}</b>
                <strong>{b.t.jurisdictionName}</strong>
                <span>of {phone ? fmt(b.t.overallTotal) : plural(b.t.overallTotal, 'artist')}</span>
                {!phone && genre && b.t.genreRank != null && <span>{ordinal(b.t.genreRank)} in {genre}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
};

export default Skyline;

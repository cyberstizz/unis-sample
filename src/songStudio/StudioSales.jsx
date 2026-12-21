// src/songStudio/StudioSales.jsx
// Song studio → Sales: copies sold, what fans paid, what the artist made, the
// price, a running total over time and the days that sold.
//
// One read: GET /v1/artist-analytics/artist/{artistId}/song/{songId}/sales
//   { copies, grossCents, netCents, series: [{ day, copies, gross_cents, net_cents }] }
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RetryIcon } from '../icons/UnisIcons';
import { apiCall } from '../components/axiosInstance';
import { artistReceivesCents, formatCents } from '../utils/platformFee';
import { fmt, songIdOf } from './studioUtils';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const money = (cents) => `$${(Number(cents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayLabel = (s) => {
  const [y, m, d] = String(s || '').slice(0, 10).split('-').map(Number);
  return y ? `${MONTHS[m - 1]} ${d}` : '';
};

// Running total of what the artist made, as an area chart in the theme tint.
const MadeChart = ({ points }) => {
  const wrapRef = useRef(null);
  const [hover, setHover] = useState(null);
  const W = 640;
  const H = 200;
  const padL = 34;
  const padR = 12;
  const padT = 12;
  const padB = 14;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = points.length;
  const max = Math.max(...points.map((p) => p.total), 1);
  const top = Math.ceil(max / 100 / 5) * 5 * 100 || 500; // dollars, rounded up to $5 steps
  const x = (i) => (n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW);
  const y = (v) => padT + plotH - (v / top) * plotH;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.total).toFixed(1)}`).join(' ');
  const area = `${line} L${x(n - 1).toFixed(1)} ${padT + plotH} L${x(0).toFixed(1)} ${padT + plotH} Z`;

  const onMove = (e) => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r || n === 0) return;
    const fx = ((e.clientX - r.left) / r.width) * W;
    const i = n === 1 ? 0 : Math.round(((fx - padL) / plotW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  const h = hover !== null ? points[hover] : null;
  return (
    <div className="sss-chart" ref={wrapRef} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`What you've made from this song, adding up to ${money(points[n - 1].total)} by ${points[n - 1].label}`}
      >
        {[1, 0.5, 0].map((f) => (
          <g key={f}>
            <line x1={padL} x2={W - padR} y1={padT + plotH * (1 - f)} y2={padT + plotH * (1 - f)} className="sss-chart__grid" />
            <text x={0} y={padT + plotH * (1 - f) + 4} className="sss-chart__ylabel">{money(top * f).replace('.00', '')}</text>
          </g>
        ))}
        <path d={area} className="sss-chart__area" />
        <path d={line} className="sss-chart__line" />
        {points.map((p, i) => (
          <circle key={p.day} cx={x(i)} cy={y(p.total)} r={i === n - 1 || i === hover ? 5 : 3.5} className={`sss-chart__dot ${i === n - 1 ? 'is-last' : ''}`} />
        ))}
      </svg>
      {h && (
        <div className="sss-chart__tip" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(h.total) / H) * 100}%` }}>
          <strong>{money(h.total)}</strong>
          <span>{h.label} · {h.copies} {h.copies === 1 ? 'sale' : 'sales'}</span>
        </div>
      )}
      <div className="sss-chart__x" aria-hidden="true">
        <span>{points[0].label}</span>
        {n > 2 && <span>{points[Math.floor(n / 2)].label}</span>}
        {n > 1 && <span>{points[n - 1].label}</span>}
      </div>
    </div>
  );
};

const StudioSales = ({ artistId, song, canEdit, onChangePrice }) => {
  const songId = songIdOf(song);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [allDays, setAllDays] = useState(false);

  const load = useCallback(async () => {
    if (!artistId || !songId) return;
    setLoading(true);
    setError(false);
    try {
      const res = await apiCall({ url: `/v1/artist-analytics/artist/${artistId}/song/${songId}/sales`, method: 'get', useCache: false });
      setData(res.data || null);
    } catch (err) {
      console.error('[SongStudio] song sales failed:', err);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [artistId, songId]);

  useEffect(() => { load(); }, [load]);

  const points = useMemo(() => {
    let total = 0;
    return (data?.series || []).map((d) => {
      total += Number(d.net_cents || 0);
      return { day: d.day, label: dayLabel(d.day), copies: Number(d.copies || 0), net: Number(d.net_cents || 0), total };
    });
  }, [data]);

  const days = [...points].reverse();
  const shownDays = allDays ? days : days.slice(0, 4);

  const policy = song?.downloadPolicy || 'free';
  const price = Number(song?.downloadPrice || 0);

  return (
    <div className="sss">
      {error ? (
        <div className="ss-state">
          <p>Couldn&apos;t load this song&apos;s sales.</p>
          <button type="button" className="ss-btn ss-btn--quiet" onClick={load}><RetryIcon size={16} /> Try again</button>
        </div>
      ) : (
        <>
          <div className="sso-tiles sso-tiles--three" aria-busy={loading}>
            <div className="sso-tile">
              <span className="sso-tile__label">Copies sold</span>
              <strong className="sso-tile__value">{loading && !data ? '—' : fmt(data?.copies)}</strong>
            </div>
            <div className="sso-tile">
              <span className="sso-tile__label">Fans paid</span>
              <strong className="sso-tile__value">{loading && !data ? '—' : money(data?.grossCents)}</strong>
            </div>
            <div className="sso-tile sso-tile--theme">
              <span className="sso-tile__label">You made</span>
              <strong className="sso-tile__value">{loading && !data ? '—' : money(data?.netCents)}</strong>
            </div>
          </div>

          <div className="sss-price">
            <span>
              {policy === 'paid' && price > 0 && (
                <>Sells for <strong>{formatCents(price)}</strong>. You get <strong>{formatCents(artistReceivesCents(price))}</strong> of each sale, paid to your Stripe account.</>
              )}
              {policy === 'free' && 'Free to download, so it isn\u2019t for sale.'}
              {policy === 'unavailable' && 'Downloads are off, so it isn\u2019t for sale.'}
            </span>
            {canEdit && (
              <button type="button" className="ss-link" onClick={onChangePrice}>
                {policy === 'paid' ? 'Change price' : 'Set a price'}
              </button>
            )}
          </div>

          <section className="ss-card" aria-labelledby="sss-chart-h">
            <div className="ss-card__head"><h3 id="sss-chart-h">What you&apos;ve made from this song</h3></div>
            {points.length > 0
              ? <MadeChart points={points} />
              : <p className="ss-empty">{loading ? 'Loading…' : 'No sales yet. When fans buy this song, what you make adds up here.'}</p>}
          </section>

          {days.length > 0 && (
            <section className="sss-days" aria-labelledby="sss-days-h">
              <h3 id="sss-days-h">Days with sales</h3>
              <table className="sss-table">
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col" className="is-num">Copies</th>
                    <th scope="col" className="is-num">You made</th>
                  </tr>
                </thead>
                <tbody>
                  {shownDays.map((d) => (
                    <tr key={d.day}>
                      <th scope="row">{d.label}</th>
                      <td className="is-num">{fmt(d.copies)}</td>
                      <td className="is-num">{money(d.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {days.length > 4 && (
                <button type="button" className="ss-link" onClick={() => setAllDays((v) => !v)}>
                  {allDays ? 'Show fewer days' : `Show ${days.length - 4} earlier ${days.length - 4 === 1 ? 'day' : 'days'}`}
                </button>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default StudioSales;

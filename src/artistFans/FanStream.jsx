// src/artistFans/FanStream.jsx
// The funnel as one stream of light: everyone who listened at the wide end,
// the people who back the artist at the bright thread. Its width at each
// stage is drawn to scale. Runs left to right, or top to bottom on phones.
// It wears the featured song's cover, like the race card on Home.
import React, { useId, useMemo } from 'react';
import { seeded } from './fansUtils';

const MIN = 1.6; // a stage with nobody still leaves a faint thread

function build({ length, xs, values, thick, centre, vertical }) {
  const top = Math.max(1, ...values);
  const hs = values.map((v) => Math.max((thick * v) / top, MIN));
  const px = [-20, ...xs, length + 20];
  const ph = [hs[0], ...hs, hs[hs.length - 1]];
  const width = (x) => {
    for (let i = 0; i < px.length - 1; i += 1) {
      if (x <= px[i + 1]) {
        const t = (x - px[i]) / (px[i + 1] - px[i]);
        const e = t * t * (3 - 2 * t);
        return Math.exp(Math.log(ph[i]) * (1 - e) + Math.log(ph[i + 1]) * e);
      }
    }
    return ph[ph.length - 1];
  };
  const mid = (x) => centre + Math.sin((x / length) * 5.2 + 0.6) * thick * 0.05 * (1 - x / length);
  const P = (x, y) => (vertical ? `${y.toFixed(1)} ${x.toFixed(1)}` : `${x.toFixed(1)} ${y.toFixed(1)}`);
  const pts = Array.from({ length: 63 }, (_, i) => (length * i) / 60 - 6);
  const line = (f) => `M${pts.map((x) => P(x, f(x))).join(' L')}`;
  const body = `${line((x) => mid(x) - width(x) / 2)} L${[...pts].reverse().map((x) => P(x, mid(x) + width(x) / 2)).join(' L')}z`;

  const r = seeded(4);
  const between = (a, b) => a + (b - a) * r();
  const STRANDS = 34;
  const strands = Array.from({ length: STRANDS }, (_, k) => {
    const u = -1 + (2 * k) / (STRANDS - 1);
    const phase = r() * 6;
    const sway = between(0.02, 0.09);
    return {
      d: line((x) => mid(x) + (u * 0.94 + sway * Math.sin((x / length) * 11 + phase)) * (width(x) / 2)),
      tone: Math.floor(r() * 4),
      o: between(0.12, 0.5).toFixed(2),
      w: [0.7, 1, 1, 1.6][Math.floor(r() * 4)],
    };
  });

  // Wisps peel away between stages, only where people really dropped off.
  const wisps = [];
  xs.slice(0, -1).forEach((x, i) => {
    if (hs[i + 1] >= hs[i]) return;
    const gap = xs[i + 1] - x;
    for (let k = 0; k < (i === 0 ? 9 : 5); k += 1) {
      const side = k % 2 ? 1 : -1;
      const x0 = x + gap * between(-0.1, 0.35);
      const L = gap * between(0.55, 1);
      const y0 = mid(x0) + side * width(x0) * between(0.3, 0.48);
      const out = side * thick * between(0.04, 0.2) * (i === 0 ? 1 : 0.6);
      wisps.push({
        d: `M${P(x0, y0)} C${P(x0 + L * 0.4, y0)} ${P(x0 + L * 0.6, y0 + out)} ${P(x0 + L, y0 + out * 1.15)}`,
        w: between(0.8, 1.8).toFixed(1),
      });
    }
  });

  const sparks = Array.from({ length: 70 }, () => {
    const x = r() * length;
    const y = mid(x) + between(-0.55, 0.55) * width(x);
    return { x: (vertical ? y : x).toFixed(0), y: (vertical ? x : y).toFixed(0), r: between(0.8, 2.2).toFixed(1), o: between(0.4, 0.95).toFixed(2) };
  });
  return { body, strands, wisps, sparks };
}

const FanStream = ({ width, height, vertical = false, stops, values, thick, centre, label }) => {
  const id = useId().replace(/:/g, '');
  const length = vertical ? height : width;
  const key = values.join();
  const stopKey = stops.join();
  const art = useMemo(
    () => build({ length, xs: stopKey.split(',').map(Number), values: key.split(',').map(Number), thick, centre, vertical }),
    [length, stopKey, key, thick, centre, vertical]
  );
  const along = vertical ? { x1: 0, y1: 0, x2: 0, y2: 1 } : { x1: 0, y1: 0, x2: 1, y2: 0 };

  return (
    <svg className="af-stream" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <defs>
        <linearGradient id={`${id}s`} {...along}>
          <stop offset="0" className="af-stream__s0" />
          <stop offset=".3" className="af-stream__s1" />
          <stop offset=".6" className="af-stream__s2" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
        <filter id={`${id}a`} x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="26" /></filter>
        <filter id={`${id}b`} x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      <g fill="none" className="af-stream__wisps">
        {art.wisps.map((w, i) => <path key={i} d={w.d} strokeWidth={w.w} />)}
      </g>
      <path d={art.body} fill={`url(#${id}s)`} filter={`url(#${id}a)`} opacity=".7" />
      <path d={art.body} fill={`url(#${id}s)`} filter={`url(#${id}b)`} opacity=".8" />
      <path d={art.body} fill={`url(#${id}s)`} opacity=".5" />
      <g fill="none">
        {art.strands.map((s, i) => <path key={i} d={s.d} className={`af-stream__t${s.tone}`} strokeOpacity={s.o} strokeWidth={s.w} />)}
      </g>
      <g fill="#fff">
        {art.sparks.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fillOpacity={s.o} />)}
      </g>
    </svg>
  );
};

export default React.memo(FanStream);

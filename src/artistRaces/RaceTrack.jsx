// src/artistRaces/RaceTrack.jsx
// The race, drawn by points: everyone starts together and the further a light
// has travelled, the more points it has. Left to right, or upward on phones.
// The artist's own light wears the featured song's cover. Drawn once per
// board; nothing animates.
import React, { useId, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fmt, seeded } from '../artistFans/fansUtils';
import { ordinal } from './racesUtils';

const TONES = ['#6fc7b6', '#8fa0ff', '#e08a6a', '#c78fd8', '#7fb6e0'];
const LEAD = '#e8b45c';

function plan(runners, width, height, tall) {
  const length = tall ? height : width; // the way they run
  const most = Math.max(1, ...runners.map((r) => r.points));
  const from = tall ? 34 : 60;
  const to = tall ? length - 112 : width * (width < 960 ? 0.66 : 0.718);

  // Lanes across the track. On a phone the artist's own lane is wider.
  let lane;
  if (tall) {
    const share = runners.map((r) => (r.mine && !r.square ? 1.18 : 1));
    const all = share.reduce((a, b) => a + b, 0);
    const unit = Math.min(width / all, 96);
    let at = (width - unit * all) / 2;
    lane = share.map((s) => { const mid = at + (unit * s) / 2; at += unit * s; return mid; });
  } else {
    const gap = 78;
    const top = 44 + ((5 - runners.length) * gap) / 2;
    lane = runners.map((_, i) => top + i * gap);
  }

  const r = seeded(9);
  const between = (a, b) => a + (b - a) * r();
  const mid = (runners.length - 1) / 2;
  return runners.map((runner, i) => {
    const head = from + ((to - from) * runner.points) / most;
    const start = (tall ? width / 2 : height - 70) + (i - mid) * (tall ? 17 : 13);
    const settle = Math.min(head, to * 0.66);
    const ease = (x) => { const t = Math.min(1, Math.max(0, (x + 20) / (settle + 20))); return t * t * (3 - 2 * t); };
    const at = (x, off = 0) => { const e = ease(x); return start * (1 - e) + lane[i] * e + off * (0.35 + 0.65 * e); };
    const P = (x, y) => (tall ? `${y.toFixed(1)} ${(length - x).toFixed(1)}` : `${x.toFixed(1)} ${y.toFixed(1)}`);
    const xs = Array.from({ length: 37 }, (_, k) => -20 + ((head + 20) * k) / 36);
    const path = (off, skip = 0) => `M${xs.slice(skip).map((x) => P(x, at(x, off))).join(' L')}`;

    const mine = runner.mine;
    const thick = mine ? (tall ? 24 : 30) : 9;
    const n = mine ? 17 : 5;
    const strands = Array.from({ length: n }, (_, k) => ({
      d: path(((k / (n - 1)) * 2 - 1) * (thick / 2) + between(-1, 1), Math.floor(r() * 14)),
      w: mine ? [0.8, 1, 1.5][Math.floor(r() * 3)] : 1.1,
      o: between(0.5, 1).toFixed(2),
    }));
    const sparks = Array.from({ length: runner.points > 0 ? (mine ? 26 : 5) : 0 }, () => {
      const x = head * between(0.25, 1);
      const y = at(x, between(-thick * 0.6, thick * 0.6));
      return { x: (tall ? y : x).toFixed(0), y: (tall ? length - x : y).toFixed(0), r: between(0.8, 2).toFixed(1), o: between(0.4, 0.95).toFixed(2) };
    });
    const big = mine && !(tall && runner.square);
    const d = tall ? (big ? 64 : 42) : mine ? 92 : 60;
    return {
      runner, thick, strands, sparks, d,
      body: path(0),
      x: tall ? lane[i] : head,
      y: tall ? length - head : lane[i],
      tone: runner.rank === 1 ? LEAD : TONES[i % TONES.length],
      ends: tall ? { x1: 0, y1: length + 20, x2: 0, y2: length - head } : { x1: -20, y1: 0, x2: head, y2: 0 },
    };
  });
}

const Face = ({ runner }) => (runner.art
  ? <img src={runner.art} alt="" draggable="false" />
  : <span>{String(runner.name || '?').trim().charAt(0).toUpperCase()}</span>);

const RaceTrack = ({ runners, width, height, tall = false, label }) => {
  const id = useId().replace(/:/g, '');
  const lanes = useMemo(() => plan(runners, width, height, tall), [runners, width, height, tall]);

  return (
    <div className={`ar-track ${tall ? 'is-tall' : ''}`} style={{ height }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        <defs>
          <filter id={`${id}b`} x="0" y="0" width={width} height={height} filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="13" /></filter>
          {lanes.map((l, i) => (
            <linearGradient key={l.runner.id} id={`${id}${i}`} gradientUnits="userSpaceOnUse" {...l.ends}>
              <stop offset="0" stopOpacity="0" style={{ stopColor: l.runner.mine ? 'var(--ar-mine)' : l.tone }} />
              <stop offset=".45" stopOpacity={l.runner.mine ? 0.3 : 0.16} style={{ stopColor: l.runner.mine ? 'var(--ar-mine)' : l.tone }} />
              <stop offset="1" stopOpacity={l.runner.mine ? 1 : 0.75} style={{ stopColor: l.runner.mine ? 'var(--ar-mine-lit)' : l.tone }} />
            </linearGradient>
          ))}
        </defs>
        <g fill="none" strokeLinecap="round">
          {lanes.map((l, i) => (
            <g key={l.runner.id} stroke={`url(#${id}${i})`}>
              <path d={l.body} strokeWidth={l.thick * 1.5} filter={`url(#${id}b)`} opacity={l.runner.mine ? 0.85 : 0.55} />
              {l.runner.mine && <path d={l.body} strokeWidth={l.thick} opacity=".5" />}
              {l.strands.map((s, k) => <path key={k} d={s.d} strokeWidth={s.w} opacity={s.o} />)}
            </g>
          ))}
        </g>
        <g fill="#fff">
          {lanes.flatMap((l) => l.sparks.map((s, k) => <circle key={`${l.runner.id}${k}`} cx={s.x} cy={s.y} r={s.r} fillOpacity={s.o} />))}
        </g>
      </svg>
      <ol>
        {lanes.map(({ runner: p, x, y, d, tone }) => {
          const inner = (
            <>
              <span className="ar-head" style={{ width: d, height: d }}><Face runner={p} /></span>
              <span className="ar-who">
                <strong>{p.mine && !p.square ? 'You' : p.name}</strong>
                <span>{!tall && p.rank ? `${ordinal(p.rank)}, ` : ''}{fmt(p.points)}{tall ? <span className="sr-only"> points</span> : ` ${p.points === 1 ? 'point' : 'points'}`}</span>
              </span>
            </>
          );
          return (
            <li
              key={p.id}
              className={[p.mine ? 'is-mine' : '', p.square ? 'is-square' : ''].filter(Boolean).join(' ')}
              style={{ left: x, top: y, '--tone': tone, '--d': `${d}px`, '--room': `${Math.max(90, Math.floor(width - x - d / 2 - 34))}px` }}
            >
              {p.to ? <Link to={p.to} state={p.state}>{inner}</Link> : <div>{inner}</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default React.memo(RaceTrack);

// src/listener/Climb.jsx
// The level card on the listener's Home: Silver to Diamond as a climb, with
// the listener standing where their points put them.
import React, { useMemo } from 'react';
import { fmt, plural, seeded, useWidth } from '../artistFans/fansUtils';
import Face from './Face';
import { LEVELS, levelIndex } from './listenerUtils';

const WAYS = [['Invite a friend', 5], ['Vote', 2], ['Play a song', 1], ['Like a song', 1]];
const HEIGHT = 300;
const STAR = 'M0 -.34l.1 .23 .25 .03 -.19 .17 .06 .25 -.22 -.13 -.22 .13 .06 -.25 -.19 -.17 .25 -.03z';
const P = (n) => Math.round(n * 10) / 10;

// A point `t` of the way along the bend between two medals.
const along = ([a, b], [c, d], t) => {
  const m = (a + c) / 2;
  const q = 1 - t;
  const mix = (p0, p1, p2, p3) => q ** 3 * p0 + 3 * q * q * t * p1 + 3 * q * t * t * p2 + t ** 3 * p3;
  return [mix(a, m, m, c), mix(b, b, d, d)];
};
const line = (points) => `M${points.map(([x, y]) => `${P(x)} ${P(y)}`).join(' L')}`;
const steps = (a, b, from, to) => Array.from({ length: 31 }, (_, i) => along(a, b, from + ((to - from) * i) / 30));

const Climb = ({ score, name, photo }) => {
  const [ref, width] = useWidth();
  const small = width < 620;
  const at = levelIndex(score);
  const next = LEVELS[at + 1];
  const share = next ? (score - LEVELS[at].from) / (next.from - LEVELS[at].from) : 0;
  const r = small ? 19 : 30;
  const me = small ? 42 : 68;

  const art = useMemo(() => {
    if (!width) return null;
    const medals = small
      ? [[0.112, 236], [0.352, 202], [0.698, 126], [0.894, 48]].map(([x, y]) => [x * width, y])
      : [[0.093, 214], [0.321, 186], [0.642, 124], [0.905, 56]].map(([x, y]) => [x * width, y]);
    const done = [medals[0]];
    const rest = [];
    for (let i = 0; i < 3; i += 1) {
      if (i < at) done.push(...steps(medals[i], medals[i + 1], 0, 1));
      else if (i === at) {
        done.push(...steps(medals[i], medals[i + 1], 0, share));
        rest.push(...steps(medals[i], medals[i + 1], share, 1));
      } else rest.push(...steps(medals[i], medals[i + 1], 0, 1));
    }
    const rand = seeded(4);
    const sparks = share > 0.05 || at > 0
      ? Array.from({ length: 34 }, () => {
        const [x, y] = done[Math.floor(rand() * done.length)];
        return { x: P(x + (rand() - 0.5) * 10), y: P(y + (rand() - 0.5) * 18), r: P(0.7 + rand() * 1.1), o: P(0.3 + rand() * 0.6) };
      })
      : [];
    return { medals, done, rest, sparks, here: done[done.length - 1] };
  }, [width, small, at, share]);

  return (
    <section className="lx-climb" ref={ref} aria-labelledby="lx-climb-h">
      <div className="lx-climb__say">
        <h2 id="lx-climb-h">{next ? `${plural(next.from - score, 'point')} to ${next.name}.` : 'You’re Diamond.'}</h2>
        <p>{next ? `You have ${fmt(score)}.` : `The top, with ${fmt(score)} points.`}</p>
      </div>

      <div className="lx-climb__art" style={{ height: HEIGHT }}>
        {art && (
          <>
            <svg width={width} height={HEIGHT} fill="none" aria-hidden="true">
              <defs>
                {LEVELS.map((l) => <radialGradient key={l.id} id={`lx-m-${l.id}`} cx=".35" cy=".3" r=".9"><stop stopColor={l.light} /><stop offset="1" stopColor={l.dark} /></radialGradient>)}
                <linearGradient id="lx-hill" x1="0" y1="0" x2="0" y2="1"><stop className="lx-climb__hill" stopOpacity=".13" /><stop className="lx-climb__hill" offset="1" stopOpacity="0" /></linearGradient>
                <linearGradient id="lx-fade"><stop offset=".72" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
                <mask id="lx-hill-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={P(art.here[0])} height={HEIGHT}><rect width={P(art.here[0])} height={HEIGHT} fill="url(#lx-fade)" /></mask>
                <filter id="lx-glow" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="9" /></filter>
              </defs>
              {art.here[0] > art.medals[0][0] + 1 && <path d={`${line(art.done)} L${P(art.here[0])} ${HEIGHT} L${P(art.medals[0][0])} ${HEIGHT}Z`} fill="url(#lx-hill)" mask="url(#lx-hill-mask)" />}
              {art.rest.length > 0 && <path className="lx-climb__rest" d={line(art.rest)} />}
              {art.here[0] > art.medals[0][0] + 1 && <path className="lx-climb__light" d={line(art.done)} filter="url(#lx-glow)" />}
              <path className="lx-climb__line" d={line(art.done)} />
              {art.sparks.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" fillOpacity={s.o} />)}
              {LEVELS.map((l, i) => {
                const [x, y] = art.medals[i];
                const got = i <= at;
                return (
                  <g key={l.id} transform={`translate(${P(x)} ${y})`}>
                    <circle r={r + 9} fill={l.dark} opacity={got ? 0.28 : 0.12} />
                    <circle r={r} fill={`url(#lx-m-${l.id})`} opacity={got ? 1 : 0.42} />
                    <circle r={r * 0.62} stroke="rgba(20,20,30,.4)" strokeWidth="1.5" />
                    <path d={STAR} transform={`scale(${r})`} fill="rgba(20,20,30,.62)" />
                  </g>
                );
              })}
            </svg>
            <ol className="lx-climb__levels">
              {LEVELS.map((l, i) => {
                // On phones the last two names step aside so nothing overlaps.
                const nudge = small ? [0, 0, 18, -6][i] : 0;
                return (
                  <li key={l.id} className={i <= at ? 'is-got' : ''} style={{ left: art.medals[i][0] + nudge, top: art.medals[i][1] + r + 12 }}>
                    <strong>{l.name}</strong><span>{fmt(l.from)}</span>
                  </li>
                );
              })}
            </ol>
            {(share > 0.12 || (!next)) && (
              <Face src={photo} name={name} className="lx-climb__me" style={{ width: me, height: me, left: art.here[0] - me / 2, top: art.here[1] - me / 2 }} />
            )}
          </>
        )}
      </div>

      <ul className="lx-climb__ways" aria-label="What earns points">
        {WAYS.map(([label, points]) => <li key={label}>{label}<b>+{points}</b></li>)}
      </ul>
    </section>
  );
};

export default Climb;

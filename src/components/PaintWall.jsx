// ─────────────────────────────────────────────────────────────────────────────
// PaintWall: a race as two or three covers fighting for one wall (Dec 2026,
// "Music first" redesign). The Feed's race.
//
//   • Each cover is its song's paint, sharp and full size. How much wall it
//     holds is its share of the points shown.
//   • Phones stack them and the leader's paint runs down over the next one.
//     Wide screens stand them side by side with the same wet edge PaintFight
//     uses on the neighborhood page.
//   • A finished race is dry: same wall, nothing moves (`dry`).
//   • The paint also holds still off screen, in a hidden tab and for reduced
//     motion. It redraws by writing the path data straight to the page about
//     30 times a second, so React doesn't re-render while it moves.
//   • Tap anywhere on a cover to open it; ▶ plays it; long-press or right-click
//     opens the song menu.
//
// One entry never comes here: see RaceDuo. The rules are in utils/raceView.js.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PlayBtn } from './musicKit';
import { useSongMenuGestures } from '../SongMenu';
import { fitName } from '../utils/raceView';
import './paintWall.scss';

const FRAME_MS = 33;
const WIDE = 720;                            // side by side from this width
const LEAST = { down: [212, 92], across: [340, 210] };   // the least wall a leader / anyone else gets

const f1 = (n) => n.toFixed(1);
const blob = (x, y, r, k = 1) =>
  ` M${f1(x - r)},${f1(y)} a${f1(r)},${f1(r * k)} 0 1,1 ${f1(r * 2)},0 a${f1(r)},${f1(r * k)} 0 1,1 ${f1(-r * 2)},0 Z`;

// Where paint runs: [place along the edge 0–1, length, half width]
const DRIPS = [[0.09, 34, 6], [0.2, 15, 4.5], [0.345, 58, 8], [0.44, 22, 5], [0.575, 40, 6.5], [0.7, 12, 4], [0.8, 50, 7], [0.925, 26, 5.5]];
const DROPS = [[0.15, 30, 2.4], [0.29, 12, 3.4], [0.51, 26, 2.6], [0.655, 34, 3.2], [0.76, 18, 2.2], [0.97, 40, 2.8]];
const FLECKS = [[0.12, 22, 4.2], [0.255, 40, 2.4], [0.39, 15, 3], [0.52, 30, 5.2], [0.62, 50, 2], [0.735, 18, 3.6], [0.87, 34, 4.4]];
const SPLASH = [[0.08, 40, 5], [0.2, 74, 3], [0.34, 52, 4], [0.5, 32, 6.5], [0.58, 86, 2.6], [0.67, 58, 4.4], [0.82, 42, 5.4], [0.93, 70, 3.2]];

/** Stacked: the upper paint ends at `y0` and drips over the one below. */
function runDown(W, y0, t, seed) {
  const wave = (x) => {
    const u = (x / W) * Math.PI * 2;
    return y0 + 5 * Math.sin(u * 1.3 + seed + t * 0.5) + 3 * Math.sin(u * 3.1 - t * 0.7 + seed * 2);
  };
  let x = -6;
  let edge = `M-6,${f1(wave(-6))}`;
  let drops = '';
  const to = (nx) => {
    for (let q = x + 8; q < nx; q += 8) edge += ` L${f1(q)},${f1(wave(q))}`;
    edge += ` L${f1(nx)},${f1(wave(nx))}`;
    x = nx;
  };
  DRIPS
    .map(([at, len, w], i) => ({ cx: ((at + seed * 0.137) % 1) * (W - 40) + 20, len, w, i }))
    .sort((a, b) => a.cx - b.cx)
    .forEach(({ cx: wanted, len: full, w, i }) => {
      const cx = Math.max(wanted, x + w * 2.6);
      if (cx > W - w * 2.4) return;
      const len = full * (0.82 + 0.18 * Math.sin(t * 0.55 + i * 1.7));
      to(cx - w * 2.3);
      const b = wave(cx);
      edge += ` C${f1(cx - w * 1.15)},${f1(b + 1)} ${f1(cx - w)},${f1(b + len * 0.22)} ${f1(cx - w * 0.86)},${f1(b + len * 0.62)}`
        + ` L${f1(cx - w)},${f1(b + len)} a${f1(w)},${f1(w * 1.12)} 0 0,0 ${f1(w * 2)},0`
        + ` L${f1(cx + w * 0.86)},${f1(b + len * 0.62)} C${f1(cx + w)},${f1(b + len * 0.22)} ${f1(cx + w * 1.15)},${f1(b + 1)} ${f1(cx + w * 2.3)},${f1(wave(cx + w * 2.3))}`;
      x = cx + w * 2.3;
      if (i % 3 === 2) drops += blob(cx + 2, b + len + 20 + 3 * Math.sin(t + i), w * 0.5, 1.25);
    });
  to(W + 6);
  DROPS.forEach(([at, d, r], i) => { drops += blob(((at + seed * 0.31) % 1) * W, wave(at * W) + d + 2 * Math.sin(t * 0.9 + i), r); });
  let back = '';
  FLECKS.forEach(([at, d, r], i) => { back += blob(((at + seed * 0.21) % 1) * W, wave(at * W) - d - 2 * Math.sin(t + i), r); });
  return { over: `${edge} L${W + 6},-20 L-6,-20 Z${drops}`, back, edge };
}

/** Side by side: the left paint ends at `x0`; each side throws some on the other. */
function runAcross(H, x0, t, seed) {
  const k = 1.15;
  const at = (y) => {
    const u = (y / H) * Math.PI * 2;
    return x0 + 20 * k * (0.55 * Math.sin(u * 1.3 + t * 0.7 + seed) + 0.3 * Math.sin(u * 2.9 - t * 1.1 + 2.1) + 0.15 * Math.sin(u * 6.1 + t * 1.9));
  };
  const line = [];
  for (let y = -6; y <= H + 6; y += 7) line.push(`${f1(at(y))},${f1(y)}`);
  const run = line.join(' L');
  let over = `M-20,-6 L${run} L-20,${H + 6} Z`;
  let back = '';
  [0.16, 0.43, 0.74].forEach((v, i) => {
    const y = H * v + 6 * Math.sin(t * 0.8 + i);
    const r = (19 + 6 * Math.sin(t * 0.9 + i * 2)) * k;
    over += blob(at(y) + r * 0.45, y, r, 0.8);
  });
  [0.3, 0.6, 0.9].forEach((v, i) => {
    const y = H * v + 6 * Math.cos(t * 0.7 + i);
    const r = (17 + 5 * Math.cos(t * 1.1 + i)) * k;
    back += blob(at(y) - r * 0.45, y, r, 0.8);
  });
  SPLASH.forEach(([v, d, r], i) => {
    over += blob(at(H * v) + d * k, H * v + 3 * Math.sin(t + i), r * k);
    back += blob(at(H * (1 - v)) - d * 0.9 * k, H * (1 - v), r * 0.9 * k);
  });
  return { over, back, edge: `M${run}` };
}

/** How long each stretch of wall is: the shares, but never too small to read. */
function stretches(weights, long, down) {
  const [lead, rest] = LEAST[down ? 'down' : 'across'];
  const size = weights.map((w, i) => Math.max(i === 0 ? Math.min(lead, long * 0.5) : rest, w * long));
  let over = size.reduce((a, b) => a + b, 0) - long;
  // Take what's over from the biggest that can spare it, the leader first.
  size.forEach((s, i) => {
    const least = i === 0 ? Math.min(lead, long * 0.5) : rest;
    const give = Math.max(0, Math.min(over, s - least));
    size[i] = s - give;
    over -= give;
  });
  if (over > 0) return size.map((s) => (s * long) / (long + over));   // a very narrow screen
  return size;
}

const prefersStill = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

/** Measures the wall, so the paint is drawn in real pixels. */
function useWidth(ref) {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 390 : Math.min(window.innerWidth || 390, 1172)));
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => { const w = Math.round(el.clientWidth); if (w) setWidth(w); };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/** One cover on the wall: the words and ▶ over its paint. */
const Band = ({ entry, index, count, down, box, sub, share, kind, song, isNow, playing, onOpen, onPlay, onMenu }) => {
  const gestures = useSongMenuGestures(song, song ? onMenu : null);
  const lead = index === 0;
  const button = down ? (lead ? 54 : 44) : (lead ? 68 : 52);
  // Room for the name: the band, less its edges, the numeral and (when it sits beside them) ▶.
  const beside = down || lead;
  const numeral = down ? (lead ? 58 : 38) : (lead ? 92 : 62);
  const room = Math.max(90, box.width - (down ? 32 : lead ? 68 : 56) - numeral - (beside ? button + (down && !lead && share != null ? 60 : 16) : 0));
  const size = down
    ? fitName(entry.name, { width: room, max: lead ? 38 : 20, min: lead ? 22 : 15, lines: 2 })
    : fitName(entry.name, { width: room, max: lead ? 60 : 27, min: lead ? 28 : 17, lines: 3 });
  const label = [
    `Open ${entry.name}`,
    sub && kind === 'song' ? `by ${sub}` : null,
    `number ${index + 1}`,
    share != null ? `with ${share}% of the points` : null,
  ].filter(Boolean).join(', ');
  return (
    <li
      className={`wall-band${lead ? ' is-lead' : ''}${index === count - 1 ? ' is-last' : ''}${isNow ? ' is-now' : ''}`}
      style={{ left: box.left, top: box.top, width: box.width, height: box.height, '--name': `${size}px` }}
      {...gestures}
    >
      <span className="wall-shade" aria-hidden="true" />
      {/* The button's hit area is the whole cover (paintWall.scss); ▶ sits above it. */}
      <button type="button" className="wall-open" onClick={() => onOpen(entry)} aria-label={label}>
        <span className="wall-rank" aria-hidden="true">{index + 1}</span>
        <span className="wall-words">
          <span className="wall-name">{entry.name}</span>
          {sub && <span className="wall-sub">{sub}</span>}
        </span>
      </button>
      <span className="wall-side">
        {share != null && <span className="wall-share" aria-hidden="true">{share}%</span>}
        <PlayBtn size={button} title={entry.name} isNow={isNow} playing={playing} onClick={(e) => onPlay(e, entry)} />
      </span>
    </li>
  );
};

/**
 * props
 *   entries    two or three standings entries, first place first
 *   weights    each one's part of the wall, adding up to 1
 *   shares     each one's percentage, or null for none
 *   kind       'song' | 'artist'
 *   dry        a finished race: the paint holds still
 *   label      what the wall shows, for assistive tech
 *   subOf(e)   the line under a name
 *   songOf(e)  the song for the ⋮ menu (songs only)
 *   nowId, isPlaying, onOpen(e), onPlay(event, e), onMenu(song, anchor)
 */
export default function PaintWall({
  entries, weights, shares = null, kind = 'song', dry = false, label, subOf, songOf, nowId, isPlaying, onOpen, onPlay, onMenu,
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const boxRef = useRef(null);
  const paths = useRef({});
  const time = useRef(0);
  const [bad, setBad] = useState(() => new Set());       // covers that wouldn't load
  const W = useWidth(boxRef);
  const down = W < WIDE;
  const H = down ? 508 : 500;
  const long = down ? H : W;
  const sizes = stretches(weights, long, down);
  const starts = sizes.map((_, i) => sizes.slice(0, i).reduce((a, b) => a + b, 0));
  const cuts = starts.slice(1);

  const draw = (i, t) => (down
    ? runDown(W, cuts[i], t, i ? 2.6 : 0.5)
    : runAcross(H, cuts[i], t, i ? 1.9 : 0.4));
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const cutCount = cuts.length;

  // Wet paint moves; everything else about the wall is React's.
  useEffect(() => {
    const el = boxRef.current;
    if (dry || !el || prefersStill() || typeof requestAnimationFrame === 'undefined') return undefined;
    let raf = 0;
    let last = 0;
    let seen = true;
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || now - last < FRAME_MS) return;
      last = now;
      time.current += 0.045;
      for (let i = 0; i < cutCount; i += 1) {
        const p = drawRef.current(i, time.current);
        paths.current[`over${i}`]?.setAttribute('d', p.over);
        paths.current[`back${i}`]?.setAttribute('d', p.back);
        paths.current[`shade${i}`]?.setAttribute('d', p.edge);
        paths.current[`shine${i}`]?.setAttribute('d', p.edge);
      }
    };
    const start = () => { if (!raf && seen) raf = requestAnimationFrame(tick); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    let io = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) start(); else stop(); }, { rootMargin: '80px' });
      io.observe(el);
    }
    start();
    return () => { stop(); io?.disconnect(); };
  }, [dry, cutCount]);

  const focus = kind === 'artist' ? 0.3 : 0.5;           // faces sit high in a photo
  const cover = (i) => {
    const e = entries[i];
    const span = sizes[i];
    const s = down ? Math.max(W, span + 150) : Math.max(H, span + 190);
    const x = down ? (W - s) / 2 : starts[i] - (s - span) / 2;
    const y = down ? starts[i] - (s - span) * focus : -(s - H) * focus;
    return (
      <>
        <rect width="100%" height="100%" className={`wall-ground wall-ground--${i + 1}`} />
        {e.artwork && !bad.has(e.artwork) && (
          <image href={e.artwork} x={x} y={y} width={s} height={s}
            preserveAspectRatio={kind === 'artist' ? 'xMidYMin slice' : 'xMidYMid slice'}
            onError={() => setBad((b) => new Set(b).add(e.artwork))} />
        )}
      </>
    );
  };
  const keep = (key) => (el) => { paths.current[key] = el; };
  const now = cuts.map((_, i) => draw(i, time.current));

  return (
    <div className={`wall wall--${down ? 'down' : 'across'}${dry ? ' is-dry' : ''}`} ref={boxRef} style={{ height: H }}>
      <svg className="wall-paint" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <defs>
          {now.map((p, i) => (
            <React.Fragment key={i}>
              <clipPath id={`${uid}o${i}`}><path ref={keep(`over${i}`)} d={p.over} /></clipPath>
              <clipPath id={`${uid}b${i}`}><path ref={keep(`back${i}`)} d={p.back} /></clipPath>
            </React.Fragment>
          ))}
          <filter id={`${uid}f`} x="-10%" y="-20%" width="120%" height="140%"><feGaussianBlur stdDeviation="5" /></filter>
        </defs>
        {/* Last place goes on first; each one above is painted over it, with its
            shadow, then a little of the lower paint is thrown back. */}
        {cover(entries.length - 1)}
        {now.map((_, k) => {
          const i = now.length - 1 - k;
          return (
            <React.Fragment key={i}>
              <path ref={keep(`shade${i}`)} d={now[i].edge} className="wall-edge-shade" filter={`url(#${uid}f)`} />
              <g clipPath={`url(#${uid}o${i})`}>{cover(i)}</g>
              <g clipPath={`url(#${uid}b${i})`}>{cover(i + 1)}</g>
              <path ref={keep(`shine${i}`)} d={now[i].edge} className="wall-edge-shine" transform="translate(-.8 -1.2)" />
            </React.Fragment>
          );
        })}
      </svg>
      <ol className="wall-bands">
        {entries.map((e, i) => (
          <Band
            key={e.id}
            entry={e}
            index={i}
            count={entries.length}
            down={down}
            box={down ? { left: 0, top: starts[i], width: W, height: sizes[i] } : { left: starts[i], top: 0, width: sizes[i], height: H }}
            sub={subOf?.(e)}
            share={shares ? shares[i] : null}
            kind={kind}
            song={songOf?.(e) || null}
            isNow={kind === 'song' && nowId != null && nowId === e.id}
            playing={isPlaying}
            onOpen={onOpen}
            onPlay={onPlay}
            onMenu={onMenu}
          />
        ))}
      </ol>
    </div>
  );
}

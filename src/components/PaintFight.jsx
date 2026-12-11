import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import './paintFight.scss';

// ─────────────────────────────────────────────────────────────────────────────
// PaintFight — the neighborhood page's race as two paints fighting for a card.
// (Scout, Sketch, Ship, Dec 2026 — canvas "Unis Discover and the paint-fight
// race".)
//
//   • Each artist's photo is their paint. The share of the card each covers is
//     their share of the top two's points.
//   • The border is a wet paint edge, not a line: it bulges, drips and splashes,
//     and each side throws drops onto the other.
//   • When points change the paint creeps to the new split instead of jumping.
//   • The closer the race, the harder the edge churns; a blowout barely moves.
//   • Still (no motion) for reduced motion, for last week's final ("the paint
//     is dry"), and while the card is off screen or the tab is hidden.
//   • Only one artist scored: their paint covers most of the card, and an
//     unpainted "Open spot" corner is left for second place.
//
// The meter, the lead line and "How the race works" stay outside this
// component, so the numbers never live only in the art.
// ─────────────────────────────────────────────────────────────────────────────

const FRAME_MS = 33;            // ~30 frames a second is plenty for paint
const EASE = 0.06;              // how fast the edge creeps to a new split
const SOLO_SHARE = 0.8;         // one artist: paint covers this much

const f1 = (n) => n.toFixed(1);
const ellipse = (cx, cy, rx, ry) =>
  ` M${f1(cx - rx)},${f1(cy)} a${f1(rx)},${f1(ry)} 0 1,1 ${f1(rx * 2)},0 a${f1(rx)},${f1(ry)} 0 1,1 ${f1(-rx * 2)},0 Z`;

/**
 * The two paint shapes for a card W × H with the leader holding `pct` of it,
 * at time `t`. clipA is the leader's paint (edge, bulges, drops, drips);
 * clipB is the challenger's paint thrown back over the leader's side.
 */
function spill(W, H, pct, t) {
  const close = 1 - Math.min(1, Math.abs(pct - 0.5) * 2.4);   // 1 = dead even
  const amp = W * (0.035 + 0.05 * close);
  const x0 = pct * W;
  const xAt = (y) => {
    const u = (y / H) * Math.PI * 2;
    return x0 + amp * (0.55 * Math.sin(u * 1.3 + t * 0.7 + 0.4)
      + 0.3 * Math.sin(u * 2.9 - t * 1.1 + 2.1)
      + 0.15 * Math.sin(u * 6.1 + t * 1.9));
  };

  const pts = [];
  for (let y = -4; y <= H + 4; y += 6) pts.push([xAt(y), y]);
  const edge = pts.map((p, i) => `${i ? 'L' : 'M'}${f1(p[0])},${f1(p[1])}`).join(' ');

  let clipA = `M-4,-4 L${pts.map((p) => `${f1(p[0])},${f1(p[1])}`).join(' L')} L-4,${H + 4} Z`;
  let clipB = '';
  const k = 0.6 + 0.4 * close;
  const scale = H / 210;                                     // sizes were drawn on a 210-tall card

  [0.2, 0.52, 0.84].forEach((v, i) => {                      // the leader's bulges
    const y = H * v + 6 * Math.sin(t * 0.8 + i);
    const r = ((20 + 10 * Math.sin(t * 0.9 + i * 2)) * k + 8) * scale;
    clipA += ellipse(xAt(y) + r * 0.45, y, r, r * 0.78);
  });
  [0.36, 0.7].forEach((v, i) => {                            // the challenger's bulges
    const y = H * v + 6 * Math.cos(t * 0.7 + i);
    const r = ((18 + 9 * Math.cos(t * 1.1 + i)) * k + 7) * scale;
    clipB += ellipse(xAt(y) - r * 0.45, y, r, r * 0.8);
  });
  [[0.08, 26, 4.2], [0.2, 54, 2.4], [0.31, 38, 3.2], [0.46, 20, 5.6], [0.58, 66, 2.0],
    [0.66, 44, 3.6], [0.77, 30, 4.4], [0.88, 58, 2.6], [0.95, 22, 3.8]].forEach((s, i) => {  // splashes, both ways
    const y = H * s[0];
    const wob = (1 + 0.25 * Math.sin(t * 1.3 + i)) * scale;
    clipA += ellipse(xAt(y) + s[1] * scale * (0.7 + 0.5 * close), y + 3 * Math.sin(t + i), s[2] * wob, s[2] * wob);
    clipB += ellipse(xAt(H - y) - s[1] * scale * (0.6 + 0.5 * close), H - y, s[2] * 0.9 * wob, s[2] * 0.9 * wob);
  });
  [[0.28, 1], [0.6, -1], [0.74, 1]].forEach((d, i) => {       // drips running down from the edge
    const y = H * d[0];
    const len = (10 + 6 * Math.sin(t * 0.6 + i)) * scale;
    if (d[1] > 0) clipA += ellipse(xAt(y) + 6 * scale, y + len, 3.2 * scale, len);
    else clipB += ellipse(xAt(y) - 6 * scale, y + len, 3.2 * scale, len);
  });

  return { clipA, clipB: clipB || 'M0,0 Z', edge, vsX: Math.max(26, Math.min(W - 26, xAt(H * 0.5))) };
}

const prefersStill = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A painted artist: their photo, or their own colour when there's no photo. */
const Paint = ({ photo, gradientId }) => (photo ? (
  <image href={photo} x="0" y="0" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
) : (
  <rect width="100%" height="100%" fill={`url(#${gradientId})`} />
));

const PaintFight = ({
  first,
  second,
  dry = false,           // last week's final: the paint holds still
  formatPoints = (n) => String(n),
  onOpenFirst,
  onOpenSecond,
}) => {
  const uid = useId().replace(/:/g, '');
  const ids = {
    clipA: `pf-a-${uid}`, clipB: `pf-b-${uid}`, soft: `pf-s-${uid}`,
    gradA: `pf-ga-${uid}`, gradB: `pf-gb-${uid}`,
  };

  const share = second
    ? (first.points + second.points > 0 ? first.points / (first.points + second.points) : 0.5)
    : SOLO_SHARE;
  const pctA = second ? Math.round(share * 100) : 100;

  // Measure the arena so the paint is drawn in real pixels at any card width.
  const boxRef = useRef(null);
  const [size, setSize] = useState({ w: 358, h: 210 });
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const read = () => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      if (w && h) setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The paint moves only when it's on screen, the tab is visible, motion is
  // welcome and the race is still on.
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { rootMargin: '80px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const still = dry || prefersStill();
  const [shown, setShown] = useState(share);
  const [t, setT] = useState(0);
  const targetRef = useRef(share);
  targetRef.current = share;

  useEffect(() => {
    if (still) { setShown(share); return undefined; }
    if (!onScreen) return undefined;
    let raf = 0;
    let last = 0;
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || now - last < FRAME_MS) return;
      last = now;
      setT((v) => v + 0.05);
      setShown((v) => {
        const next = v + (targetRef.current - v) * EASE;
        return Math.abs(next - targetRef.current) < 0.0005 ? targetRef.current : next;
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [still, onScreen, share]);

  const { w, h } = size;
  const paint = useMemo(() => spill(w, h, still ? share : shown, still ? 0 : t), [w, h, shown, t, share, still]);

  const label = second
    ? `${first.name} ${pctA} percent, ${second.name} ${100 - pctA} percent of the top two’s points`
    : `${first.name} is the only artist with points`;

  return (
    <div className={`pf${dry ? ' pf--dry' : ''}`} ref={boxRef}>
      <svg className="pf__art" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        <defs>
          <linearGradient id={ids.gradA} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--unis-primary), white 40%)' }} />
            <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--unis-primary), black 55%)' }} />
          </linearGradient>
          <linearGradient id={ids.gradB} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6fd0ff" />
            <stop offset="1" stopColor="#0d1f4d" />
          </linearGradient>
          <clipPath id={ids.clipA}><path d={paint.clipA} /></clipPath>
          <clipPath id={ids.clipB}><path d={paint.clipB} /></clipPath>
          <filter id={ids.soft} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>

        {/* The challenger's paint, or bare card where second place is open */}
        {second ? <Paint photo={second.photo} gradientId={ids.gradB} /> : <rect width="100%" height="100%" className="pf__bare" />}

        {/* The leader's paint over it, cut to the spill */}
        <g clipPath={`url(#${ids.clipA})`}><Paint photo={first.photo} gradientId={ids.gradA} /></g>

        {/* The challenger's splashes and bulges thrown back over the leader */}
        {second && <g clipPath={`url(#${ids.clipB})`}><Paint photo={second.photo} gradientId={ids.gradB} /></g>}

        {/* Wet edge: a soft shadow under it and a thin highlight on top */}
        <path d={paint.edge} className="pf__edge-shade" filter={`url(#${ids.soft})`} />
        <path d={paint.edge} className="pf__edge-shine" transform="translate(-1.5,-1)" />
      </svg>

      <div className="pf__fade" aria-hidden="true" />

      <span className="pf__pct pf__pct--a" aria-hidden="true">{pctA}%</span>
      {second && <span className="pf__pct pf__pct--b" aria-hidden="true">{100 - pctA}%</span>}
      {second && <span className="pf__vs" aria-hidden="true" style={{ left: `${paint.vsX}px` }}>vs</span>}

      <button
        type="button"
        className="pf__who pf__who--a"
        onClick={onOpenFirst}
        aria-label={`Open ${first.name}, first with ${formatPoints(first.points)} points`}
      >
        <span className="pf__rank">01</span>
        <span className="pf__name">{first.name}</span>
        <span className="pf__pts">{formatPoints(first.points)} pts</span>
      </button>

      {second ? (
        <button
          type="button"
          className="pf__who pf__who--b"
          onClick={onOpenSecond}
          aria-label={`Open ${second.name}, second with ${formatPoints(second.points)} points`}
        >
          <span className="pf__rank">02</span>
          <span className="pf__name">{second.name}</span>
          <span className="pf__pts">{formatPoints(second.points)} pts</span>
        </button>
      ) : (
        <span className="pf__who pf__who--b pf__who--open">
          <span className="pf__open-slot" aria-hidden="true">?</span>
          <span className="pf__rank">02</span>
          <span className="pf__name">Open spot</span>
        </span>
      )}
    </div>
  );
};

export default PaintFight;

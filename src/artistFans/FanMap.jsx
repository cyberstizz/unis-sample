// src/artistFans/FanMap.jsx
// Where the artist's fans are, as their city at night. Every area is filled
// with blocks; the more that area plays them, the taller and brighter it
// stands. Tapping an area (on the map or in the list) goes inside it.
//
//   GET /v1/artist-analytics/artist/{id}/demographics/places?parentId&metric
//   GET /v1/jurisdictions/{level}/children/detailed   (the shapes, cached)
//
// Drawn once on a canvas per level, metric, width and theme. Nothing animates,
// so it costs nothing while a song plays.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { toRings } from '../map/geo';
import project from '../map/albersUsa';
import { fmt, mix, rgb, seeded, useWidth } from './fansUtils';

const METRICS = [
  { key: 'plays', label: 'Plays', most: 'they play you', share: (s) => `${s} of all your plays happen there.`, note: 'Where listeners were when they pressed play.' },
  { key: 'listeners', label: 'Listeners', most: 'listeners you have there', share: (s) => `${s} of your listeners are there.`, note: 'Where listeners were when they pressed play.' },
  { key: 'likes', label: 'Likes', most: 'likes come from there', share: (s) => `${s} of your likes come from there.`, note: 'Counted by where each member lives.' },
  { key: 'followers', label: 'Followers', most: 'followers live there', share: (s) => `${s} of your followers live there.`, note: 'Counted by where each member lives.' },
  { key: 'supporters', label: 'Supporters', most: 'supporters live there', share: (s) => `${s} of your supporters live there.`, note: 'Counted by where each member lives.' },
];
const shareWord = (pct) => (pct >= 95 ? 'Nearly all' : pct >= 48 && pct <= 52 ? 'Half' : `${pct}%`);
const pctText = (n, total) => {
  const p = total > 0 ? (n / total) * 100 : 0;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};

// ── Geometry ───────────────────────────────────────────────────────────────
const TURN = (8 * Math.PI) / 180; // the whole map leans a little
const SQUASH = 0.56; // seen from above at an angle
const GRID = ((-61 + 8) * Math.PI) / 180; // streets run like Manhattan's
const EX = [Math.cos(GRID), Math.sin(GRID)];
const EY = [-Math.sin(GRID), Math.cos(GRID)];

const groundRings = (polygon) =>
  toRings(polygon)
    .map((ring) => {
      const step = Math.max(1, Math.floor(ring.length / 400));
      return ring
        .filter((_, i) => i % step === 0)
        .map((c) => project(c))
        .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
        .map(([x, y]) => [x * Math.cos(TURN) - y * Math.sin(TURN), x * Math.sin(TURN) + y * Math.cos(TURN)]);
    })
    .filter((ring) => ring.length > 2);

const boxOf = (rings) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  rings.forEach((ring) => ring.forEach(([x, y]) => {
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
  }));
  return b;
};
const joinBoxes = (list) => list.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

// Even-odd across every ring, so islands and holes both work.
const inside = (rings, x, y) => {
  let hit = false;
  for (const q of rings) {
    for (let i = 0, j = q.length - 1; i < q.length; j = i, i += 1) {
      if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) hit = !hit;
    }
  }
  return hit;
};

// Middle of the largest ring (by area).
const middleOf = (rings) => {
  let best = null;
  let bestArea = 0;
  rings.forEach((q) => {
    let a = 0; let cx = 0; let cy = 0;
    for (let i = 0, j = q.length - 1; i < q.length; j = i, i += 1) {
      const f = q[j][0] * q[i][1] - q[i][0] * q[j][1];
      a += f; cx += (q[j][0] + q[i][0]) * f; cy += (q[j][1] + q[i][1]) * f;
    }
    if (Math.abs(a) > bestArea) { bestArea = Math.abs(a); best = [cx / (3 * a), cy / (3 * a)]; }
  });
  return best || rings[0][0];
};

// Places every area on a w x h picture: the camera frames the areas with
// fans, and leaves room above them for the tall blocks.
function layOut(areas, w, h, tall) {
  const lit = areas.filter((a) => a.count > 0);
  const frame = joinBoxes((lit.length ? lit : areas).map((a) => a.box));
  const padX = w * 0.1;
  const room = { x: w - padX * 2, y: h - tall * 1.25 - 70 };
  const k = Math.min(room.x / Math.max(frame[2] - frame[0], 1e-6), room.y / (Math.max(frame[3] - frame[1], 1e-6) * SQUASH));
  const ox = w / 2 - ((frame[0] + frame[2]) / 2) * k;
  const oy = tall * 1.1 + 24 + room.y / 2 - ((frame[1] + frame[3]) / 2) * k * SQUASH;
  const max = Math.max(1, ...areas.map((a) => a.count));
  return areas.map((a) => {
    const rings = a.rings.map((q) => q.map(([x, y]) => [x * k + ox, y * k + oy / SQUASH]));
    const light = a.count > 0 ? Math.max(0.12, a.count / max) : 0;
    const [mx, my] = middleOf(rings);
    return { ...a, rings, box: boxOf(rings), light, mx, my, roof: light === 1 ? tall * 0.92 : light * tall * 0.55 };
  });
}

function draw(canvas, areas, w, h, tall, step, theme) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const { p, lit } = theme;
  const NIGHT = [8, 11, 20];
  const WHITE = [255, 255, 255];
  const trace = (a) => {
    g.beginPath();
    a.rings.forEach((q) => {
      q.forEach(([x, y], i) => (i ? g.lineTo(x, y * SQUASH) : g.moveTo(x, y * SQUASH)));
      g.closePath();
    });
  };

  areas.forEach((a) => {
    trace(a);
    g.fillStyle = rgb(mix([10, 15, 28], p, a.light * 0.7));
    g.fill('evenodd');
    g.strokeStyle = rgb(mix([26, 35, 56], lit, a.light * 0.8));
    g.lineWidth = 1;
    g.stroke();
  });
  // The glow each lit area throws on the ground.
  areas.filter((a) => a.light).forEach((a) => {
    g.save();
    g.shadowColor = rgb(lit, 0.25 + a.light * 0.6);
    g.shadowBlur = 60 * dpr;
    trace(a);
    g.fillStyle = rgb(lit, 0.06 + a.light * 0.3);
    g.fill('evenodd');
    g.restore();
  });

  // Blocks, back to front.
  const blocks = [];
  const r = seeded(11);
  areas.forEach((a) => {
    const [x0, y0, x1, y1] = [Math.max(a.box[0], -20), Math.max(a.box[1], -40), Math.min(a.box[2], w + 20), Math.min(a.box[3], h / SQUASH + 40)];
    if (x1 <= x0 || y1 <= y0) return;
    const reach = Math.hypot(x1 - x0, y1 - y0) / 2;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const n = Math.ceil(reach / step) + 1;
    const spread = Math.max(40, Math.min(a.box[2] - a.box[0], a.box[3] - a.box[1]) * 0.75);
    for (let i = -n; i <= n; i += 1) {
      for (let j = -n; j <= n; j += 1) {
        const sx = i * step + (i % 4 === 0 ? 4 : 0);
        const sy = j * step;
        const x = cx + sx * EX[0] + sy * EY[0];
        const y = cy + sx * EX[1] + sy * EY[1];
        if (x < x0 || x > x1 || y < y0 || y > y1 || !inside(a.rings, x, y) || r() < 0.05) continue;
        const e = r();
        const d = Math.max(0, 1 - Math.hypot(x - a.mx, y - a.my) / spread);
        const z = a.light ? 5 + a.light * tall * (0.22 + 0.5 * e * e + 0.42 * d * e) : 4 + e * 5;
        blocks.push({ x, y, z, e, light: a.light });
      }
    }
  });
  blocks.sort((a, b) => a.y - b.y);

  const f = step * 0.36;
  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [f * (a * EX[0] + b * EY[0]), f * (a * EX[1] + b * EY[1])]);
  // Only the sides facing the viewer.
  const SIDES = [0, 1, 2, 3].map((m) => [CORNERS[m], CORNERS[(m + 1) % 4]]).filter(([a, b]) => b[0] - a[0] < 0);
  blocks.forEach((b) => {
    const level = !b.light ? -1 : b.light < 0.3 ? 0 : b.light < 0.9 || b.e < 0.45 ? 1 : 2;
    g.globalAlpha = !b.light || b.light === 1 ? 1 : Math.min(1, 0.3 + b.light * 1.2);
    const base = b.y * SQUASH;
    SIDES.forEach(([c1, c2]) => {
      const sunny = c2[1] - c1[1] > 0;
      if (level < 0) {
        g.fillStyle = sunny ? '#0d1220' : '#0a0e19';
      } else {
        const paint = g.createLinearGradient(0, base - b.z, 0, base + f);
        paint.addColorStop(0, rgb(sunny ? mix(lit, WHITE, [0, 0.06, 0.24][level]) : mix(lit, NIGHT, [0.55, 0.42, 0.26][level])));
        paint.addColorStop(1, rgb(mix(p, NIGHT, sunny ? [0.45, 0.25, 0.1][level] : 0.7)));
        g.fillStyle = paint;
      }
      g.beginPath();
      g.moveTo(b.x + c1[0], base + c1[1] * SQUASH);
      g.lineTo(b.x + c2[0], base + c2[1] * SQUASH);
      g.lineTo(b.x + c2[0], base + c2[1] * SQUASH - b.z);
      g.lineTo(b.x + c1[0], base + c1[1] * SQUASH - b.z);
      g.fill();
    });
    g.fillStyle = level < 0 ? '#141a2b' : rgb(mix(lit, WHITE, [0, 0.18, 0.45][level]));
    g.beginPath();
    CORNERS.forEach((c, i) => (i ? g.lineTo(b.x + c[0], base + c[1] * SQUASH - b.z) : g.moveTo(b.x + c[0], base + c[1] * SQUASH - b.z)));
    g.fill();
  });
  g.globalAlpha = 1;

  // Fade the edges into the card.
  g.globalCompositeOperation = 'destination-in';
  g.save();
  g.translate(w / 2, h / 2);
  g.scale(w / 2, h / 2);
  const fade = g.createRadialGradient(0, 0, 0.74, 0, 0, 1.05);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
  g.globalCompositeOperation = 'source-over';
}

// Labels sit off the blocks with a line to them, pushed outward from the
// middle of the map and turned until they are clear of each other.
const MAX_LABELS = 5;
function placeLabels(areas, w, h, small) {
  const named = areas.filter((a) => a.count > 0 && a.mx > 0 && a.mx < w && a.my * SQUASH > 0 && a.my * SQUASH < h).slice(0, MAX_LABELS);
  if (!named.length) return [];
  const fs = small ? 12.5 : 15;
  const ceiling = small ? 4 : 84; // the heading overlaps the top of the wide map
  const cx = named.reduce((n, a) => n + a.mx, 0) / named.length;
  const cy = named.reduce((n, a) => n + a.my * SQUASH, 0) / named.length;
  const taken = [];
  const dots = named.map((a) => [a.mx, a.my * SQUASH - a.roof]);
  return named.map((a, i) => {
    const big = i === 0;
    const text = `${a.name} ${fmt(a.count)}`;
    const lw = text.length * fs * (big ? 0.72 : 0.5) + fs * (big ? 2 : 1.9);
    const lh = fs * (big ? 2.7 : 1.9);
    const [ax, ay] = dots[i];
    const away = big && named.length > 1 ? -2.4 : Math.atan2(ay - cy || -1, ax - cx || 0.01);
    const pad = small ? 8 : 12;
    let best = null;
    for (const far of [6.5, 8.5, 11, 14]) {
      for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]) {
        const x = Math.min(Math.max(ax + Math.cos(away + turn) * far * fs, lw / 2 + pad), w - lw / 2 - pad);
        const y = Math.min(Math.max(ay + Math.sin(away + turn) * far * fs, lh / 2 + ceiling), h - lh / 2 - 4);
        const box = [x - lw / 2 - 5, y - lh / 2 - 5, x + lw / 2 + 5, y + lh / 2 + 5];
        const clash = taken.filter((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]).length;
        const covers = dots.filter((d) => d[0] > box[0] && d[0] < box[2] && d[1] > box[1] && d[1] < box[3]).length;
        const cost = clash * 10 + covers * 4 + Math.abs(turn) * 0.4 + far * 0.05;
        if (!best || cost < best.cost) best = { x, y, box, cost };
      }
    }
    taken.push(best.box);
    return { area: a, big, ax, ay, x: best.x, y: best.y };
  });
}

const Picture = ({ areas, width, small, theme, onOpen, label }) => {
  const canvasRef = useRef(null);
  const height = small ? 390 : Math.round(Math.min(600, width * 0.87));
  const tall = small ? 84 : 128;
  const placed = useMemo(() => layOut(areas, width, height, tall), [areas, width, height, tall]);
  const labels = useMemo(() => placeLabels(placed, width, height, small), [placed, width, height, small]);

  useEffect(() => {
    if (canvasRef.current) draw(canvasRef.current, placed, width, height, tall, small ? 8.4 : 11.5, theme);
  }, [placed, width, height, tall, small, theme]);

  const areaAt = (e) => {
    const b = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - b.left;
    const y = (e.clientY - b.top) / SQUASH;
    return placed.find((a) => a.hasChildren && inside(a.rings, x, y)) || null;
  };

  return (
    <div className="af-map" style={{ width, height }}>
      <canvas
        ref={canvasRef}
        style={{ width, height }}
        role="img"
        aria-label={label}
        onClick={(e) => { const a = areaAt(e); if (a) onOpen(a); }}
        onMouseMove={(e) => { e.currentTarget.style.cursor = areaAt(e) ? 'pointer' : ''; }}
      />
      <svg width={width} height={height} aria-hidden="true">
        {labels.map((l) => (
          <g key={l.area.id}>
            <path d={`M${l.x} ${l.y}L${l.ax} ${l.ay}`} />
            <circle cx={l.ax} cy={l.ay} r="2.6" />
          </g>
        ))}
      </svg>
      {/* The list beside the map carries the same areas for keyboards and screen readers. */}
      <div aria-hidden="true">
        {labels.map((l) => (
          <button
            key={l.area.id}
            type="button"
            tabIndex={-1}
            disabled={!l.area.hasChildren}
            className={`af-pin ${l.big ? 'is-top' : ''}`}
            style={{ left: l.x, top: l.y }}
            onClick={() => onOpen(l.area)}
          >
            {l.area.name} <span>{fmt(l.area.count)}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

// ── The section ────────────────────────────────────────────────────────────
const MAX_ROWS = 6;

const FanMap = ({ artistId, theme }) => {
  const [metric, setMetric] = useState('plays');
  const [parentId, setParentId] = useState(null); // null: where the artist is strongest
  const [state, setState] = useState({ data: null, loading: true, error: false });
  const [shapes, setShapes] = useState({ level: null, byId: {} });
  const [allRows, setAllRows] = useState(false);
  const [ref, width] = useWidth();
  const homeRef = useRef(null);

  const load = useCallback(() => {
    let stale = false;
    setState((s) => ({ ...s, loading: true, error: false }));
    const q = new URLSearchParams({ metric });
    if (parentId) q.set('parentId', parentId);
    apiCall({ url: `/v1/artist-analytics/artist/${artistId}/demographics/places?${q}`, method: 'get', useCache: false })
      .then((res) => { if (!stale) setState({ data: res.data || null, loading: false, error: false }); })
      .catch((err) => {
        console.error('Fan places failed:', err);
        if (!stale) setState((s) => ({ ...s, loading: false, error: true }));
      });
    return () => { stale = true; };
  }, [artistId, metric, parentId]);
  useEffect(() => load(), [load]);

  const level = state.data?.level || null;
  const levelId = level?.id || null;
  if (parentId === null && levelId && !state.loading) homeRef.current = levelId;

  useEffect(() => {
    if (!levelId) return undefined;
    let stale = false;
    apiCall({ url: `/v1/jurisdictions/${levelId}/children/detailed`, method: 'get' })
      .then((res) => {
        if (stale) return;
        const byId = {};
        (res.data || []).forEach((a) => {
          const rings = groundRings(a.polygon);
          if (rings.length) byId[a.jurisdictionId] = { rings, box: boxOf(rings) };
        });
        setShapes({ level: levelId, byId });
      })
      .catch((err) => {
        console.error('Area shapes failed:', err);
        if (!stale) setShapes({ level: levelId, byId: {} });
      });
    return () => { stale = true; };
  }, [levelId]);

  const total = Number(state.data?.total || 0);
  const places = useMemo(
    () => (state.data?.places || []).map((p) => ({ ...p, count: Number(p.count || 0) })),
    [state.data]
  );
  const areas = useMemo(
    () => (shapes.level === levelId ? places.filter((p) => shapes.byId[p.id]).map((p) => ({ ...p, ...shapes.byId[p.id] })) : []),
    [places, shapes, levelId]
  );
  const lit = places.filter((p) => p.count > 0);
  const elsewhere = Math.max(0, total - lit.reduce((n, p) => n + p.count, 0));
  const top = lit[0] || null;
  const most = Math.max(1, top?.count || 0, elsewhere);
  const words = METRICS.find((m) => m.key === metric);
  const small = width > 0 && width < 760;
  const atHome = levelId === homeRef.current;

  const open = (p) => {
    setAllRows(false);
    setParentId(p.id);
  };
  const out = () => {
    setAllRows(false);
    setParentId(level.parentId);
  };

  const mapShown = areas.length > 0;
  let title = 'Your city is waiting.';
  let say = 'Every neighborhood that plays you lights up here.';
  if (top) {
    const pct = Math.round((top.count / Math.max(1, total)) * 100);
    title = atHome ? `${top.name} is your home court.` : `${top.name} leads in ${level.name}.`;
    say = `${words.share(shareWord(pct))}${mapShown ? ` The taller the block, the more ${words.most}.` : ''}`;
  } else if (level && total > 0) {
    title = `Nobody in ${level.name} yet.`;
    say = 'Step back out to see where they are.';
  }

  const rows = allRows ? lit : lit.slice(0, MAX_ROWS);
  const canvasWidth = small ? width : Math.min(690, Math.round(width - 30 - 330));

  return (
    <section className={`af-places ${small ? 'is-small' : ''} ${state.loading ? 'is-loading' : ''}`} ref={ref} aria-labelledby="af-places-h" aria-busy={state.loading}>
      <div className="af-places__head">
        <div>
          {level?.parentId && (parentId !== null || level.parentName) && (
            <button type="button" className="af-out" onClick={out}><ArrowLeft size={16} aria-hidden="true" /> Out to {level.parentName}</button>
          )}
          <h2 className="af-h1" id="af-places-h">{title}</h2>
          <p>{say}</p>
        </div>
        <div className="af-seg" role="group" aria-label="Show">
          {METRICS.map((m) => (
            <button key={m.key} type="button" aria-pressed={metric === m.key} className={metric === m.key ? 'is-on' : ''} onClick={() => setMetric(m.key)}>{m.label}</button>
          ))}
        </div>
      </div>

      {state.error ? (
        <p className="af-retry">Couldn’t load your places. <button type="button" onClick={load}><RefreshCw size={14} aria-hidden="true" /> Try again</button></p>
      ) : (
        <div className={`af-places__body ${mapShown ? '' : 'is-list'}`}>
          {width > 0 && mapShown && (
            <Picture
              areas={areas}
              width={canvasWidth}
              small={small}
              theme={theme}
              onOpen={open}
              label={top ? `Map of ${level.name}. ${top.name} stands tallest.` : `Map of ${level?.name}`}
            />
          )}
          {(lit.length > 0 || elsewhere > 0) && (
            <div className="af-places__list">
              <ol>
                {rows.map((p, i) => {
                  const inner = (
                    <>
                      <span className="af-place__n">{i + 1}</span>
                      <span className="af-place__name">{p.name}{p.hasChildren && <ChevronRight size={14} aria-hidden="true" />}</span>
                      <b>{fmt(p.count)}</b>
                      <em>{pctText(p.count, total)}</em>
                      <i><u style={{ width: `${(p.count / most) * 100}%` }} /></i>
                    </>
                  );
                  return (
                    <li key={p.id}>
                      {p.hasChildren
                        ? <button type="button" className="af-place" onClick={() => open(p)}>{inner}</button>
                        : <div className="af-place">{inner}</div>}
                    </li>
                  );
                })}
                {elsewhere > 0 && (
                  <li>
                    <div className="af-place is-else">
                      <span className="af-place__n" />
                      <span className="af-place__name">Everywhere else</span>
                      <b>{fmt(elsewhere)}</b>
                      <em>{pctText(elsewhere, total)}</em>
                      <i><u style={{ width: `${(elsewhere / most) * 100}%` }} /></i>
                    </div>
                  </li>
                )}
              </ol>
              {lit.length > MAX_ROWS && (
                <button type="button" className="af-more" onClick={() => setAllRows((v) => !v)}>
                  {allRows ? 'Show fewer' : `Show ${lit.length - MAX_ROWS} more`}
                </button>
              )}
              <p>{words.note}{lit.some((p) => p.hasChildren) ? ' Tap a place to go inside it.' : ''}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default FanMap;

// src/artistMoney/MoneyFlow.jsx
// The picture on top of the Earnings tab: supporters, Unis Plus and invites
// run into the balance; song sales run past it, straight to the bank.
//
// Across on a wide card, downwards on a phone. A ribbon is as thick as its
// money; with no money yet it's a dotted line.
import React, { useMemo } from 'react';
import { Landmark } from 'lucide-react';
import { seeded } from '../artistFans/fansUtils';
import { money } from './moneyUtils';

const MAX_THICK = 34;
const P = (n) => Math.round(n * 10) / 10;

// One ribbon as SVG pieces. `down` draws it top to bottom.
function ribbon({ key, from, to, width, colour, down, rand }) {
  const at = (x, y) => (down ? `${P(y)} ${P(x)}` : `${P(x)} ${P(y)}`);
  const [x0, y0] = down ? [from[1], from[0]] : from;
  const [x1, y1] = down ? [to[1], to[0]] : to;
  const mid = (x0 + x1) / 2;
  const path = (a, b) => `M${at(x0, y0 + a)} C${at(mid, y0 + a)} ${at(mid, y1 + b)} ${at(x1, y1 + b)}`;
  if (!width) return <path key={key} className="ae-flow__dots" d={path(0, 0)} />;

  const lines = Math.max(4, Math.round(width / 2));
  const end = width * 0.8;
  const tints = [colour, '#fff', colour];
  const threads = Array.from({ length: lines }, (_, i) => {
    const u = -1 + (2 * i) / (lines - 1);
    return (
      <path key={i} d={path((u * width) / 2, (u * end) / 2)} stroke={tints[Math.floor(rand() * 3)]} strokeOpacity={P(0.3 + rand() * 0.55)} strokeWidth={0.8 + Math.floor(rand() * 3) * 0.3} />
    );
  });
  const sparks = Array.from({ length: Math.round(5 + width / 2) }, (_, i) => {
    const t = rand();
    const bez = (a, b, c, d) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
    const x = bez(x0, mid, mid, x1);
    const y = bez(y0, y0, y1, y1) + (rand() - 0.5) * width;
    return <circle key={i} cx={P(down ? y : x)} cy={P(down ? x : y)} r={P(0.8 + rand() * 1.2)} fill="#fff" fillOpacity={P(0.4 + rand() * 0.5)} stroke="none" />;
  });
  return (
    <g key={key}>
      <path d={path(0, 0)} stroke={colour} strokeWidth={Math.max(width * 1.6, 7)} opacity="0.5" filter="url(#ae-blur)" />
      <path d={path(0, 0)} stroke={colour} strokeWidth={width} opacity="0.34" />
      {threads}
      {sparks}
    </g>
  );
}

const Ring = ({ x, y, r, share, amount, note }) => {
  const c = 2 * Math.PI * r;
  const size = 2 * r + 20;
  return (
    <div className="ae-ring" style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} />
        {share > 0 && <circle cx={size / 2} cy={size / 2} r={r} className="is-on" strokeDasharray={`${c * Math.min(share, 1)} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <b className={amount.length > 8 ? 'is-long' : ''}>{amount}</b>
      <span>{note}</span>
    </div>
  );
};

const MoneyFlow = ({ width, sources, sales, balance, minimum, bank, colours }) => {
  const down = width < 620;
  const top = Math.max(...sources.map((s) => s.amount), sales.amount, 0);
  const layout = useMemo(() => {
    const thick = (v) => (v > 0 ? Math.max((v / top) * MAX_THICK, 3) : 0);
    const rand = seeded(5);
    if (down) {
      const cx = width / 2;
      const step = (width - 8) / 3;
      const xs = sources.map((_, i) => 4 + step * (i + 0.5));
      const bankAt = [width * 0.64, 560];
      return {
        height: 660,
        ring: [cx, 312, 88],
        bank: bankAt,
        labels: sources.map((_, i) => ({ left: xs[i] - step / 2, width: step, top: 0 })),
        salesAt: { left: 18, top: 404 },
        art: [
          ...sources.map((s, i) => ribbon({ key: s.key, from: [xs[i], 56], to: [cx + (xs[i] - cx) * 0.2, 214], width: thick(s.amount), colour: colours[s.key], down, rand })),
          ribbon({ key: 'out', from: [cx, 416], to: [bankAt[0], 516], width: 0, down, rand }),
          ribbon({ key: 'sales', from: [62, 452], to: [bankAt[0] - 24, 552], width: thick(sales.amount) * 0.7, colour: colours.sales, down, rand }),
        ],
      };
    }
    const cx = Math.round(width * 0.69);
    const bankAt = [width - 96, 392];
    const ys = [196, 280, 364];
    return {
      height: 560,
      ring: [cx, 264, 92],
      bank: bankAt,
      labels: ys.map((y) => ({ left: 30, top: y - 34 })),
      salesAt: { left: 30, top: 444 },
      art: [
        ...sources.map((s, i) => ribbon({ key: s.key, from: [222, ys[i]], to: [cx - 84, 264 + (ys[i] - 280) * 0.22], width: thick(s.amount), colour: colours[s.key], rand })),
        ribbon({ key: 'sales', from: [222, 478], to: [bankAt[0] - 40, 410], width: thick(sales.amount), colour: colours.sales, rand }),
        ribbon({ key: 'out', from: [cx + 98, 270], to: [bankAt[0] - 40, 372], width: 0, rand }),
      ],
    };
  }, [width, down, sources, sales, colours, top]);

  const label = (s, style, key) => (
    <li key={key} style={style}>
      <b>{money(s.amount)}</b><span>{s.label}</span>{(!down) && <small>{s.note}</small>}
    </li>
  );

  return (
    <div className={`ae-flow ${down ? 'is-down' : ''}`} style={{ height: layout.height }}>
      <div className="ae-flow__art" aria-hidden="true"><svg width={width} height={layout.height} fill="none">
        <defs><filter id="ae-blur" x="0" y="0" width={width} height={layout.height} filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="12" /></filter></defs>
        {layout.art}
      </svg></div>
      <ul className="ae-flow__from" aria-label="Where it comes from">
        {sources.map((s, i) => label(s, layout.labels[i], s.key))}
        {label(sales, layout.salesAt, 'sales')}
      </ul>
      <Ring x={layout.ring[0]} y={layout.ring[1]} r={layout.ring[2]} share={minimum > 0 ? balance.amount / minimum : 0} amount={money(balance.amount)} note={balance.note} />
      <div className={`ae-bank ${bank.on ? 'is-on' : ''}`} style={{ left: layout.bank[0] - 90, top: layout.bank[1] - 38 }}>
        <i aria-hidden="true"><Landmark size={34} strokeWidth={1.9} /></i>
        <strong>{bank.title}</strong>
        <span>{bank.note}</span>
      </div>
    </div>
  );
};

export default MoneyFlow;

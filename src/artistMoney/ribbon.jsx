/* eslint-disable react-refresh/only-export-components -- draws SVG pieces; it isn't a component */
// src/artistMoney/ribbon.jsx
// One ribbon of light as SVG pieces: a glow, a body, fine threads and sparks.
// Drawn by the Earnings picture (MoneyFlow) and the listener page (listener/).
import React from 'react';

const P = (n) => Math.round(n * 10) / 10;

// `down` draws it top to bottom; no width draws a dotted line; `blur` is the id
// of the SVG filter for its glow.
export function ribbon({ key, from, to, width, colour, down, rand, blur = 'ae-blur' }) {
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
      <path d={path(0, 0)} stroke={colour} strokeWidth={Math.max(width * 1.6, 7)} opacity="0.5" filter={`url(#${blur})`} />
      <path d={path(0, 0)} stroke={colour} strokeWidth={width} opacity="0.34" />
      {threads}
      {sparks}
    </g>
  );
}

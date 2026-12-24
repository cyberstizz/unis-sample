// src/artistFans/fansUtils.js
// Shared by the dashboard's Fans tab (Dec 2026 craft pass, Drop 3).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const fmt = (n) => Number(n || 0).toLocaleString('en-US');
export const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${Number(n) === 1 ? one : many}`;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// "August", or "August 2025" once it isn't this year's. withDay: "December 19".
export function sinceText(value, withDay = false) {
  const d = new Date(value || '');
  if (Number.isNaN(d.getTime())) return '';
  const day = withDay ? ` ${d.getDate()}` : '';
  const year = d.getFullYear() === new Date().getFullYear() ? '' : `${withDay ? ',' : ''} ${d.getFullYear()}`;
  return `${MONTHS[d.getMonth()]}${day}${year}`;
}

// Same drawing every time for the same data: a small seeded random.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The width of an element, in whole pixels (0 before the first measure).
export function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

// ── Theme colours for the stage lights and the map ─────────────────────────
// `p` is the theme colour, `lit` the same hue turned up to a light. As rgb
// arrays, because the map is drawn on a canvas.
const parse = (v) => {
  const m = /^#([0-9a-f]{6})$/i.exec(String(v).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
export const rgb = (c, alpha = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;

function lightOf([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return [205, 212, 230];
  // Full-strength hue first, then most of the way to white.
  const pure = [r, g, b].map((x) => ((x - min) / (max - min)) * 255);
  return mix(mix(pure, [150, 150, 150], 0.25), [255, 255, 255], 0.42);
}

const readTheme = () => {
  const el = document.getElementById('root') || document.documentElement;
  const p = parse(getComputedStyle(el).getPropertyValue('--unis-primary')) || [22, 51, 135];
  return { p, lit: lightOf(p) };
};

export function useThemeColours() {
  const [colours, setColours] = useState(readTheme);
  useEffect(() => {
    const el = document.getElementById('root');
    if (!el || typeof MutationObserver === 'undefined') return undefined;
    const mo = new MutationObserver(() => setColours(readTheme()));
    mo.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return colours;
}

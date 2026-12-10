// ─────────────────────────────────────────────────────────────────────────────
// PlusMark — the Unis Plus brand lockup: the UNIS wordmark with a superscript
// "+" cut from the same material (chrome top half, the user's theme colour on
// the bottom half — the same split the S and the i-dot use).
//
//   <PlusMark height={40} />            hero size; follows the user's theme
//   <PlusMark height={14} />            ad-card / inline size
//   <PlusMark height={28} theme="blue" /> force a theme (emails, previews)
//
// `height` is the letter height in px; the lockup is about 5.3× that wide.
// ★ Dec 2026: the wordmark is the remastered <UnisWordmark /> (pixel-tuned at
// 15 and 20px, the full drawing from 28px up), the same piece the header
// draws, so the two always match. The "+" is inline SVG that reads
// --unis-primary, so it re-colours with the theme on its own.
//
// A static blue version lives at /public/brand/unis-plus.svg (and .png) for
// emails, social posts and anything outside the app.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useId } from 'react';
import { useAuth } from '../context/AuthContext';
import UnisWordmark from './UnisWordmark';
import './plusMark.scss';

// The "+" glyph: 112 units square, 32-unit arms, 7-unit corners (the letters'
// stroke is ~45 units on a 205-unit cap, so this sits a step lighter).
const S = 112;
const T = 32;
const R = 7;
const rrect = (x, y, w, h, r) =>
  `M${x + r},${y} h${w - 2 * r} a${r},${r} 0 0 1 ${r},${r} v${h - 2 * r} a${r},${r} 0 0 1 -${r},${r} ` +
  `h-${w - 2 * r} a${r},${r} 0 0 1 -${r},-${r} v-${h - 2 * r} a${r},${r} 0 0 1 ${r},-${r} Z`;
const PLUS_PATH = `${rrect((S - T) / 2, 0, T, S, R)} ${rrect(0, (S - T) / 2, S, T, R)}`;

const PlusMark = ({ height = 28, theme: forcedTheme, className = '', title = 'Unis Plus' }) => {
  const { theme, isGuest } = useAuth();
  const key = forcedTheme || (isGuest ? 'blue' : theme);
  const uid = useId().replace(/:/g, '');
  // The "+" on whole pixels at the small sizes, so it stays as sharp as the
  // letters beside it.
  const small = height < 28;
  const plusSize = small ? Math.round(height * 0.6) : height * 0.546;

  return (
    <span className={`plus-mark ${className}`.trim()} role="img" aria-label={title}
      style={{ '--pm-h': `${height}px`, ...(small && { gap: `${Math.round(height * 0.195)}px` }) }}>
      <UnisWordmark height={height} theme={key} className="plus-mark__word" decorative />
      <svg className="plus-mark__plus" viewBox={`0 0 ${S} ${S}`} aria-hidden="true" focusable="false"
        style={{ width: `${plusSize}px`, height: `${plusSize}px`, ...(small && { marginTop: '-1px' }) }}>
        <defs>
          <linearGradient id={`${uid}-chrome`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#eceef0" />
            <stop offset="0.6" stopColor="#cfd1d5" />
            <stop offset="1" stopColor="#b6b9bf" />
          </linearGradient>
          <linearGradient id={`${uid}-tint`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--unis-primary-2, #1476d0)' }} />
            <stop offset="0.4" style={{ stopColor: 'var(--unis-primary, #0b4fa8)' }} />
            <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--unis-primary, #083d8c), black 22%)' }} />
          </linearGradient>
          <clipPath id={`${uid}-top`}><rect x={-S} y={-S} width={3 * S} height={1.5 * S} /></clipPath>
          <clipPath id={`${uid}-bot`}><rect x={-S} y={S / 2} width={3 * S} height={S} /></clipPath>
          <filter id={`${uid}-glow`} x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
        </defs>
        <path d={PLUS_PATH} className="plus-mark__glow" filter={`url(#${uid}-glow)`} />
        <path d={PLUS_PATH} fill={`url(#${uid}-chrome)`} clipPath={`url(#${uid}-top)`} />
        <path d={PLUS_PATH} fill={`url(#${uid}-tint)`} clipPath={`url(#${uid}-bot)`} />
        <rect x="0" y={S / 2 - 2} width={S} height="2.5" fill="#fff" opacity="0.5" clipPath={`url(#${uid}-top)`} />
        <path d={PLUS_PATH} fill="none" stroke="#2b3340" strokeOpacity="0.55" strokeWidth="3" strokeLinejoin="round" />
      </svg>
    </span>
  );
};

export default PlusMark;

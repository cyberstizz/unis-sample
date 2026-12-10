// src/components/UnisWordmark.jsx
// ─────────────────────────────────────────────────────────────────────────────
// The UNIS wordmark, drawn inline in the user's theme (see utils/wordmarkArt.js
// for the drawing itself).
//
//   <UnisWordmark height={20} />                 header size, follows the theme
//   <UnisWordmark height={15} theme="blue" />    force a theme
//   <UnisWordmark height={40} />                 big: the full drawing with its edge
//
// `height` is the letter height in CSS px; the width follows (about 4.5×).
// 15 and 20 use the pixel-tuned cuts, 28 and up the full drawing; anything in
// between gets the nearest cut scaled, so prefer 15, 20 or 28+.
//
// The small cuts only look their sharpest when the logo starts on a whole
// device pixel, so the component nudges itself onto one (by less than a
// pixel) after layout and on resize. Guests always get the blue logo, so the
// last signed-in user's theme never carries over.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useId, useLayoutEffect, useMemo, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { wordmarkSvg, pickCut, themeKey } from '../utils/wordmarkArt';

// The theme the logo should be drawn in: the signed-in user's, blue for guests.
export const useWordmarkTheme = () => {
  try {
    const auth = useAuth();
    if (!auth || auth.isGuest) return 'blue';
    return auth.theme || 'blue';
  } catch {
    return 'blue'; // rendered outside AuthProvider
  }
};

export default function UnisWordmark({
  height = 20,
  theme: forcedTheme,
  cut: forcedCut,
  className = '',
  title = 'Unis',
  decorative = false,
  style,
}) {
  const signedInTheme = useWordmarkTheme();
  const theme = themeKey(forcedTheme || signedInTheme);
  const cut = forcedCut || pickCut(height);
  const id = `uw${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const ref = useRef(null);

  // Our own constant drawing (no user input), so injecting it is safe.
  const markup = useMemo(
    () => ({ __html: wordmarkSvg({ theme, cut, id, height }) }),
    [theme, cut, id, height],
  );

  // Land the small cuts on whole device pixels.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || cut === 'master' || typeof window === 'undefined') return undefined;
    const snap = () => {
      el.style.translate = '';
      const r = el.getBoundingClientRect();
      const d = window.devicePixelRatio || 1;
      const dx = Math.round(r.left * d) / d - r.left;
      const dy = Math.round(r.top * d) / d - r.top;
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) el.style.translate = `${dx}px ${dy}px`;
    };
    snap();
    window.addEventListener('resize', snap);
    return () => window.removeEventListener('resize', snap);
  }, [cut, height]);

  const a11y = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': title };

  return (
    <span
      ref={ref}
      className={`unis-wordmark ${className}`.trim()}
      data-theme-logo={theme}
      data-cut={cut}
      style={{ display: 'inline-block', lineHeight: 0, flex: 'none', ...style }}
      {...a11y}
      dangerouslySetInnerHTML={markup}
    />
  );
}

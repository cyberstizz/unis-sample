// src/hooks/useCompactOnScroll.js
// ─────────────────────────────────────────────────────────────
// The compact mini player (phones and tablets).
//
// Auto-shrink teaches the feature, then gets out of the way:
//   • Until the listener changes the player's size by hand once, scrolling
//     DOWN a page past `downAfter` px shrinks it, and the top of the page
//     brings it back to full size.
//   • The first time they shrink or expand it by hand (the arrow, or tapping
//     the art on the compact player), auto-shrink is switched off for good on
//     this device (localStorage). From then on, only their taps change it.
//
// setCompact(value, { manual: true }) is a deliberate size change by the
// listener: it switches auto-shrink off, and a manual shrink PINS the
// compact player (the top of the page won't reopen it).
// setCompact(value) without `manual` (a button on the compact player doing
// its job, then reopening it) only changes the size.
//
// onAutoShrink() runs each time scrolling shrinks the player (player.jsx
// uses the first one to explain the behaviour).
//
// Listens in the capture phase on document and only to the page scrollers
// (the window and .layout-content), so shelves, sheets and the queue
// scrolling sideways or inside themselves never shrink the player.
// Returns [compact, setCompact, autoShrinkOff]; compact turns false whenever
// the hook is disabled.
// ─────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';

export const AUTO_SHRINK_OFF_KEY = 'unis-player-autoshrink-off';

const isWindowScroller = (t) =>
  t === document || t === document.documentElement || t === document.body;

const readOff = () => {
  try { return localStorage.getItem(AUTO_SHRINK_OFF_KEY) === '1'; } catch { return false; }
};

export default function useCompactOnScroll({ enabled = true, downAfter = 140, topWithin = 24, onAutoShrink } = {}) {
  const [compact, setCompactState] = useState(false);
  const [autoShrinkOff, setAutoShrinkOff] = useState(readOff);
  const pinnedRef = useRef(false);
  const offRef = useRef(autoShrinkOff);
  const onAutoShrinkRef = useRef(onAutoShrink);
  onAutoShrinkRef.current = onAutoShrink;
  const compactRef = useRef(false);
  compactRef.current = compact;

  const setCompact = useCallback((value, { manual = false } = {}) => {
    const next = !!value;
    if (manual) {
      pinnedRef.current = next;
      if (!offRef.current) {
        offRef.current = true;
        setAutoShrinkOff(true);
        try { localStorage.setItem(AUTO_SHRINK_OFF_KEY, '1'); } catch { /* storage off */ }
      }
    } else if (!next) {
      pinnedRef.current = false;
    }
    setCompactState(next);
  }, []);

  useEffect(() => {
    if (!enabled) {
      pinnedRef.current = false;
      setCompactState(false);
      return undefined;
    }
    const last = new WeakMap();

    const onScroll = (e) => {
      if (offRef.current) return;
      const t = e.target;
      const onWindow = isWindowScroller(t);
      if (!onWindow && !(t?.nodeType === 1 && t.classList?.contains('layout-content'))) return;
      const key = onWindow ? document : t;
      const y = onWindow ? (window.scrollY || document.documentElement.scrollTop || 0) : t.scrollTop;
      const prev = last.has(key) ? last.get(key) : y;
      last.set(key, y);
      if (y <= topWithin) {
        if (!pinnedRef.current) setCompactState(false);
      } else if (y > downAfter && y - prev > 3) {
        if (!compactRef.current) {
          compactRef.current = true;
          setCompactState(true);
          onAutoShrinkRef.current?.();
        }
      }
    };

    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, [enabled, downAfter, topWithin]);

  return [compact, setCompact, autoShrinkOff];
}

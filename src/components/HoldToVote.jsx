// src/components/HoldToVote.jsx
// ─────────────────────────────────────────────────────────────
// Press and hold to vote (Dec 2026 vote sheet). Replaces typing the
// nominee's name forward and backward: a vote can't be undone, so it takes
// a deliberate one-second hold, with the fill showing how far along it is.
// Letting go early cancels and the fill falls back.
//
//   Touch, pen, mouse: press and hold.
//   Keyboard: hold Space or Enter.
//   Screen readers (their "activate" has no press) and reduced motion:
//     tap once, then tap again within a few seconds to confirm.
//
// onConfirm runs once per completed hold (with a short buzz where the phone
// supports it). `busy` shows the sending state, with a check: the hold is done.
// ─────────────────────────────────────────────────────────────
import React, { useEffect, useRef, useState } from 'react';

const HOLD_MS = 1000;
const ARM_MS = 4000;

const prefersReducedMotion = () => {
  try {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && !!window.matchMedia('(prefers-reduced-motion: reduce)')?.matches;
  } catch {
    return false;
  }
};

export default function HoldToVote({
  label,
  name,
  onConfirm,
  disabled = false,
  busy = false,
  hintId,
  onArmedChange,
}) {
  const [progress, setProgress] = useState(0); // 0..1
  const [armed, setArmed] = useState(false);
  const rafRef = useRef(0);
  const startRef = useRef(0);
  const holdingRef = useRef(false);
  const doneRef = useRef(false);
  const armTimerRef = useRef(0);
  const reduced = useRef(prefersReducedMotion()).current;

  useEffect(() => () => {
    cancelAnimationFrame(rafRef.current);
    clearTimeout(armTimerRef.current);
  }, []);

  useEffect(() => { onArmedChange?.(armed); }, [armed, onArmedChange]);

  const confirm = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setArmed(false);
    clearTimeout(armTimerRef.current);
    // A short buzz says "that's it" on phones that can (Android; iPhones skip it).
    try { navigator.vibrate?.(18); } catch { /* not supported */ }
    onConfirm?.();
  };

  // A new vote (or a failed one) makes the button ready again.
  useEffect(() => {
    if (!busy) doneRef.current = false;
  }, [busy]);

  const tick = (t) => {
    if (!holdingRef.current) return;
    const p = Math.min(1, (t - startRef.current) / HOLD_MS);
    setProgress(p);
    if (p >= 1) {
      holdingRef.current = false;
      confirm();
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  };

  const startHold = () => {
    if (disabled || busy || holdingRef.current || doneRef.current) return;
    holdingRef.current = true;
    startRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  };

  const endHold = () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    cancelAnimationFrame(rafRef.current);
    setProgress(0);
  };

  const onPointerDown = (e) => {
    if (reduced) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* not supported */ }
    startHold();
  };

  const onKeyDown = (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault(); // no click: the hold decides
    if (reduced || e.repeat) return;
    startHold();
  };

  const onKeyUp = (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (reduced) { tapToConfirm(); return; }
    endHold();
  };

  // Screen readers and reduced motion: tap, then tap again.
  const tapToConfirm = () => {
    if (disabled || busy) return;
    if (armed) { confirm(); return; }
    setArmed(true);
    clearTimeout(armTimerRef.current);
    armTimerRef.current = setTimeout(() => setArmed(false), ARM_MS);
  };

  const onClick = (e) => {
    // detail 0 = activated without a press (screen reader, or a keyboard
    // whose keydown we didn't see). A pointer click after a hold does nothing.
    if (reduced || e.detail === 0) tapToConfirm();
  };

  const text = busy
    ? 'Sending your vote…'
    : armed
      ? 'Tap again to vote'
      : progress > 0
        ? 'Keep holding…'
        : label;

  return (
    <button
      type="button"
      className={`vw-hold ${progress > 0.55 || armed ? 'is-filled' : ''} ${busy ? 'is-busy' : ''}`}
      onPointerDown={onPointerDown}
      onPointerUp={endHold}
      onPointerLeave={endHold}
      onPointerCancel={endHold}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onClick={onClick}
      onContextMenu={(e) => e.preventDefault()}
      disabled={disabled}
      aria-label={armed ? `Tap again to vote for ${name}` : `Press and hold to vote for ${name}`}
      aria-describedby={hintId}
      aria-busy={busy || undefined}
    >
      <span
        className="vw-hold__fill"
        style={{ transform: `scaleX(${armed || busy ? 1 : progress})` }}
        aria-hidden="true"
      />
      <span className="vw-hold__label">
        {/* The check only shows once the hold is complete: it means "done". */}
        {busy && (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
        {text}
      </span>
    </button>
  );
}

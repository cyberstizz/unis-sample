// src/components/PlayerClock.jsx
// ─────────────────────────────────────────────────────────────
// The small parts of the player that show the live time. Each reads the
// player's clock (utils/playerClock.js) itself, so a tick redraws just that
// part, never the whole Player.
//
//   <ClockText>    0:42, or -2:18 with `remaining` (redraws once a second)
//   <SeekRange>    the seek bars (dock and Now Playing): value, the theme
//                  fill (--unp-progress on the input itself) and its
//                  "0:42 of 3:20" for screen readers
//   <MiniScrub>    the mini player's thin line and knob; dragging is still
//                  run by player.jsx, which passes `scrub` while a finger is
//                  on it
//   <WithClock>    hands the time to a child that takes a currentTime prop
//                  (the lyrics views, Pocket Lock), only while it's shown
// ─────────────────────────────────────────────────────────────
import React, { useCallback } from 'react';
import { useClock } from '../utils/playerClock';

function formatClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const wholeSeconds = (t) => Math.floor(t);
// Progress to a tenth of a percent: what the seek bars can show anyway.
const pctOf = (t, duration) => (duration > 0 ? Math.min(100, Math.round((t / duration) * 1000) / 10) : 0);

export function ClockText({ clock, duration = 0, remaining = false }) {
  const left = useCallback((t) => Math.floor(Math.max(0, duration - t)), [duration]);
  const s = useClock(clock, remaining ? left : wholeSeconds);
  return remaining ? <>-{formatClock(s)}</> : <>{formatClock(s)}</>;
}

export function SeekRange({ clock, duration = 0, className, onSeek, pulse = false }) {
  const t = useClock(clock);
  const pct = pctOf(t, duration);
  return (
    <input
      type="range"
      className={className}
      data-pulse={pulse ? '' : undefined}
      min="0"
      max="100"
      step="0.1"
      value={pct}
      onChange={onSeek}
      aria-label="Seek"
      aria-valuetext={`${formatClock(t)} of ${formatClock(duration)}`}
      style={{ '--unp-progress': `${pct}%` }}
    />
  );
}

export function MiniScrub({
  clock, duration = 0, scrub, bubbleLeft = 0,
  onPointerDown, onPointerMove, onPointerUp, onKeyDown,
}) {
  const t = useClock(clock);
  const pct = scrub ? scrub.pct : pctOf(t, duration);
  const shownTime = scrub ? (scrub.pct / 100) * (duration || 0) : t;
  return (
    <div
      className={`unp-scrub ${scrub ? 'is-active' : ''}`}
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration || 0)}
      aria-valuenow={Math.round(shownTime)}
      aria-valuetext={`${formatClock(shownTime)} of ${formatClock(duration)}`}
      style={{ '--unp-progress': `${pct}%` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    >
      <span className="unp-scrub__track" aria-hidden="true"><span className="unp-scrub__fill" /></span>
      <span className="unp-scrub__knob" aria-hidden="true" />
      {scrub?.dragging && (
        <span className="unp-scrub__time" aria-hidden="true" style={{ left: `${bubbleLeft}%` }}>
          {formatClock(shownTime)} / {formatClock(duration)}
        </span>
      )}
    </div>
  );
}

export function WithClock({ clock, children }) {
  const t = useClock(clock);
  return children(t);
}

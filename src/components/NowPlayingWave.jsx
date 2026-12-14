// src/components/NowPlayingWave.jsx
// ─────────────────────────────────────────────────────────────
// Now Playing's seek bar, drawn as the song's own waveform (Dec 2026 redesign,
// canvas "Unis Now Playing redesign").
//
//   • Bars come from the waveform the server measured for the song
//     (utils/songAnalysis.js). A song not measured yet shows low, even bars.
//   • The part already played is in the listener's theme colour; a white
//     playhead line marks where the song is. Both move with the player's
//     clock (utils/playerClock.js), so a tick redraws only this.
//   • A real range input covers the bars: drag or tap anywhere to seek, and
//     arrow keys work. Screen readers hear "1:12 of 3:19".
//   • Moments (when the listener has them on): small faces above the bars at
//     the second each comment was written. Tap one to hear that moment.
//
// Also here, because they read the same clock:
//   <ProgressLine>  the thin line that stays at the very bottom while the
//                   controls are tucked away (Lyrics, lean back)
//   <MomentSlot>    the comment that rises under the cover when the song
//                   reaches its moment; otherwise it shows its children
// Styles: player.scss (.npw, .unp-np__leanline, .unp-moment).
// ─────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useClock } from '../utils/playerClock';
import { ClockText } from './PlayerClock';
import { getAnalysis, subscribeAnalysis, waveformOf } from '../utils/songAnalysis';

const BAR_STEP = 5.5;      // px per bar (3px bar + gap)
const MOMENT_SHOWS_FOR = 6; // seconds a moment stays up under the cover
const PIN_GAP_PCT = 2.6;    // pins closer than this share one spot
const MAX_PINS = 40;

const fmt = (s) => {
  const v = Math.max(0, Math.floor(Number(s) || 0));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

function Face({ name, photo, size = 20 }) {
  const [broken, setBroken] = useState(false);
  if (photo && !broken) {
    return <img className="unp-face" src={photo} alt="" width={size} height={size} onError={() => setBroken(true)} />;
  }
  return <span className="unp-face unp-face--ini" aria-hidden="true">{initials(name)}</span>;
}

export default function NowPlayingWave({ clock, duration = 0, songId, onSeek, moments = null, onMoment }) {
  // The waveform, once the song's measurements are in.
  const wfKey = useSyncExternalStore(
    subscribeAnalysis,
    () => (songId && getAnalysis(songId)?.waveform ? songId : ''),
    () => '',
  );
  const peaks = useMemo(() => (wfKey ? waveformOf(getAnalysis(wfKey)) : null), [wfKey]);

  // As many bars as fit.
  const boxRef = useRef(null);
  const [count, setCount] = useState(64);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry?.contentRect?.width || 0;
      if (w > 0) setCount(Math.max(24, Math.min(240, Math.floor(w / BAR_STEP))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const heights = useMemo(() => {
    const out = new Array(count);
    if (!peaks || !peaks.length) {
      for (let i = 0; i < count; i += 1) out[i] = 0.22;
      return out;
    }
    let max = 0;
    const per = peaks.length / count;
    for (let i = 0; i < count; i += 1) {
      let p = 0;
      const a = Math.floor(i * per);
      const b = Math.max(a + 1, Math.floor((i + 1) * per));
      for (let k = a; k < b && k < peaks.length; k += 1) p = Math.max(p, peaks[k]);
      out[i] = p;
      max = Math.max(max, p);
    }
    for (let i = 0; i < count; i += 1) out[i] = 0.14 + 0.86 * (max > 0 ? out[i] / max : 0.2);
    return out;
  }, [peaks, count]);

  const bars = useMemo(
    () => heights.map((h, i) => <span key={i} style={{ height: `${Math.round(h * 100)}%` }} />),
    [heights],
  );

  // Progress, to a tenth of a percent.
  const select = useCallback((t) => (duration > 0 ? Math.min(1000, Math.round((t / duration) * 1000)) : 0), [duration]);
  const permille = useClock(clock, select);
  const now = (permille / 1000) * duration;

  // Moment pins, thinned so faces never pile up.
  const pins = useMemo(() => {
    if (!moments || !moments.length || !(duration > 0)) return [];
    const kept = [];
    let lastPct = -100;
    for (const m of moments) {
      const pct = Math.min(100, (m.at / duration) * 100);
      if (pct - lastPct < PIN_GAP_PCT) continue;
      kept.push({ ...m, pct });
      lastPct = pct;
      if (kept.length >= MAX_PINS) break;
    }
    return kept;
  }, [moments, duration]);

  return (
    <div className={`npw ${moments ? 'has-moments' : ''}`}>
      {moments && (
        <div className="npw__pins">
          {pins.map((m) => (
            <button
              key={m.id}
              type="button"
              className="npw__pin"
              style={{ left: `${m.pct}%` }}
              onClick={() => onMoment?.(m)}
              aria-label={`Moment by ${m.name} at ${fmt(m.at)}: ${m.text}`}
              title={`${m.name} · ${fmt(m.at)}`}
            >
              <Face name={m.name} photo={m.photo} />
            </button>
          ))}
        </div>
      )}
      <div className="npw__track" ref={boxRef} style={{ '--npw-p': `${permille / 10}%` }}>
        <div className="npw__bars" aria-hidden="true">{bars}</div>
        <div className="npw__bars npw__bars--played" aria-hidden="true">{bars}</div>
        <span className="npw__head" aria-hidden="true" />
        <input
          type="range"
          className="npw__input"
          min="0"
          max="1000"
          step="1"
          value={permille}
          onChange={(e) => onSeek?.((Number(e.target.value) / 1000) * duration)}
          aria-label="Seek"
          aria-valuetext={`${fmt(now)} of ${fmt(duration)}`}
        />
      </div>
      <div className="npw__times">
        <span><ClockText clock={clock} /></span>
        <span><ClockText clock={clock} duration={duration} remaining /></span>
      </div>
    </div>
  );
}

export function ProgressLine({ clock, duration = 0 }) {
  const select = useCallback((t) => (duration > 0 ? Math.min(1000, Math.round((t / duration) * 1000)) : 0), [duration]);
  const permille = useClock(clock, select);
  return <span className="unp-np__leanline" aria-hidden="true" style={{ width: `${permille / 10}%` }} />;
}

// The comment whose moment the song is in right now, if any.
export function MomentSlot({ clock, moments, onOpen, children }) {
  const second = useClock(clock, Math.floor);
  let active = null;
  if (moments && moments.length) {
    for (const m of moments) {
      if (m.at > second) break;
      if (second < m.at + MOMENT_SHOWS_FOR) active = m;
    }
  }
  if (!active) return children;
  return (
    <button
      key={active.id}
      type="button"
      className="unp-moment"
      onClick={onOpen}
      aria-label={`Moment by ${active.name}: ${active.text}. Open comments`}
    >
      <Face name={active.name} photo={active.photo} size={26} />
      <span className="unp-moment__text"><strong>{active.name}</strong> {active.text}</span>
    </button>
  );
}

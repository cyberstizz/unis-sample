// src/components/MotionCoverPicker.jsx
//
// ★ Motion covers, artist side (design: "Unis — Motion Covers" canvas, Upload).
// Pick a clip, choose which 8 seconds loop, optionally smooth the seam, and
// see it on a phone with the areas the player covers marked. The server does
// the real editing (backend MotionCoverService): trims, crops to vertical,
// removes the sound, checks for flashing, smooths the seam, and keeps only a
// small loop. Used by the upload wizard and Edit song.
//
//   <MotionCoverPicker value={motion} onChange={setMotion} artworkUrl=… title=… artist=… />
//   value: null, or { file, url, duration, start, smooth }  (url = object URL for the preview)
//
// Also exports MotionCoverProgress (the checks list while the server works)
// and MotionIcon. Uploading, removing and wording live in utils/motionCover.js.

import React, { useEffect, useRef, useState } from 'react';
import {
  MOTION_MAX_BYTES, MOTION_MIN_SEC, MOTION_MAX_SEC, MOTION_TYPES, MOTION_EXT, motionSec as sec,
} from '../utils/motionCover';
import './motionCoverPicker.scss';

const reduceMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

export const MotionIcon = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="3" width="16" height="18" rx="3" />
    <path d="M9.5 9.2a3.2 3.2 0 1 1-.6 4.4" />
    <path d="M8 8.6v2.4h2.4" />
  </svg>
);

/** Reads a clip's length in the browser, so obvious problems show before uploading. */
function readDuration(url) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    const done = (d) => { v.removeAttribute('src'); v.load?.(); resolve(d); };
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : 0);
    v.onerror = () => done(0);
    v.src = url;
  });
}

const CHECKS = ['Trimming to 8 seconds', 'Cropping to vertical', 'Removing the sound', 'Checking for flashing', 'Smoothing the seam', 'Making it light for phones'];

/**
 * The checks list while the server works (it does them all in one request,
 * so the list walks forward on a timer and finishes when the answer comes).
 *   phase: 'working' | 'done' | 'error'
 */
export function MotionCoverProgress({ phase, smooth = true, message = '' }) {
  const list = smooth ? CHECKS : CHECKS.filter((c) => c !== 'Smoothing the seam');
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (phase !== 'working') return undefined;
    setStep(0);
    const t = setInterval(() => setStep((s) => Math.min(s + 1, list.length - 1)), 900);
    return () => clearInterval(t);
  }, [phase, list.length]);

  return (
    <div className={`mcp-progress is-${phase}`} role="status" aria-live="polite">
      <div className="mcp-progress__head">
        <MotionIcon size={18} />
        {phase === 'working' && 'Making your motion cover…'}
        {phase === 'done' && 'Motion cover ready'}
        {phase === 'error' && 'The motion cover didn’t go through'}
      </div>
      {phase === 'error' ? (
        <p className="mcp-progress__error">{message}</p>
      ) : (
        <ul className="mcp-progress__list">
          {list.map((label, i) => {
            const done = phase === 'done' || i < step;
            const busy = phase === 'working' && i === step;
            return (
              <li key={label} className={done ? 'is-done' : busy ? 'is-busy' : ''}>
                <span className="mcp-progress__mark" aria-hidden="true">
                  {done ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
                  ) : busy ? <span className="mcp-spin" /> : <span className="mcp-dot" />}
                </span>
                {label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Phone preview: the loop (or the still cover) under a sketch of Now Playing. */
function PhonePreview({ url, start, duration, artworkUrl, title, artist, safe }) {
  const ref = useRef(null);
  const reduce = reduceMotion();

  // Loop only the chosen 8 seconds.
  useEffect(() => {
    const v = ref.current;
    if (!v || !url) return undefined;
    const end = Math.min(duration || 0, (start || 0) + MOTION_MAX_SEC);
    const onTime = () => { if (end > 0 && v.currentTime >= end - 0.05) v.currentTime = start || 0; };
    const onMeta = () => { v.currentTime = start || 0; if (!reduce) v.play().catch(() => {}); };
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('loadedmetadata', onMeta);
    if (v.readyState >= 1) onMeta();
    return () => { v.removeEventListener('timeupdate', onTime); v.removeEventListener('loadedmetadata', onMeta); };
  }, [url, start, duration, reduce]);

  return (
    <div className={`mcp-phone${safe ? ' mcp-phone--safe' : ''}`} aria-label="Preview on a phone" role="img">
      {url ? (
        <video ref={ref} className="mcp-phone__loop" src={url} muted loop playsInline preload="metadata" aria-hidden="true" />
      ) : (
        <div className="mcp-phone__still">
          {artworkUrl ? <img src={artworkUrl} alt="" /> : <span className="mcp-phone__blank" />}
        </div>
      )}
      <div className="mcp-phone__scrim" aria-hidden="true" />
      <div className="mcp-phone__ui" aria-hidden="true">
        <strong>{title || 'Your song'}</strong>
        <span>{artist || 'You'}</span>
        <i className="mcp-phone__bar"><b /></i>
        <i className="mcp-phone__play" />
      </div>
      {safe && (
        <div className="mcp-phone__safe" aria-hidden="true">
          <span className="mcp-safe mcp-safe--top">Top bar covers this</span>
          <span className="mcp-safe mcp-safe--mid">Keep faces and key details here</span>
          <span className="mcp-safe mcp-safe--bottom">Title and controls cover this</span>
        </div>
      )}
    </div>
  );
}

export default function MotionCoverPicker({
  value, onChange, artworkUrl, title, artist, existingUrl = null, disabled = false, idPrefix = 'mcp',
}) {
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [safe, setSafe] = useState(true);
  const urlRef = useRef(null);

  // Free the preview URL when the clip changes or the picker goes away.
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError('');
    if (!MOTION_TYPES.includes(f.type) && !MOTION_EXT.test(f.name || '')) {
      setError('That file isn’t a video Unis can use. Choose an MP4, MOV or WEBM clip.');
      return;
    }
    if (f.size > MOTION_MAX_BYTES) {
      setError(`That file is ${Math.round(f.size / 1024 / 1024)} MB. Motion covers can be up to 30 MB, so trim it on your phone first or choose a shorter clip.`);
      return;
    }
    setReading(true);
    const url = URL.createObjectURL(f);
    const duration = await readDuration(url);
    setReading(false);
    if (duration > 0 && duration < MOTION_MIN_SEC) {
      URL.revokeObjectURL(url);
      setError(`That clip is ${duration.toFixed(1)} seconds. A motion cover needs at least 3 seconds so it doesn’t stutter.`);
      return;
    }
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = url;
    // duration 0 = the browser can't read it (some MOV files); the server will.
    onChange({ file: f, url, duration, start: 0, smooth: true });
  };

  const clear = () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setError('');
    onChange(null);
  };

  const long = value && value.duration > MOTION_MAX_SEC;
  const maxStart = long ? Math.max(0, value.duration - MOTION_MAX_SEC) : 0;
  const windowPct = long ? (MOTION_MAX_SEC / value.duration) * 100 : 100;
  const leftPct = long ? (value.start / value.duration) * 100 : 0;

  return (
    <section className={`mcp ${value ? 'has-clip' : ''}`} aria-labelledby={`${idPrefix}-h`}>
      <div className="mcp__head">
        <h3 id={`${idPrefix}-h`}>Motion cover <span>· optional</span></h3>
        <p>Plays in place of your cover while the song plays.</p>
      </div>

      {error && <p className="mcp__error" role="alert">{error}</p>}

      <div className="mcp__grid">
        <div className="mcp__main">
          {!value && (
            <div className="mcp__drop">
              <span className="mcp__drop-icon" aria-hidden="true"><MotionIcon size={26} /></span>
              <div className="mcp__drop-text">
                <strong>{existingUrl ? 'Replace the motion cover' : 'Add a short clip'}</strong>
                <span>3 to 8 seconds works best. Any phone video is fine: Unis trims it, crops it to vertical and removes the sound. MP4, MOV or WEBM, up to 30 MB.</span>
              </div>
              <label className={`mcp__btn mcp__btn--primary ${disabled || reading ? 'is-disabled' : ''}`}>
                {reading ? 'Reading…' : 'Choose a clip'}
                <input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" onChange={pick} disabled={disabled || reading} />
              </label>
            </div>
          )}

          {value && (
            <div className="mcp__picked">
              <p className="mcp__lead">
                {long
                  ? <>Your clip is {sec(value.duration)}. Pick the 8 seconds to loop.</>
                  : value.duration > 0
                    ? <>Your clip is {sec(value.duration)}. It loops as it is.</>
                    : <>Unis will use the first 8 seconds of this clip.</>}
              </p>

              {long && (
                <>
                  <div className="mcp__strip" aria-hidden="true">
                    <span className="mcp__shade" style={{ left: 0, width: `${leftPct}%` }} />
                    <span className="mcp__window" style={{ left: `${leftPct}%`, width: `${windowPct}%` }} />
                    <span className="mcp__shade" style={{ left: `${leftPct + windowPct}%`, right: 0 }} />
                  </div>
                  <label htmlFor={`${idPrefix}-start`} className="mcp__range-label">
                    <span>Start at {sec(value.start)}</span>
                    <span>Ends at {sec(value.start + MOTION_MAX_SEC)}</span>
                  </label>
                  <input
                    id={`${idPrefix}-start`}
                    className="mcp__range"
                    type="range"
                    min="0"
                    max={maxStart.toFixed(1)}
                    step="0.1"
                    value={value.start}
                    disabled={disabled}
                    onChange={(e) => onChange({ ...value, start: Math.min(maxStart, Math.max(0, Number(e.target.value) || 0)) })}
                  />
                </>
              )}

              <label className="mcp__check">
                <input
                  type="checkbox"
                  checked={value.smooth}
                  disabled={disabled}
                  onChange={(e) => onChange({ ...value, smooth: e.target.checked })}
                />
                <span>Smooth the seam <em>· blends the last half-second into the first, so the loop never jumps</em></span>
              </label>

              <div className="mcp__row">
                <span className="mcp__file">{value.file?.name} · {(value.file.size / 1024 / 1024).toFixed(1)} MB</span>
                <label className={`mcp__btn ${disabled ? 'is-disabled' : ''}`}>
                  Choose another
                  <input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" onChange={pick} disabled={disabled} />
                </label>
                <button type="button" className="mcp__btn" onClick={clear} disabled={disabled}>Remove</button>
              </div>
            </div>
          )}
        </div>

        <div className="mcp__preview">
          <PhonePreview
            url={value?.url || existingUrl}
            start={value ? value.start : 0}
            duration={value ? value.duration : 0}
            artworkUrl={artworkUrl}
            title={title}
            artist={artist}
            safe={safe}
          />
          <button type="button" className="mcp__btn mcp__btn--small" aria-pressed={safe} onClick={() => setSafe((s) => !s)}>
            Safe areas: {safe ? 'shown' : 'hidden'}
          </button>
        </div>
      </div>
    </section>
  );
}

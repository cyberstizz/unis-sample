// src/components/MotionCover.jsx
//
// ★ Motion covers: a short muted loop (3–8 s, 720×1280) that some artists add
// in place of their cover art. The server makes it from any clip
// (backend MotionCoverService); the player learns about it from the song
// measurements it already loads (utils/songAnalysis.js → motionUrl).
//
// Rules (design: "Unis — Motion Covers" canvas):
//   • It moves with the music: it plays only while `active` (this song is the
//     one playing) and freezes on the current frame when paused.
//   • Off when the listener turned Motion covers off (Settings → Playback),
//     or the device asks to reduce motion or save data.
//   • Never broken: the still cover stays until the loop is actually playing,
//     and stays for good if the browser refuses to autoplay (iPhone Low Power
//     Mode). No native controls, no grey play button.
//   • Keeps time: the loop's speed is nudged (at most ±10%) so each pass lasts
//     a whole number of bars at the song's tempo. Without a tempo it plays at
//     its own speed.
//   • Pauses while the tab is hidden, and (★ Dec 6 2026, speed) while it's
//     scrolled off screen, so a loop nobody can see never keeps decoding.
//
// Use useMotionCover(songId) (utils/motionCover.js) to know whether a loop may
// show at all, then render <MotionCover> where it goes. onShow(true|false) tells the parent when
// the loop is really on screen, so it can hide the still art.

import React, { useEffect, useRef, useState } from 'react';
import { buildUrl } from '../utils/buildUrl';
import { beatLockedRate, useMotionCover } from '../utils/motionCover';
import './motionCover.scss';

export default function MotionCover({ songId, active, className = '', onShow }) {
  const { motion, allowed } = useMotionCover(songId);
  const ref = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  const src = motion ? buildUrl(motion.url) : null;

  // A new loop gets a fresh chance to autoplay.
  useEffect(() => { setBlocked(false); setPlaying(false); }, [src]);

  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // ★ Off screen (scrolled away): pause. Where the browser can't tell us,
  //   it counts as on screen, as before.
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const v = ref.current;
    if (!v || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (e) setOnScreen(e.isIntersecting);
    });
    io.observe(v);
    return () => { io.disconnect(); setOnScreen(true); };
  }, [src, allowed, blocked]);

  const shouldRun = !!src && allowed && active && !hidden && onScreen && !blocked;

  // Play or freeze with the music.
  useEffect(() => {
    const v = ref.current;
    if (!v || !src) return;
    v.muted = true;
    v.defaultMuted = true;
    v.playbackRate = beatLockedRate(motion?.durationMs, motion?.bpm);
    if (shouldRun) {
      const p = v.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          // NotAllowedError: the browser won't autoplay (e.g. Low Power Mode).
          // Keep the still cover; don't fight it.
          if (err?.name !== 'AbortError') {
            console.info('[MotionCover] autoplay refused, keeping the still cover:', err?.name || err);
            setBlocked(true);
          }
        });
      }
    } else if (!v.paused) {
      v.pause();
    }
  }, [shouldRun, src, motion?.durationMs, motion?.bpm]);

  // Once it has really started, it stays shown while paused (a frozen frame),
  // until the loop goes away or is refused.
  const shown = !!src && allowed && !blocked && playing;
  useEffect(() => { onShow?.(shown); }, [shown, onShow]);
  useEffect(() => () => onShow?.(false), [onShow]);

  if (!src || !allowed || blocked) return null;

  return (
    <video
      ref={ref}
      className={`motion-cover ${shown ? 'is-shown' : ''} ${className}`.trim()}
      src={src}
      muted
      loop
      playsInline
      preload="auto"
      disablePictureInPicture
      disableRemotePlayback
      controls={false}
      aria-hidden="true"
      tabIndex={-1}
      onPlaying={() => setPlaying(true)}
      onError={() => {
        console.warn('[MotionCover] the loop failed to load; keeping the still cover', songId);
        setBlocked(true);
      }}
    />
  );
}

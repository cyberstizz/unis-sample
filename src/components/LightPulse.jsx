// src/components/LightPulse.jsx — turns Pulse on for the whole app.
//
// Mounted once beside the player (App.jsx). While music plays it follows the
// kick drum (utils/lightPulse.js) and lights every element marked
// data-pulse. It also draws the app-wide theme glow that breathes on the
// kick (styles: .unis-pulse-glow in unis-design-tokens.scss); at rest that
// glow is invisible, so the app looks exactly as before.
import React, { useContext, useEffect, useState } from 'react';
import { PlayerContext } from '../context/playercontext';
import { usePlaybackSettings } from '../utils/playbackSettings';
import { startLightPulse } from '../utils/lightPulse';

const REDUCE = '(prefers-reduced-motion: reduce)';

function useReducedMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? !!window.matchMedia(REDUCE)?.matches
      : false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(REDUCE);
    if (!mq?.addEventListener) return undefined;
    const on = (e) => setReduced(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

export default function LightPulse() {
  const { isPlaying, audioRef, currentMedia } = useContext(PlayerContext) || {};
  const [settings] = usePlaybackSettings();
  const reduced = useReducedMotion();
  const on = settings.lightPulse && !reduced;
  const kind = currentMedia?.type || 'song'; // audio vs video element

  useEffect(() => {
    if (!on || !isPlaying || !audioRef?.current) return undefined;
    return startLightPulse(audioRef.current);
  }, [on, isPlaying, audioRef, kind]);

  return <div className="unis-pulse-glow" data-pulse aria-hidden="true" />;
}

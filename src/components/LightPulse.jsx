// src/components/LightPulse.jsx — runs Pulse while something that pulses is
// on screen.
//
// Mounted once beside the player (App.jsx). While music plays it follows the
// kick drum (utils/lightPulse.js) and lights every element marked data-pulse:
// Now Playing's blooms, halo, cover and seek bar, and the song page's glow.
//
// ★ Dec 6 2026 (speed): it no longer draws the app-wide theme glow behind
//   every page. That glow sat under all the frosted-glass panels, and each
//   swell made them re-blur many times a second. And it only runs while Now
//   Playing is open or a page has asked for it (usePulseSpot, the playing
//   song's page), so ordinary browsing does no pulse work at all.
import { useContext, useEffect, useState } from 'react';
import { PlayerContext } from '../context/playercontext';
import { usePlaybackSettings } from '../utils/playbackSettings';
import { startLightPulse, usePulseSpotsOn } from '../utils/lightPulse';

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
  const { isPlaying, audioRef, currentMedia, isExpanded } = useContext(PlayerContext) || {};
  const [settings] = usePlaybackSettings();
  const reduced = useReducedMotion();
  const spotsOn = usePulseSpotsOn();
  const on = settings.lightPulse && !reduced;
  const needed = !!isExpanded || spotsOn;    // something that pulses is showing
  const kind = currentMedia?.type || 'song'; // audio vs video element

  useEffect(() => {
    if (!on || !needed || !isPlaying || !audioRef?.current) return undefined;
    return startLightPulse(audioRef.current);
  }, [on, needed, isPlaying, audioRef, kind]);

  return null;
}

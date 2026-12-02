// src/utils/motionCover.js
//
// ★ Motion covers: the helpers shared by components/MotionCover.jsx (playing)
// and components/MotionCoverPicker.jsx (adding). Backend: MotionCoverService,
// POST/DELETE /v1/media/song/{id}/motion.

import { useEffect, useSyncExternalStore } from 'react';
import { apiCall } from '../components/axiosInstance';
import { getMotion, loadAnalysis, patchAnalysis, subscribeAnalysis } from './songAnalysis';
import { usePlaybackSettings } from './playbackSettings';

export const MOTION_MAX_BYTES = 30 * 1024 * 1024;
export const MOTION_MIN_SEC = 3;
export const MOTION_MAX_SEC = 8;
export const MOTION_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
export const MOTION_EXT = /\.(mp4|m4v|mov|webm)$/i;
const UPLOAD_TIMEOUT_MS = 3 * 60 * 1000;

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReduce(fn) {
  const mq = typeof window !== 'undefined' ? window.matchMedia?.(REDUCE_QUERY) : null;
  if (!mq) return () => {};
  mq.addEventListener?.('change', fn);
  return () => mq.removeEventListener?.('change', fn);
}
const getReduce = () => (typeof window !== 'undefined' && !!window.matchMedia?.(REDUCE_QUERY)?.matches);

/** True when the browser says the user wants to save data (Chrome on Android, Data Saver). */
const wantsSaveData = () => {
  try {
    return !!(typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData);
  } catch {
    return false;
  }
};

/**
 * Speed that makes one pass of the loop last whole bars at the song's tempo.
 * 4 beats a bar. Tries the nearest bar counts and keeps the change within ±10%.
 */
export function beatLockedRate(loopMs, bpm) {
  const natural = Number(loopMs) / 1000;
  const tempo = Number(bpm);
  if (!(natural > 0) || !(tempo >= 40 && tempo <= 220)) return 1;
  const bar = 240 / tempo;
  const near = Math.max(1, Math.round(natural / bar));
  let best = 1;
  let bestDiff = Infinity;
  for (const bars of [near, near - 1, near + 1]) {
    if (bars < 1) continue;
    const rate = natural / (bars * bar);
    const diff = Math.abs(rate - 1);
    if (rate >= 0.9 && rate <= 1.1 && diff < bestDiff) { best = rate; bestDiff = diff; }
  }
  return Math.round(best * 1000) / 1000;
}

/**
 * { motion, allowed, setting, systemOff } for a song.
 *   motion     {url, durationMs, bpm} or null (no loop)
 *   allowed    the loop may show (setting on, no reduce-motion, no save-data)
 *   setting    the listener's own Motion covers switch
 *   systemOff  the device asked for less motion or less data
 */
export function useMotionCover(songId) {
  const [settings] = usePlaybackSettings();
  const reduce = useSyncExternalStore(subscribeReduce, getReduce, () => false);
  const motion = useSyncExternalStore(
    subscribeAnalysis,
    () => (songId ? getMotionKey(songId) : ''),
    () => '',
  );
  useEffect(() => {
    if (songId) loadAnalysis([songId]).catch(() => {});
  }, [songId]);
  const systemOff = reduce || wantsSaveData();
  const m = motion ? getMotion(songId) : null;
  return {
    motion: m,
    allowed: !!m && settings.motionCovers && !systemOff,
    setting: settings.motionCovers,
    systemOff,
  };
}

// A stable string for useSyncExternalStore (objects would re-render forever).
function getMotionKey(songId) {
  const m = getMotion(songId);
  return m ? `${m.url}|${m.durationMs}|${m.bpm ?? ''}` : '';
}

/** "8.0 s" */
export const motionSec = (n) => `${(Math.round(n * 10) / 10).toFixed(1)} s`;

/** "8.0 s loop from 3.4 s · seam smoothed" for a picked clip, or "—". */
export function describeMotion(v) {
  if (!v) return '—';
  const len = Math.min(MOTION_MAX_SEC, (v.duration || 0) - (v.start || 0));
  const from = v.duration > MOTION_MAX_SEC ? ` from ${motionSec(v.start || 0)}` : '';
  return `${motionSec(len)} loop${from}${v.smooth ? ' · seam smoothed' : ''}`;
}

export async function uploadMotionCover(songId, value) {
  const fd = new FormData();
  fd.append('file', value.file);
  fd.append('start', String(Math.max(0, value.start || 0)));
  fd.append('smooth', value.smooth ? 'true' : 'false');
  const res = await apiCall({
    url: `/v1/media/song/${songId}/motion`,
    method: 'post',
    data: fd,
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: UPLOAD_TIMEOUT_MS,
  });
  const data = res?.data || {};
  patchAnalysis(songId, { motionUrl: data.motionUrl || null, motionDurationMs: data.motionDurationMs || null });
  console.info('[MotionCover] added', songId, data.motionDurationMs, 'ms', data.sizeBytes, 'bytes');
  return data;
}

export async function removeMotionCover(songId) {
  await apiCall({ url: `/v1/media/song/${songId}/motion`, method: 'delete' });
  patchAnalysis(songId, { motionUrl: null, motionDurationMs: null });
  console.info('[MotionCover] removed', songId);
}

/** The server's error in plain words, or a fallback. */
export function motionError(err) {
  return err?.response?.data?.error
    || (err?.code === 'ECONNABORTED' ? 'That took too long. Try a shorter clip or a better connection.' : '')
    || 'The motion cover didn’t go through. Try again.';
}

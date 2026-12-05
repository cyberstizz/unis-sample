// src/components/ListenMeter.jsx
//
// Listening time for Your stats and Rewind. Renders nothing.
//
// It only WATCHES the player (currentMedia and isPlaying from PlayerContext)
// and never touches audio, the queue, plays or points. While a song plays it
// counts the seconds; when the song changes (or after 3 minutes on one song,
// or when the tab is hidden or closed) it sends one small report:
//
//   POST /v1/stats/listen  { songId, seconds }
//
// So it's about one call per song. The server caps each report at the song's
// length (ListenTimeService) and ignores bad ones, and a report that fails is
// simply dropped: it can't break playback or anything else.
//
// Unsent seconds are kept in localStorage, so closing the tab mid-song still
// counts them on the next visit. Signed out: nothing is counted or sent.

import { useContext, useEffect, useRef } from 'react';
import { PlayerContext } from '../context/playercontext';
import { apiCall } from './axiosInstance';

const PENDING_KEY = 'unis-listen-pending';
const FLUSH_EVERY_SECS = 180;      // a long listen on one song (repeat-one) reports in parts
const MAX_SEGMENT_SECS = 20 * 60;  // a single unbroken stretch never counts more than this
const CHECK_MS = 30 * 1000;

const API_BASE = (() => {
  const dev = import.meta.env.DEV && import.meta.env.VITE_USE_REAL_API === 'true';
  if (dev) return 'http://localhost:8080/api';
  return import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080';
})();

const songIdOf = (media) => {
  if (!media) return null;
  const type = media.type || 'song';
  if (type !== 'song') return null;
  return media.songId || media.id || null;
};

// Leftovers belong to whoever was signed in; a different sign-in drops them.
const tokenTag = () => (localStorage.getItem('token') || '').slice(-16);

const readPending = () => {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writePending = (songId, secs) => {
  try {
    if (songId && secs >= 1 && tokenTag()) {
      localStorage.setItem(PENDING_KEY, JSON.stringify({ songId, secs: Math.round(secs), who: tokenTag() }));
    }
    else localStorage.removeItem(PENDING_KEY);
  } catch { /* storage full or blocked: the next report still goes */ }
};

/** Normal send, through the app's API client. Failures are ignored. */
const send = (songId, secs) => {
  if (!songId || secs < 1 || !localStorage.getItem('token')) return;
  apiCall({ method: 'post', url: '/v1/stats/listen', data: { songId, seconds: Math.round(secs) } })
    .catch((err) => console.debug('[ListenMeter] report not sent:', err?.message));
};

/** Send that survives the tab closing (fetch keepalive). */
const sendOnExit = (songId, secs) => {
  const token = localStorage.getItem('token');
  if (!songId || secs < 1 || !token) return false;
  try {
    fetch(`${API_BASE}/v1/stats/listen`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ songId, seconds: Math.round(secs) }),
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
};

export default function ListenMeter() {
  const { currentMedia, isPlaying } = useContext(PlayerContext);
  // { songId, secs (banked), since (ms timestamp while playing, else null) }
  const meter = useRef({ songId: null, secs: 0, since: null });

  // Bank the running stretch into secs.
  const bank = () => {
    const m = meter.current;
    if (m.since) {
      const stretch = Math.min((Date.now() - m.since) / 1000, MAX_SEGMENT_SECS);
      if (stretch > 0) m.secs += stretch;
      m.since = Date.now();
    }
    writePending(m.songId, m.secs);
  };

  // Leftover seconds from a tab that closed before it could report.
  useEffect(() => {
    const left = readPending();
    if (left?.songId && left.secs >= 1 && left.who && left.who === tokenTag()) send(left.songId, left.secs);
    writePending(null, 0);
  }, []);

  // Song changes, play and pause.
  useEffect(() => {
    const m = meter.current;
    const id = songIdOf(currentMedia);
    bank();
    if (id !== m.songId) {
      if (m.songId && m.secs >= 1) send(m.songId, m.secs);
      meter.current = { songId: id, secs: 0, since: null };
    }
    meter.current.since = isPlaying && id ? Date.now() : null;
    writePending(meter.current.songId, meter.current.secs);
  }, [currentMedia, isPlaying]);

  // Long listens on one song, and the tab being hidden or closed.
  useEffect(() => {
    const timer = setInterval(() => {
      bank();
      const m = meter.current;
      if (m.songId && m.secs >= FLUSH_EVERY_SECS) {
        send(m.songId, m.secs);
        m.secs = 0;
        writePending(m.songId, 0);
      }
    }, CHECK_MS);

    const onHide = () => {
      bank();
      const m = meter.current;
      if (m.songId && m.secs >= 1 && sendOnExit(m.songId, m.secs)) {
        m.secs = 0;
        writePending(m.songId, 0);
      }
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') onHide(); };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onHide);
    };
  }, []);

  return null;
}

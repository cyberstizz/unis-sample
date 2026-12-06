// src/components/NowPlayingLyricLine.jsx
// ─────────────────────────────────────────────────────────────
// The line being sung, under the cover on Now Playing (like Spotify's lyric
// preview), with the next line faded beneath it. Tap it and the full
// Lyrics view opens.
//
//   • Only for songs with timed lyrics. Untimed or none: renders nothing,
//     so the cover keeps its full size (Now Playing's stage is flexible and
//     takes back the room).
//   • Intros and instrumental breaks show three soft dots with the line
//     that's coming next.
//   • Reads the player's clock 10 times a second, only while Now Playing is
//     open (`live`; ★ Dec 6 2026, speed), and re-renders only when the line
//     (or the break) changes. Opening Now Playing catches it up at once. Lyrics come from the same per-visit cache
//     as the Lyrics view, so opening it afterwards is instant.
//   • On/off is a per-device setting (utils/lyricLinePref.js), switched from
//     Now Playing's ⋯ menu; player.jsx simply doesn't render this when off.
// Styles: nowPlayingLyricLine.scss.
// ─────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { fetchLyrics } from '../utils/lyricsCache';
import { parseLrc, LEAD_SECONDS } from '../utils/lrc';
import './nowPlayingLyricLine.scss';

// A break: the next line is at least this far off, and the current one has
// been up this long.
const BREAK_GAP = 12;
const BREAK_AFTER = 7;
// After the last line, it stays up this long before the dots.
const END_HOLD = 8;

/** { index, rest }: the line being sung (-1 before the first) and whether it's a break. */
function lineState(lines, now) {
  const t = now + LEAD_SECONDS;
  let i = -1;
  for (let k = 0; k < lines.length; k++) {
    if (lines[k].t <= t) i = k; else break;
  }
  if (i < 0) return { index: -1, rest: true };
  const next = lines[i + 1];
  const shownFor = t - lines[i].t;
  if (next ? (next.t - lines[i].t >= BREAK_GAP && shownFor >= BREAK_AFTER) : shownFor >= END_HOLD) {
    return { index: i, rest: true };
  }
  return { index: i, rest: false };
}

const CHECK_MS = 100;

export default function NowPlayingLyricLine({ media, mediaRef, onOpen, live = true }) {
  const songId = media?.id || media?.songId;
  const [lines, setLines] = useState([]);
  const [pos, setPos] = useState({ index: -1, rest: true });

  useEffect(() => {
    let alive = true;
    setLines([]);
    fetchLyrics(songId).then((d) => {
      if (alive) setLines(parseLrc(d?.syncedLyrics));
    });
    return () => { alive = false; };
  }, [songId]);

  useEffect(() => {
    if (!lines.length || !live) return undefined;
    let last = '';
    const tick = () => {
      const el = mediaRef?.current;
      const next = lineState(lines, el ? el.currentTime : 0);
      const key = `${next.index}:${next.rest}`;
      if (key !== last) { last = key; setPos(next); }
    };
    tick();
    const id = setInterval(tick, CHECK_MS);
    return () => clearInterval(id);
  }, [lines, mediaRef, live]);

  const view = useMemo(() => {
    if (!lines.length) return null;
    const { index, rest } = pos;
    const current = !rest && index >= 0 ? lines[index].text : '';
    const upcoming = lines[index + 1]?.text || '';
    return { index, rest, current, upcoming };
  }, [lines, pos]);

  if (!view) return null;

  const label = view.rest
    ? `Lyrics. ${view.upcoming ? `Next: ${view.upcoming}. ` : ''}Open the full lyrics`
    : `Lyrics: ${view.current}. Open the full lyrics`;

  return (
    <button type="button" className="npl" onClick={onOpen} aria-label={label}>
      <span className="npl__text">
        {view.rest ? (
          <span className="npl__dots" aria-hidden="true"><i /><i /><i /></span>
        ) : (
          <span key={view.index} className="npl__now">{view.current}</span>
        )}
        <span className="npl__next" aria-hidden="true">{view.upcoming || ' '}</span>
      </span>
      <span className="npl__open" aria-hidden="true"><Maximize2 size={16} /></span>
    </button>
  );
}

// src/utils/lyricLinePref.js
// The "Lyrics under the cover" setting on Now Playing (the ⋯ menu switch),
// remembered on this device. On unless switched off.
const PREF_KEY = 'unis_np_lyric_line';

export function lyricLineOn() {
  try { return localStorage.getItem(PREF_KEY) !== 'off'; } catch { return true; }
}

export function setLyricLineOn(on) {
  try { localStorage.setItem(PREF_KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
}

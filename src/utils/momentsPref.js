// src/utils/momentsPref.js
// The "Moments" setting on Now Playing (the ⋯ card's switch), remembered on
// this device. OFF until the listener switches it on: someone new to the
// player sees a calm screen, and people who want comments riding along the
// song turn it on in one tap (Dec 2026, Charles's call).
//
// On: comment pins sit on the waveform, a comment rises under the cover when
// the song reaches it, and a comment written from Now Playing is stamped with
// the second it was written at.
const PREF_KEY = 'unis_np_moments';

export function momentsOn() {
  try { return localStorage.getItem(PREF_KEY) === 'on'; } catch { return false; }
}

export function setMomentsOn(on) {
  try { localStorage.setItem(PREF_KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
}

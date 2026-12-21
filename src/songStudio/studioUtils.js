// src/songStudio/studioUtils.js
// Small shared helpers for the Music tab's song table (MusicCatalog) and the
// Song studio, so both read a song's numbers and states the same way.

import { formatCents } from '../utils/platformFee';

export const fmt = (n) => Number(n || 0).toLocaleString('en-US');

export const songIdOf = (song) => song?.songId || song?.id || null;
export const playsOf = (song) => Number(song?.playCount ?? song?.plays ?? 0);
export const likesOf = (song) => Number(song?.likes ?? song?.likeCount ?? 0);
// voteCount comes from GET /v1/media/songs/artist/{id} (MediaService.attachVoteCounts).
export const votesOf = (song) => Number(song?.voteCount ?? song?.votes ?? 0);

/** 'timed' | 'words' | 'none' */
export function lyricsState(song) {
  if (song?.syncedLyrics && String(song.syncedLyrics).trim()) return 'timed';
  if (song?.lyrics && String(song.lyrics).trim()) return 'words';
  return 'none';
}

export const LYRICS_LABEL = { timed: 'Timed lyrics', words: 'Words only', none: 'No lyrics' };

/** "$1.29", "Free" or "Off" */
export function downloadLabel(song) {
  const policy = song?.downloadPolicy || 'free';
  if (policy === 'paid' && song?.downloadPrice) return formatCents(song.downloadPrice);
  if (policy === 'unavailable') return 'Off';
  return 'Free';
}

/** "3:21" from a duration in milliseconds. */
export function clockOf(ms) {
  const total = Math.round(Number(ms || 0) / 1000);
  if (!total) return '';
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export const STUDIO_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'details', label: 'Details', edit: true },
  { id: 'lyrics', label: 'Lyrics', edit: true },
  { id: 'sales', label: 'Sales' },
];

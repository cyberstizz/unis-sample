// src/LibraryLists.test.jsx
//
// The feed's "Jump back in" row (JumpBackIn). Dec 2026: each tile takes the
// colour of its own artwork, and Liked Songs takes the theme colour of its
// heart. Also: hidden for new listeners, and a tile plays its song.

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./layout', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('./SongMenu', () => ({
  default: () => null,
  anchorFromEvent: () => ({}),
  useSongMenuGestures: () => ({}),
}));
vi.mock('./context/FeedbackContext', () => ({
  useFeedback: () => ({ info: vi.fn(), success: vi.fn(), error: vi.fn() }),
  errorMessage: () => '',
}));

const mockAuth = { user: { userId: 'u1' } };
vi.mock('./context/AuthContext', () => ({ useAuth: () => mockAuth }));

const mockRequestPlay = vi.fn();
vi.mock('./context/playercontext', async () => {
  const React = await import('react');
  return { PlayerContext: React.createContext({ requestPlay: (...a) => mockRequestPlay(...a) }) };
});

const mockApiCall = vi.fn();
vi.mock('./components/axiosInstance', () => ({ apiCall: (...a) => mockApiCall(...a) }));

vi.mock('./utils/songTrack', () => ({
  songToTrack: (s) => (s ? { id: s.songId, title: s.title, artist: s.artist, artworkUrl: s.artworkUrl || null } : null),
}));

vi.mock('./playback.scss', () => ({}));

import { JumpBackIn } from './LibraryLists';

const RECENT = [
  { song: { songId: 's1', title: 'No More Heroes', artist: 'stizz', artworkUrl: '/s1.jpg' } },
  { song: { songId: 's2', title: 'No Art Song', artist: 'Maya Rae' } },
];

const renderRow = () => ({
  user: userEvent.setup(),
  ...render(<MemoryRouter><JumpBackIn /></MemoryRouter>),
});

describe('JumpBackIn (feed)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.user = { userId: 'u1' };
    mockApiCall.mockResolvedValue({ data: RECENT });
  });

  it('colours each tile with its own artwork', async () => {
    renderRow();
    const tile = await screen.findByRole('button', { name: /No More Heroes/ });
    expect(tile.querySelector('.jbi-wash').style.backgroundImage).toBe('url("/s1.jpg")');
    expect(tile.querySelector('.jbi-art img').getAttribute('src')).toBe('/s1.jpg');
  });

  it('uses the placeholder art (and its colour) when a song has none', async () => {
    renderRow();
    const tile = await screen.findByRole('button', { name: /No Art Song/ });
    expect(tile.querySelector('.jbi-wash').style.backgroundImage).toBe('url("/assets/placeholder.jpg")');
  });

  it('gives Liked Songs the theme-colour wash', async () => {
    renderRow();
    const liked = await screen.findByRole('link', { name: /Liked Songs/ });
    expect(liked.querySelector('.jbi-wash--liked')).not.toBeNull();
    expect(liked).toHaveAttribute('href', '/liked');
  });

  it('plays a song when you tap its tile', async () => {
    const { user } = renderRow();
    await user.click(await screen.findByRole('button', { name: /No More Heroes/ }));
    expect(mockRequestPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }));
  });

  it('stays hidden for someone who has not played anything', async () => {
    mockApiCall.mockResolvedValue({ data: [] });
    const { container } = renderRow();
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector('.jbi')).toBeNull();
  });
});

// src/homePage.test.jsx
//
// Home (Dec 2026, the "Music first" redesign). What it checks:
//   • The race is never empty and never one title by itself: three songs,
//     two and the artist behind the #1, one and the artist who made it, or
//     the last finished race when nobody has scored today.
//   • Covers and titles open pages, ▶ plays, and playing never POSTs a play.
//   • The playlist spotlight reads song lengths in milliseconds.

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));

vi.mock('./layout', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('./components/AdSlot', () => ({ default: () => null }));
vi.mock('./components/RewindBanner', () => ({ default: () => null }));
vi.mock('./LastWonNotification', () => ({ default: () => null }));
vi.mock('./AuthGateSheet', () => ({
  default: () => null,
  useAuthGate: () => ({ triggerGate: vi.fn(), gateProps: {} }),
  incrementGateSongCount: vi.fn(),
}));
vi.mock('./SongMenu', () => ({
  default: () => null,
  KebabIcon: () => null,
  anchorFromEvent: () => ({}),
  useSongMenuGestures: () => ({}),
  hasSongMenu: () => false,
}));
const mockAuth = { user: null, isGuest: true };
vi.mock('./context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('./context/FeedbackContext', () => ({
  useFeedback: () => ({ info: vi.fn(), success: vi.fn(), error: vi.fn() }),
}));
const mockRequestPlay = vi.fn();
const mockTogglePlay = vi.fn();
const mockPlayer = { playlists: [], followedPlaylists: [], currentMedia: null, isPlaying: false, togglePlayPause: () => mockTogglePlay() };
vi.mock('./context/playercontext', async () => {
  const React = await import('react');
  return {
    PlayerContext: React.createContext(new Proxy({}, {
      get: (_, key) => (key === 'requestPlay' ? (...a) => mockRequestPlay(...a) : mockPlayer[key]),
    })),
  };
});
vi.mock('./utils/releaseAlerts', () => ({
  ALERTS_CHANGED: 'unis:alerts-changed',
  fetchAlertSummary: () => Promise.resolve({ inApp: false }),
}));
vi.mock('./utils/buildUrl', () => ({ buildUrl: (u) => u || null }));

const mockFetchStandings = vi.fn();
vi.mock('./utils/standings', () => ({
  fetchStandings: (...a) => mockFetchStandings(...a),
  formatCloseTime: () => '12:00 AM',
  describeBoard: () => ({ title: 'Yesterday’s final' }),
}));

const mockApiCall = vi.fn();
vi.mock('./components/axiosInstance', () => ({ apiCall: (...a) => mockApiCall(...a) }));

vi.mock('./homePage.scss', () => ({}));
vi.mock('./releaseAlerts.scss', () => ({}));
vi.mock('./components/musicKit.scss', () => ({}));
vi.mock('./components/raceDuo.scss', () => ({}));

import HomePage from './homePage';

// ── Data ──────────────────────────────────────────────────────────────────
const song = (n, extra = {}) => ({
  id: `s${n}`, name: `Song ${n}`, artistName: `Artist ${n}`, artistId: `a${n}`,
  artwork: `/art${n}.jpg`, fileUrl: `/s${n}.mp3`, points: 40 - n, ...extra,
});
const quiet = (n) => song(n, { points: 0 });
const PROFILE = {
  userId: 'a1', username: 'Artist 1', photoUrl: '/a1.jpg',
  bio: 'Harlem born, Lenox Ave raised. Making records since 2014.',
  jurisdiction: { name: 'Uptown Harlem' },
};
const PLAYLIST = { playlistId: 'pl1', name: 'Stoop Sessions', type: 'community', followerCount: 214, songCount: 2, firstFourArtworks: ['/x1.jpg'] };
const TRACKS = [
  { songId: 't1', title: 'First Track', artistName: 'One', fileUrl: '/t1.mp3', duration: 150000 },
  { songId: 't2', title: 'Second Track', artistName: 'Two', fileUrl: '/t2.mp3', duration: 167000 },
];

let boards;
let api;
const HARLEM = '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3';
const UPTOWN = '52740de0-e4e9-4c9e-b68e-1e170f6788c4';

const board = (entries, state = 'LIVE') => ({ state, closesAt: null, entries });
const renderHome = () => ({ user: userEvent.setup(), ...render(<HomePage />) });
const race = () => screen.getByRole('region', { name: "Today's race" });
const signIn = (extra = {}) => { mockAuth.user = { userId: 'u1', username: 'charles', jurisdiction: { name: 'Harlem' }, ...extra }; mockAuth.isGuest = false; };

beforeEach(() => {
  vi.clearAllMocks();
  boards = { daily: board([song(1), song(2), song(3)]), weekly: board([]), artists: board([]) };
  api = { profile: PROFILE, followers: 1204, fresh: [], playlists: [], votes: [] };
  mockFetchStandings.mockImplementation(({ type, period, jurisdictionId }) => {
    const answer = type === 'artist' ? boards.artists : period === 'weekly' ? boards.weekly : (boards[jurisdictionId] || boards.daily);
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
  mockApiCall.mockImplementation(({ url }) => {
    if (url.startsWith('/v1/media/new')) return Promise.resolve({ data: api.fresh });
    if (url.startsWith('/v1/vote/history')) return Promise.resolve({ data: api.votes });
    if (url.startsWith('/v1/playlists/place/')) return Promise.resolve({ data: api.playlists });
    if (url === '/v1/playlists/pl1') return Promise.resolve({ data: { ...PLAYLIST, tracks: TRACKS } });
    if (url.startsWith('/v1/users/profile/')) return api.profile ? Promise.resolve({ data: api.profile }) : Promise.reject(new Error('404'));
    if (url.endsWith('/followers/count')) return Promise.resolve({ data: { count: api.followers } });
    return Promise.resolve({ data: [] });
  });
});

afterEach(() => {
  mockAuth.user = null;
  mockAuth.isGuest = true;
  Object.assign(mockPlayer, { playlists: [], currentMedia: null, isPlaying: false });
});

describe('Home: the race', () => {
  it('three songs: #1 fills the page, #2 and #3 stand beside it, no points and no percentages', async () => {
    renderHome();
    expect(await within(race()).findByRole('button', { name: 'Song 1' })).toBeInTheDocument();
    expect(within(race()).getByRole('heading', { level: 1, name: /What’s\s*Harlem\s*playing/ })).toBeInTheDocument();
    expect(within(race()).getByRole('button', { name: 'Open Song 2 by Artist 2, number 2' })).toBeInTheDocument();
    expect(within(race()).getByRole('button', { name: 'Open Song 3 by Artist 3, number 3' })).toBeInTheDocument();
    expect(within(race()).getByText('Live, closes at midnight')).toBeInTheDocument();
    expect(within(race()).queryByText(/pts|%/)).toBeNull();
    expect(mockApiCall.mock.calls.some(([c]) => c.url.startsWith('/v1/users/profile/'))).toBe(false);
  });

  it('the cover is shown sharp: a real image, never a blurred background', async () => {
    const { container } = renderHome();
    await within(race()).findByRole('button', { name: 'Song 1' });
    expect(container.querySelector('.hm-race__art img')).toHaveAttribute('src', '/art1.jpg');
    expect(container.querySelector('[class*="wash"]')).toBeNull();
  });

  it('two songs: both, and the artist behind the #1', async () => {
    boards.daily = board([song(1), song(2), quiet(3)]);
    const { user } = renderHome();
    const maker = await screen.findByRole('button', { name: 'Behind the #1: Artist 1. Open their page' });
    expect(within(race()).getByRole('button', { name: /^Open Song 2/ })).toBeInTheDocument();
    expect(within(race()).queryByText('Song 3')).toBeNull();
    await user.click(maker);
    expect(mockNavigate).toHaveBeenCalledWith('/artist/a1');
  });

  it('one song: the song and the artist who made it, no percentage, no other titles', async () => {
    boards.daily = board([song(1), quiet(2), quiet(3)]);
    renderHome();
    const maker = await screen.findByRole('button', { name: 'Made by: Artist 1. Open their page' });
    expect(await within(maker).findByText('Harlem born, Lenox Ave raised.')).toBeInTheDocument();
    expect(within(maker).getByText('Uptown Harlem, 1,204 followers')).toBeInTheDocument();
    expect(within(race()).queryByText(/Song 2|Song 3/)).toBeNull();
    expect(within(race()).queryByText(/%|pts/)).toBeNull();
  });

  it('one song, and the artist’s page won’t load: their name still shows', async () => {
    api.profile = null;
    boards.daily = board([song(1)]);
    renderHome();
    expect(await screen.findByRole('button', { name: 'Made by: Artist 1. Open their page' })).toBeInTheDocument();
  });

  it('nobody has scored: the last finished race’s top three, even with no points in it', async () => {
    boards.daily = board([quiet(1), quiet(2), quiet(3)], 'PREVIOUS_FINAL');
    renderHome();
    expect(await within(race()).findByRole('button', { name: 'Song 1' })).toBeInTheDocument();
    expect(within(race()).getByRole('button', { name: /^Open Song 2/ })).toBeInTheDocument();
    expect(within(race()).getByRole('button', { name: /^Open Song 3/ })).toBeInTheDocument();
    expect(within(race()).getByText('Yesterday’s final')).toBeInTheDocument();
    expect(within(race()).getByText('Today’s race starts with the first play, like or vote.')).toBeInTheDocument();
    expect(within(race()).queryByText(/open|Nobody|No votes/i)).toBeNull();
    expect(within(race()).getByRole('button', { name: 'Sign in to vote' })).toBeInTheDocument();
  });

  it('a place with no songs of its own shows Harlem’s race', async () => {
    signIn({ jurisdiction: { jurisdictionId: UPTOWN, name: 'Uptown Harlem' } });
    boards[UPTOWN] = board([], 'PREVIOUS_FINAL');
    boards[HARLEM] = board([song(1), song(2), song(3)]);
    const { user } = renderHome();
    expect(await within(race()).findByRole('heading', { level: 1, name: /What’s\s*Harlem\s*playing/ })).toBeInTheDocument();
    await user.click(await within(race()).findByRole('button', { name: /See the full race/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/charts?type=song&period=daily&genre=all&place=harlem');
  });

  it('a race that can’t load says so and tries again', async () => {
    boards.daily = new Error('500');
    const { user } = renderHome();
    expect(await within(race()).findByText('Today’s race couldn’t load.')).toBeInTheDocument();
    boards.daily = board([song(1), song(2), song(3)]);
    await user.click(within(race()).getByRole('button', { name: 'Try again' }));
    expect(await within(race()).findByRole('button', { name: 'Song 1' })).toBeInTheDocument();
  });

  it('▶ plays the leader; the title opens it; ▶ again on the playing song pauses it', async () => {
    const { user, rerender } = renderHome();
    await user.click(await within(race()).findByRole('button', { name: 'Play Song 1' }));
    expect(mockRequestPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 's1', url: '/s1.mp3' }));
    expect(mockApiCall.mock.calls.some(([c]) => /\/play$/.test(c.url))).toBe(false);
    await user.click(within(race()).getByRole('button', { name: 'Song 1' }));
    expect(mockNavigate).toHaveBeenCalledWith('/song/s1');
    Object.assign(mockPlayer, { currentMedia: { id: 's1' }, isPlaying: true });
    rerender(<HomePage key="again" />);
    await user.click(await within(race()).findByRole('button', { name: 'Pause Song 1' }));
    expect(mockTogglePlay).toHaveBeenCalledTimes(1);
  });

  it('after today’s song vote, Vote becomes a note', async () => {
    signIn();
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    api.votes = [{ voteDate: today, interval: 'Daily', targetType: 'song' }];
    renderHome();
    expect(await within(race()).findByText('You voted today. Next race at midnight')).toBeInTheDocument();
    expect(within(race()).queryByRole('button', { name: /^Vote in/ })).toBeNull();
  });
});

describe('Home: the rest of the page', () => {
  it('the spotlight’s songs show their real lengths (the server sends milliseconds)', async () => {
    api.playlists = [PLAYLIST];
    renderHome();
    const spot = await screen.findByRole('region', { name: 'Stoop Sessions' });
    expect(within(spot).getByText('2:30')).toBeInTheDocument();
    expect(within(spot).getByText('2:47')).toBeInTheDocument();
    expect(within(spot).queryByText(/2500/)).toBeNull();
  });

  it('Top songs this week keeps the board’s order; before the week’s first point it’s last week’s', async () => {
    boards.weekly = board([quiet(4), quiet(5), quiet(6)], 'PREVIOUS_FINAL');
    renderHome();
    const top = await screen.findByRole('region', { name: 'Last week’s top songs' });
    expect(within(top).getAllByRole('listitem')).toHaveLength(3);
    expect(within(top).getByRole('button', { name: 'Song 4' })).toBeInTheDocument();
  });

  it('Jump back in opens your playlists; one without a cover still has a tile', async () => {
    signIn();
    mockPlayer.playlists = [{ id: 'p1', name: 'Lenox nights', coverImageUrl: '/p1.jpg' }, { id: 'p2', name: 'Empty one' }];
    const { user } = renderHome();
    const tile = await screen.findByRole('button', { name: 'Lenox nights' });
    expect(tile.querySelector('img')).toHaveAttribute('src', '/p1.jpg');
    expect(screen.getByRole('button', { name: 'Empty one' }).querySelector('img')).toBeNull();
    await user.click(tile);
    expect(mockNavigate).toHaveBeenCalledWith('/playlist/p1');
  });

  it('every button is type="button"', async () => {
    api.playlists = [PLAYLIST];
    renderHome();
    await screen.findByRole('region', { name: 'Stoop Sessions' });
    screen.getAllByRole('button').forEach((b) => expect(b).toHaveAttribute('type', 'button'));
  });
});

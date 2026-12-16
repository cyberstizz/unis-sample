// src/homePage.test.jsx
//
// Home's race card ("What's Harlem playing"), Dec 2026. It always shows
// three cards: with one or two songs in today's race, the open spots fill
// with the artist behind the #1 song, then (one song only) yesterday's
// winner or the newest song in the area, picked at random per visit, with
// fallbacks down to the "spot is open" card. Also: the Apollo background,
// each card taking its own artwork's colour, no points, and the "Jump back
// in" tiles taking their covers' colour.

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
const mockPlayer = { playlists: [], followedPlaylists: [] };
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
  playEntry: vi.fn(() => Promise.resolve(true)),
}));

const mockApiCall = vi.fn();
vi.mock('./components/axiosInstance', () => ({ apiCall: (...a) => mockApiCall(...a) }));

vi.mock('./homePage.scss', () => ({}));
vi.mock('./releaseAlerts.scss', () => ({}));

import HomePage from './homePage';

// ── Data ──────────────────────────────────────────────────────────────────
const song = (n, extra = {}) => ({
  id: `s${n}`, name: `Song ${n}`, artistName: `Artist ${n}`, artistId: `a${n}`,
  artwork: `/art${n}.jpg`, points: 40 - n, ...extra,
});

const estDay = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
};

const WINNER = {
  awardDate: estDay(-1),
  targetId: 'w1',
  totalPoints: 90,
  song: { songId: 'w1', title: 'Winner Song', artworkUrl: '/w1.jpg', fileUrl: '/w1.mp3', artist: { userId: 'aw', username: 'Winner Artist' } },
};
const NEW_SONG = { songId: 'n1', title: 'Fresh Song', artworkUrl: '/n1.jpg', fileUrl: '/n1.mp3', artist: { userId: 'an', username: 'Fresh Artist' } };
const PROFILE = {
  userId: 'a1', username: 'Artist 1', photoUrl: '/a1.jpg',
  bio: 'Harlem born, Lenox Ave raised. Making records since 2014.',
  jurisdiction: { name: 'Uptown Harlem' },
};

let raceEntries = [];
let weeklyArtists = [];
let api = {};

const setup = ({ entries, winners = [WINNER], fresh = [NEW_SONG], profile = PROFILE, followers = 1204, artists = [] } = {}) => {
  raceEntries = entries;
  weeklyArtists = artists;
  api = { winners, fresh, profile, followers };
};

const renderHome = () => ({ user: userEvent.setup(), ...render(<HomePage />) });
const race = () => screen.getByRole('region', { name: "Today's race" });
const raceCards = () => within(race()).getAllByRole('listitem');

describe('HomePage race card', () => {
  let random;

  beforeEach(() => {
    vi.clearAllMocks();
    random = vi.spyOn(Math, 'random').mockReturnValue(0.1);   // winner first
    mockFetchStandings.mockImplementation(({ type }) => Promise.resolve(
      type === 'song'
        ? { state: 'LIVE', closesAt: null, entries: raceEntries }
        : { state: 'LIVE', entries: weeklyArtists },
    ));
    mockApiCall.mockImplementation(({ url }) => {
      if (url.startsWith('/v1/media/new')) return Promise.resolve({ data: api.fresh });
      if (url.startsWith('/v1/awards/past')) return Promise.resolve({ data: api.winners });
      if (url.startsWith('/v1/users/profile/')) {
        return api.profile ? Promise.resolve({ data: api.profile }) : Promise.reject(new Error('404'));
      }
      if (url.endsWith('/followers/count')) return Promise.resolve({ data: { count: api.followers } });
      return Promise.resolve({ data: [] });
    });
  });

  afterEach(() => {
    random.mockRestore();
    mockAuth.user = null;
    mockAuth.isGuest = true;
    mockPlayer.playlists = [];
  });

  it('gives every card its own artwork colour, and shows no points', async () => {
    setup({ entries: [song(1), song(2), song(3)] });
    const { container } = renderHome();
    await within(race()).findByText('Song 3');
    const washes = [...container.querySelectorAll('.hm-race .hm-entry__wash')].map((w) => w.style.backgroundImage);
    expect(washes).toEqual(['url("/art1.jpg")', 'url("/art2.jpg")', 'url("/art3.jpg")']);
    raceCards().forEach((li) => expect(li).toHaveClass('has-wash'));
    expect(within(race()).queryByText(/pts/)).toBeNull();
    expect(within(race()).getByText('Artist 2')).toBeInTheDocument();
  });

  it('colours the artist card with their photo and the extra card with its artwork', async () => {
    setup({ entries: [song(1)] });
    const { container } = renderHome();
    await screen.findByRole('button', { name: /^Yesterday’s winner: Winner Song/ });
    const washes = [...container.querySelectorAll('.hm-race .hm-entry__wash')].map((w) => w.style.backgroundImage);
    expect(washes).toEqual(['url("/art1.jpg")', 'url("/a1.jpg")', 'url("/w1.jpg")']);
  });

  it('leaves a card without artwork uncoloured', async () => {
    setup({ entries: [song(1), song(2, { artwork: null }), song(3)] });
    renderHome();
    await within(race()).findByText('Song 3');
    expect(raceCards()[1]).not.toHaveClass('has-wash');
    expect(raceCards()[1].querySelector('.hm-entry__wash')).toBeNull();
  });

  it('colours each "Jump back in" tile with its cover', async () => {
    mockAuth.user = { userId: 'u1', username: 'charles', jurisdiction: { name: 'Harlem' } };
    mockAuth.isGuest = false;
    mockPlayer.playlists = [
      { id: 'p1', name: 'Lenox nights', coverImageUrl: '/p1.jpg' },
      { id: 'p2', name: 'Empty one' },
    ];
    setup({ entries: [song(1), song(2), song(3)] });
    renderHome();
    const tile = await screen.findByRole('button', { name: 'Lenox nights' });
    expect(tile).toHaveClass('has-wash');
    expect(tile.querySelector('.hm-tile__wash').style.backgroundImage).toBe('url("/p1.jpg")');
    const bare = screen.getByRole('button', { name: 'Empty one' });
    expect(bare).not.toHaveClass('has-wash');
  });

  it("washes the card in the #1 song's artwork, with no photo behind it", async () => {
    setup({ entries: [song(1), song(2), song(3)] });
    const { container } = renderHome();
    await within(race()).findByText('Song 3');
    expect(container.querySelector('.hm-race__photo')).toBeNull();
    expect(container.querySelector('.hm-race__wash').style.backgroundImage).toBe('url("/art1.jpg")');
  });

  it('with three songs, shows them and loads nothing extra', async () => {
    setup({ entries: [song(1), song(2), song(3)] });
    renderHome();
    await within(race()).findByText('Song 3');
    expect(raceCards()).toHaveLength(3);
    expect(screen.queryByText('Behind the #1')).toBeNull();
    const urls = mockApiCall.mock.calls.map(([c]) => c.url);
    expect(urls.some((u) => u.startsWith('/v1/users/profile/'))).toBe(false);
    expect(urls.some((u) => u.startsWith('/v1/awards/past'))).toBe(false);
  });

  it('with two songs, the third card is the artist behind the #1', async () => {
    setup({ entries: [song(1), song(2)] });
    const { user } = renderHome();
    const card = await screen.findByRole('button', { name: 'Behind the #1: Artist 1. Open their page' });
    expect(raceCards()).toHaveLength(3);
    expect(within(race()).getByText('Harlem born, Lenox Ave raised.')).toBeInTheDocument();
    expect(within(race()).getByText(/Uptown Harlem · 1,204 followers/)).toBeInTheDocument();
    expect(screen.queryByText('This spot is open')).toBeNull();
    await user.click(card);
    expect(mockNavigate).toHaveBeenCalledWith('/artist/a1');
  });

  it('with one song, shows the artist and yesterday’s winner (when the coin says winner)', async () => {
    setup({ entries: [song(1)] });
    const { user } = renderHome();
    await screen.findByRole('button', { name: /^Behind the #1: Artist 1/ });
    const winner = await screen.findByRole('button', { name: 'Yesterday’s winner: Winner Song by Winner Artist. Open the song' });
    expect(raceCards()).toHaveLength(3);
    expect(screen.queryByText(/Just dropped/)).toBeNull();
    await user.click(winner);
    expect(mockNavigate).toHaveBeenCalledWith('/song/w1');
    await user.click(screen.getByRole('button', { name: 'Play Winner Song by Winner Artist' }));
    expect(mockRequestPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 'w1', url: '/w1.mp3' }));
  });

  it('with one song, shows the newest song in the area when the coin says new', async () => {
    random.mockReturnValue(0.9);
    setup({ entries: [song(1)] });
    renderHome();
    expect(await screen.findByRole('button', { name: 'Just dropped in Harlem: Fresh Song by Fresh Artist. Open the song' })).toBeInTheDocument();
    expect(screen.queryByText('Yesterday’s winner')).toBeNull();
    expect(raceCards()).toHaveLength(3);
  });

  it('dates an older Song of the Day instead of calling it yesterday’s', async () => {
    const older = { ...WINNER, awardDate: estDay(-3) };
    setup({ entries: [song(1)], winners: [older] });
    renderHome();
    expect(await screen.findByRole('button', { name: /^Song of the Day · \w{3} \d{1,2}: Winner Song/ })).toBeInTheDocument();
  });

  it('skips yesterday’s winner when it is already in the race', async () => {
    const dup = { ...WINNER, targetId: 's1', song: { ...WINNER.song, songId: 's1' } };
    setup({ entries: [song(1)], winners: [dup] });
    renderHome();
    expect(await screen.findByRole('button', { name: /^Just dropped in Harlem: Fresh Song/ })).toBeInTheDocument();
    expect(screen.queryByText('Yesterday’s winner')).toBeNull();
  });

  it('falls back to this week’s top artist, then the open spot', async () => {
    setup({
      entries: [song(1)],
      profile: null,
      winners: [],
      fresh: [],
      artists: [{ id: 'a1', name: 'Artist 1', artwork: '/a1.jpg', points: 9 }, { id: 'a7', name: 'Artist 7', artwork: '/a7.jpg', homeJurisdictionName: 'Downtown Harlem', points: 8 }],
    });
    renderHome();
    expect(await screen.findByRole('button', { name: 'Top artist this week: Artist 7. Open their page' })).toBeInTheDocument();
    expect(screen.getByText('This spot is open')).toBeInTheDocument();
    expect(raceCards()).toHaveLength(3);
  });

  it('with nothing to fill the spots, keeps the open card and the note', async () => {
    setup({ entries: [song(1)], profile: null, winners: [], fresh: [], artists: [] });
    renderHome();
    expect(await screen.findByText('These spots are open')).toBeInTheDocument();
    expect(screen.getByText(/Only one song has points so far today\. Your vote could put a new song on this list\./)).toBeInTheDocument();
  });

  it('with no songs yet, keeps the note', async () => {
    setup({ entries: [] });
    renderHome();
    expect(await screen.findByText('No votes yet today. Your vote could put the first song on this list.')).toBeInTheDocument();
    expect(screen.queryByText('Behind the #1')).toBeNull();
  });
});

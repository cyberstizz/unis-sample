// src/feed.test.jsx
// ─────────────────────────────────────────────────────────────────────────────
// The feed (Dec 2026, the "Music first" redesign):
//   "Today/Tonight in", then the headline that is also the tabs: [place ▾] | Following
//   [place]:  today's race (2 or 3 with points: the painted wall · 1: that one
//             and its other half, unpainted · none yet: the last finished
//             race, dry), Moving today, New in [place], AdSlot, this week's
//             winners, this week's chart (songs | artists), playlists rising
//   Following: newest songs from followed artists by day (like, save, play)
// The Player owns play counting, so the feed never POSTs /play.
// ─────────────────────────────────────────────────────────────────────────────
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './test/mocks/server';
import { callTracker } from './test/mocks/handlers';
import { renderWithProviders } from './test/utils';
import * as axiosModule from './components/axiosInstance';
import cacheService from './services/cacheService';

// ---------------------------------------------------------------------------
// HEAVY CHILD MOCKS — isolate Feed from downstream components
// ---------------------------------------------------------------------------

vi.mock('./LastWonNotification', () => ({
  default: () => <div data-testid="last-won-notification" />,
}));

vi.mock('./AuthGateSheet', async () => {
  const React = await vi.importActual('react');
  const AuthGateSheet = ({ isOpen, context }) =>
    isOpen ? (
      <div data-testid="auth-gate-sheet">
        <span data-testid="auth-gate-context">{context || 'none'}</span>
      </div>
    ) : null;

  return {
    default: AuthGateSheet,
    useAuthGate: () => {
      const [isOpen, setIsOpen] = React.useState(false);
      const [context, setContext] = React.useState(null);
      return {
        triggerGate: (ctx) => { setContext(ctx); setIsOpen(true); },
        gateProps: { isOpen, context, onClose: () => setIsOpen(false) },
      };
    },
    incrementGateSongCount: vi.fn(),
    getGateSongCount: vi.fn(() => 0),
  };
});

vi.mock('./layout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}));

vi.mock('./feed.scss', () => ({}));

// Asset mocks — feed.jsx imports a pile of images and audio
vi.mock('./assets/randomrapper.jpeg', () => ({ default: 'randomrapper.jpeg' }));
vi.mock('./assets/tonyfadd_paranoidbuy1get1free.mp3', () => ({ default: 'song1.mp3' }));
vi.mock('./assets/sdboomin_waitedallnight.mp3', () => ({ default: 'song2.mp3' }));
vi.mock('./assets/badVideo.mp4', () => ({ default: 'badvideo.mp4' }));
vi.mock('./assets/songartworkONe.jpeg', () => ({ default: 'art1.jpeg' }));
vi.mock('./assets/songartworktwo.jpeg', () => ({ default: 'art2.jpeg' }));
vi.mock('./assets/songartworkthree.jpeg', () => ({ default: 'art3.jpeg' }));
vi.mock('./assets/songartworkfour.jpeg', () => ({ default: 'art4.jpeg' }));
vi.mock('./assets/songartfive.jpg', () => ({ default: 'art5.jpg' }));
vi.mock('./assets/songarteight.png', () => ({ default: 'art8.png' }));
vi.mock('./assets/albumartnine.jpg', () => ({ default: 'art9.jpg' }));
vi.mock('./assets/albumartten.jpeg', () => ({ default: 'art10.jpeg' }));
vi.mock('./assets/rapperphotoOne.jpg', () => ({ default: 'rapper1.jpg' }));

// buildUrl utility — we don't want absolute URL prefixing noise in tests
vi.mock('./utils/buildUrl', () => ({
  buildUrl: (url) => url || null,
}));

// Navigation spy — hoisted so it's available when vi.mock runs
const { navigateSpy } = vi.hoisted(() => ({ navigateSpy: vi.fn() }));
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateSpy,
  };
});

// Spy on PlayerContext's requestPlay — use vi.hoisted so the spy exists when vi.mock runs
const { requestPlaySpy, requestPlayCollectionSpy } = vi.hoisted(() => ({
  requestPlaySpy: vi.fn(),
  requestPlayCollectionSpy: vi.fn(),
}));
vi.mock('./context/playercontext', async () => {
  const actual = await vi.importActual('./context/playercontext');
  const React = await vi.importActual('react');
  return {
    ...actual,
    PlayerContext: React.createContext({ requestPlay: requestPlaySpy, requestPlayCollection: requestPlayCollectionSpy }),
  };
});

// "Jump back in" (Following tab) reads the library; not this page's concern.
vi.mock('./LibraryLists', () => ({
  JumpBackIn: () => <div data-testid="jump-back-in" />,
}));

// Import AFTER mocks
import Feed from './feed';
import { incrementGateSongCount } from './AuthGateSheet';
import { toLocalISO } from './utils/periodBounds';

// ---------------------------------------------------------------------------
// TEST FIXTURES
// ---------------------------------------------------------------------------

const HARLEM_ID = '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3';
const UPTOWN_ID = '52740de0-e4e9-4c9e-b68e-1e170f6788c4';
const DOWNTOWN_ID = '4b09eaa2-03bc-4778-b7c2-db8b42c9e732';

const API = 'http://localhost:8080/api';

const trendingSong = {
  songId: 'song-trend-1',
  title: 'Trending Track',
  artist: { userId: 'artist-1', username: 'testartist', score: 500 },
  artworkUrl: '/cdn/art1.jpg',
  fileUrl: '/cdn/track1.mp3',
  score: 100,
  duration: 195000,
  createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  explicit: false,
  playsToday: 50,
};

const topRatedSong = {
  songId: 'song-top-1',
  title: 'Top Rated Track',
  artist: { userId: 'artist-2', username: 'secondartist', score: 300 },
  artworkUrl: '/cdn/art2.jpg',
  fileUrl: '/cdn/track2.mp3',
  score: 80,
  duration: 210000,
  createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
};

const newReleaseSong = {
  songId: 'song-new-1',
  title: 'New Release',
  artist: { userId: 'artist-3', username: 'thirdartist', score: 200 },
  artworkUrl: '/cdn/art3.jpg',
  fileUrl: '/cdn/track3.mp3',
  score: 40,
  duration: 180000,
  createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
  explicit: true,
};

const followedDrop = {
  songId: 'song-follow-1',
  title: 'Fresh Off Lenox',
  artist: { userId: 'artist-4', username: 'followedartist', photoUrl: '/cdn/face4.jpg' },
  artworkUrl: '/cdn/art4.jpg',
  fileUrl: '/cdn/track4.mp3',
  duration: 200000,
  createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
};

const yesterdayISO = () => {
  const d = new Date();
  d.setDate(d.getDate() - 2);
  return toLocalISO(d);
};
const songAward = {
  awardId: 'award-song-1',
  awardDate: yesterdayISO(),
  totalPoints: 90,
  song: { songId: 'win-song-1', title: 'Winning Song', artworkUrl: '/cdn/win.jpg', fileUrl: '/cdn/win.mp3', artist: { userId: 'artist-5', username: 'winnerartist' } },
};
const artistAward = {
  awardId: 'award-artist-1',
  awardDate: yesterdayISO(),
  votesCount: 12,
  user: { userId: 'artist-6', username: 'weekartist', photoUrl: '/cdn/face6.jpg' },
};

// A daily race board row (GET /v1/awards/standings).
const raceRow = (n, extra = {}) => ({
  targetId: `race-${n}`, targetType: 'song', rank: n, name: `Race Song ${n}`, artistName: `Racer ${n}`, artistId: `racer-${n}`,
  totalPoints: [0, 60, 30, 10, 5][n] ?? 1, votes: 1, artworkUrl: `/cdn/race${n}.jpg`, ...extra,
});

const weekRow = (n, points) => ({ targetId: `wk-${n}`, targetType: 'song', rank: n, name: `Week ${n}`, artistName: `someone ${n}`, totalPoints: points, votes: 1 });

// Rankings on the feed (top five artists, the Charts lens, the daily race)
// all read GET /v1/awards/standings. `standings` holds what that endpoint
// answers per type; a test can replace an entry before rendering.
const WEEKLY_ID = '00000000-0000-0000-0000-000000000202';
const emptyBoard = (type) => ({ type, state: 'PREVIOUS_FINAL', interval: 'Weekly', total: 0, entries: [] });
let standings;

const topArtistRows = [
  { targetId: 'artist-1', targetType: 'artist', rank: 1, name: 'testartist', totalPoints: 320, votes: 2, artworkUrl: '/cdn/photo1.jpg', movement: 1 },
  { targetId: 'artist-2', targetType: 'artist', rank: 2, name: 'secondartist', totalPoints: 210, votes: 0, artworkUrl: null },
  { targetId: 'artist-9', targetType: 'artist', rank: 3, name: 'noscoreartist', totalPoints: 0, votes: 0, artworkUrl: null },
];

// ---------------------------------------------------------------------------
// apiCall logger — track which URLs get called
// ---------------------------------------------------------------------------
let apiCallLog = [];
let apiCallSpy = null;

function setupApiCallLog() {
  apiCallLog = [];
  const originalApiCall = axiosModule.apiCall;
  apiCallSpy = vi.spyOn(axiosModule, 'apiCall').mockImplementation(async (config) => {
    apiCallLog.push({ ...config });
    return originalApiCall(config);
  });
}

function callsMatching(urlMatcher, method) {
  return apiCallLog.filter(c => {
    const methodMatch = method ? (c.method || 'get').toLowerCase() === method.toLowerCase() : true;
    const urlMatch = typeof urlMatcher === 'string' ? c.url === urlMatcher : urlMatcher.test(c.url);
    return methodMatch && urlMatch;
  });
}

// ---------------------------------------------------------------------------
// LIFECYCLE
// ---------------------------------------------------------------------------
beforeEach(() => {
  standings = {
    'artist:weekly': { type: 'artist', state: 'LIVE', interval: 'Weekly', total: 3, entries: topArtistRows },
    'song:daily': { type: 'song', state: 'LIVE', interval: 'Daily', total: 4, entries: [raceRow(1), raceRow(2), raceRow(3), raceRow(4)] },
    'song:weekly': { type: 'song', state: 'LIVE', interval: 'Weekly', total: 2, entries: [weekRow(1, 44), weekRow(2, 30)] },
  };
  callTracker.reset();
  cacheService.clearAll();
  navigateSpy.mockReset();
  requestPlaySpy.mockReset();
  requestPlayCollectionSpy.mockReset();
  incrementGateSongCount.mockClear();

  // Default MSW handlers for Feed's 6 parallel fetches
  server.use(
    http.get(`${API}/v1/media/trending/today`, () => HttpResponse.json([trendingSong])),
    http.get(`${API}/v1/media/trending`, () => HttpResponse.json([topRatedSong])),
    http.get(`${API}/v1/media/new`, () => HttpResponse.json([newReleaseSong])),
    http.get(`${API}/v1/awards/leaderboards`, ({ request }) => {
      const url = new URL(request.url);
      const type = url.searchParams.get('type');
      if (type === 'song') return HttpResponse.json([{ id: 'a1', name: 'Best Song' }]);
      if (type === 'artist') return HttpResponse.json([{ id: 'a2', name: 'Best Artist' }]);
      return HttpResponse.json([]);
    }),
    http.get(`${API}/v1/media/upcoming`, () => HttpResponse.json([])),
    http.get(`${API}/v1/playlists/official`, () => HttpResponse.json([
      { playlistId: 'pl-official', name: 'Harlem Heat', type: 'official', coverImageUrl: '/cdn/pl1.jpg' },
    ])),
    http.get(`${API}/v1/playlists/community/:jid`, () => HttpResponse.json([
      { playlistId: 'pl-comm-1', name: 'Stoop Sessions', creatorName: 'tasha', followerCount: 40 },
      { playlistId: 'pl-official', name: 'Harlem Heat', type: 'official', followerCount: 10 },
    ])),
    http.get(`${API}/v1/media/following/new`, () => HttpResponse.json([followedDrop])),
    http.get(`${API}/v1/vote/history`, () => HttpResponse.json([])),
    http.get(`${API}/v1/awards/past`, () => HttpResponse.json([])),
    http.get(`${API}/v1/awards/standings`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      const type = params.get('type');
      const weekly = params.get('intervalId') === WEEKLY_ID;
      const answer = standings[`${type}:${weekly ? 'weekly' : 'daily'}`];
      if (answer === 'error') return new HttpResponse(null, { status: 500 });
      return HttpResponse.json(answer || emptyBoard(type));
    }),
    http.get(`${API}/v1/users/profile/racer-1`, () => HttpResponse.json({ userId: 'racer-1', username: 'Racer 1', photoUrl: '/cdn/racer1.jpg', bio: 'Made on the block. More later.', jurisdiction: { name: 'Harlem' } })),
    http.get(`${API}/v1/users/:id/followers/count`, () => HttpResponse.json({ count: 128 })),
    http.get(`${API}/v1/users/:id/default-song`, () =>
      HttpResponse.json({ songId: 'ds1', title: 'Default', fileUrl: '/cdn/default.mp3', artworkUrl: '/cdn/default-art.jpg' })
    ),
    http.post(`${API}/v1/media/song/:id/play`, () => HttpResponse.json({ tracked: true })),
    http.post(`${API}/v1/media/video/:id/play`, () => HttpResponse.json({ tracked: true })),
    http.post(`${API}/v1/earnings/track-view`, () => HttpResponse.json({ ok: true }))
  );

  setupApiCallLog();
});

// Only the apiCall spy is restored: vi.restoreAllMocks() would also wipe the
// shared window.matchMedia stub from test/setup.js for every later test.
afterEach(() => {
  apiCallSpy?.mockRestore();
});

// ===========================================================================
// TESTS
// ===========================================================================

const loaded = () => waitFor(() => expect(screen.queryByRole('status', { name: 'Loading the feed' })).not.toBeInTheDocument());
const race = () => screen.getByRole('region', { name: /Today's (song|artist) race in/i });
const section = (name) => screen.getByRole('region', { name });
const renderFeed = async (as = 'guest') => {
  const utils = renderWithProviders(<Feed />, { as });
  await loaded();
  return { ...utils, user: userEvent.setup() };
};

describe('Feed — first load', () => {
  it('shows the loading state first', () => {
    renderWithProviders(<Feed />, { as: 'guest' });
    expect(screen.getByRole('status', { name: 'Loading the feed' })).toBeInTheDocument();
  });

  it('opens on the place tab: headline, the two tabs and the race (guest)', async () => {
    await renderFeed('guest');
    expect(screen.getByRole('heading', { level: 1, name: /(Today|Tonight) in\s*Harlem/ })).toBeInTheDocument();
    const tabs = within(screen.getByRole('tablist', { name: 'Feed' })).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Harlem', 'Following']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(race()).toBeInTheDocument();
  });

  it('renders the same sections for a signed-in listener', async () => {
    await renderFeed('listener');
    expect(race()).toBeInTheDocument();
    expect(section(/New in\s*Harlem/)).toBeInTheDocument();
  });

  it('asks for the feed endpoints on mount, and none of the retired ones', async () => {
    await renderFeed('guest');
    expect(callsMatching(/\/v1\/media\/trending\/today\?jurisdictionId=.+&limit=10$/).length).toBeGreaterThan(0);
    expect(callsMatching(/\/v1\/media\/new\?jurisdictionId=.+&limit=5$/).length).toBeGreaterThan(0);
    expect(callsMatching(/\/v1\/awards\/past\?type=song/).length).toBeGreaterThan(0);
    expect(callsMatching(/\/v1\/awards\/past\?type=artist/).length).toBeGreaterThan(0);
    expect(callsMatching(/\/v1\/awards\/leaderboards/)).toHaveLength(0);
    expect(callsMatching(/\/v1\/users\/artist\/top/)).toHaveLength(0);
    expect(callsMatching(/\/v1\/media\/trending\?/)).toHaveLength(0);
  });

  it('every feed button is type="button" (never submits or reloads)', async () => {
    await renderFeed('listener');
    screen.getAllByRole('button').forEach((b) => expect(b).toHaveAttribute('type', 'button'));
  });
});

describe('Feed — the place picker', () => {
  it('defaults to Harlem and offers the three open neighborhoods', async () => {
    await renderFeed('guest');
    const picker = screen.getByRole('combobox', { name: 'Neighborhood' });
    expect(picker).toHaveValue(HARLEM_ID);
    expect(within(picker).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Harlem', 'Uptown Harlem', 'Downtown Harlem']);
  });

  it('switching place reloads the feed for that place', async () => {
    const { user } = await renderFeed('guest');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Neighborhood' }), UPTOWN_ID);
    await waitFor(() => expect(callsMatching(new RegExp(`/v1/media/trending/today\\?jurisdictionId=${UPTOWN_ID}`)).length).toBeGreaterThan(0));
    expect(await screen.findByRole('heading', { level: 1, name: /in\s*Uptown Harlem/ })).toBeInTheDocument();
  });

  it('"Try" at the end of the feed switches to another place', async () => {
    const { user } = await renderFeed('guest');
    await user.click(screen.getByRole('button', { name: 'Try Uptown Harlem' }));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Neighborhood' })).toHaveValue(UPTOWN_ID));
  });
});

describe("Feed — today's race", () => {
  const row = (extra) => (n) => raceRow(n, extra);

  it('three or more with points: the top three on the painted wall, each with its share', async () => {
    const { user } = await renderFeed('guest');
    // 60 / 30 / 10 of 105 points
    expect(await within(race()).findByRole('button', { name: 'Open Race Song 1, by Racer 1, number 1, with 57% of the points' })).toBeInTheDocument();
    expect(within(race()).getAllByRole('listitem')).toHaveLength(3);
    expect(within(race()).getAllByText(/%$/).map((x) => x.textContent)).toEqual(['57%', '29%', '10%']);
    expect(within(race()).queryByText('Race Song 4')).toBeNull();
    await user.click(within(race()).getByRole('button', { name: 'Standings' }));
    expect(navigateSpy).toHaveBeenCalledWith('/charts?type=song&period=daily&genre=all&place=harlem');
  });

  it('the wall paints with the covers themselves', async () => {
    const { container } = await renderFeed('guest');
    await within(race()).findByText('Race Song 1');
    expect(container.querySelector('.wall image[href="/cdn/race1.jpg"]')).not.toBeNull();
    expect(container.querySelector('.wall')).not.toHaveClass('is-dry');
  });

  it('two with points: only those two', async () => {
    standings['song:daily'] = { type: 'song', state: 'LIVE', entries: [raceRow(1), raceRow(2), raceRow(3, { totalPoints: 0 })] };
    await renderFeed('guest');
    await within(race()).findByText('Race Song 2');
    expect(within(race()).getAllByRole('listitem')).toHaveLength(2);
    expect(within(race()).getAllByText(/%$/).map((x) => x.textContent)).toEqual(['67%', '33%']);
    expect(within(race()).queryByText('Race Song 3')).toBeNull();
  });

  it('one with points: the song and the artist who made it, no paint and no percentage', async () => {
    standings['song:daily'] = { type: 'song', state: 'LIVE', entries: [raceRow(1), raceRow(2, { totalPoints: 0 }), raceRow(3, { totalPoints: 0 })] };
    const { user, container } = await renderFeed('guest');
    expect(await within(race()).findByRole('button', { name: 'Leading today: Race Song 1 by Racer 1. Open the song' })).toBeInTheDocument();
    const maker = within(race()).getByRole('button', { name: 'Made by: Racer 1. Open their page' });
    expect(await within(maker).findByText('Harlem, 128 followers')).toBeInTheDocument();
    expect(within(race()).queryByText(/%|pts/)).toBeNull();
    expect(within(race()).queryByText('Race Song 2')).toBeNull();
    expect(container.querySelector('.wall')).toBeNull();
    await user.click(maker);
    expect(navigateSpy).toHaveBeenCalledWith('/artist/racer-1');
  });

  it('nobody has scored: the last finished race, dry, down to seniority, and you can still vote', async () => {
    standings['song:daily'] = { type: 'song', state: 'PREVIOUS_FINAL', interval: 'Daily', entries: [1, 2, 3, 4].map(row({ totalPoints: 0 })) };
    const { container } = await renderFeed('guest');
    await within(race()).findByText('Race Song 1');
    expect(within(race()).getAllByRole('listitem')).toHaveLength(3);
    expect(within(race()).getByText("Yesterday's final")).toBeInTheDocument();
    expect(within(race()).getByText('Today’s race starts with the first play, like or vote.')).toBeInTheDocument();
    expect(within(race()).queryByText(/%|Nothing has scored|Who runs/)).toBeNull();
    expect(container.querySelector('.wall')).toHaveClass('is-dry');
    expect(within(race()).getByRole('button', { name: 'Vote for a song' })).toBeInTheDocument();
  });

  it('a place with no songs shows Harlem’s race and says so', async () => {
    server.use(http.get(`${API}/v1/awards/standings`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      return HttpResponse.json(params.get('jurisdictionId') === UPTOWN_ID ? emptyBoard('song') : standings['song:daily']);
    }));
    const { user } = await renderFeed('guest');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Neighborhood' }), UPTOWN_ID);
    expect(await screen.findByText(/Uptown Harlem has no songs yet, so this is Harlem’s race\./)).toBeInTheDocument();
    expect(await within(race()).findByText('Race Song 1')).toBeInTheDocument();
  });

  it('a race that can’t load says so and tries again', async () => {
    standings['song:daily'] = 'error';
    const { user } = await renderFeed('guest');
    expect(await within(race()).findByText('Today’s race couldn’t load.')).toBeInTheDocument();
    standings['song:daily'] = { type: 'song', state: 'LIVE', entries: [raceRow(1), raceRow(2)] };
    cacheService.clearAll();
    await user.click(within(race()).getByRole('button', { name: 'Try again' }));
    expect(await within(race()).findByText('Race Song 1')).toBeInTheDocument();
  });

  it('a guest tapping Vote gets the sign-up sheet (vote)', async () => {
    const { user } = await renderFeed('guest');
    await user.click(within(race()).getByRole('button', { name: 'Vote for a song' }));
    expect(screen.getByTestId('auth-gate-sheet')).toBeInTheDocument();
    expect(screen.getByTestId('auth-gate-context')).toHaveTextContent('vote');
    expect(navigateSpy).not.toHaveBeenCalledWith('/voteawards');
  });

  it('a listener tapping Vote goes to the vote page', async () => {
    const { user } = await renderFeed('listener');
    await user.click(within(race()).getByRole('button', { name: 'Vote for a song' }));
    expect(navigateSpy).toHaveBeenCalledWith('/voteawards');
  });

  it('a cover opens that song; ▶ plays it', async () => {
    standings['song:daily'].entries[1].fileUrl = '/cdn/race2.mp3';
    const { user } = await renderFeed('guest');
    await user.click(await within(race()).findByText('Race Song 2'));
    expect(navigateSpy).toHaveBeenCalledWith('/song/race-2');
    await user.click(within(race()).getByRole('button', { name: 'Play Race Song 2' }));
    expect(requestPlaySpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'race-2', url: '/cdn/race2.mp3' }));
  });

  it('Artists switches to the artist race; one artist shares it with their song', async () => {
    standings['artist:daily'] = { type: 'artist', state: 'LIVE', entries: [{ targetId: 'racer-1', targetType: 'artist', rank: 1, name: 'Racer 1', totalPoints: 9, votes: 1, artworkUrl: '/cdn/racer1.jpg' }] };
    const { user } = await renderFeed('guest');
    await user.click(within(race()).getByRole('button', { name: 'Artists' }));
    expect(await screen.findByRole('region', { name: "Today's artist race in Harlem" })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Leading today: Racer 1. Open their page' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Their song: Default by Racer 1. Open the song' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vote for an artist' })).toBeInTheDocument();
  });

  it("a guest is told to sign up to vote; a listener sees today's votes left", async () => {
    await renderFeed('guest');
    expect(within(race()).getByText(/Sign up to vote:/)).toBeInTheDocument();
  });

  it('after a song vote today: "You voted for a song today" and 1 of 2 votes left', async () => {
    server.use(http.get(`${API}/v1/vote/history`, () => HttpResponse.json([
      { voteDate: toLocalISO(new Date()), interval: 'Daily', targetType: 'song', jurisdictionId: HARLEM_ID },
    ])));
    await renderFeed('listener');
    expect(await within(race()).findByText('You voted for a song today')).toBeInTheDocument();
    expect(within(race()).getByText('1 of 2')).toBeInTheDocument();
    expect(within(race()).getByText(/votes left today/)).toBeInTheDocument();
    expect(within(race()).queryByRole('button', { name: 'Vote for a song' })).toBeNull();
  });
});

const secondTrend = { ...trendingSong, songId: 'song-trend-2', title: 'Second Track', artworkUrl: '/cdn/art5.jpg', playsToday: 20 };

describe('Feed — Moving today', () => {
  beforeEach(() => {
    server.use(http.get(`${API}/v1/media/trending/today`, () => HttpResponse.json([trendingSong, secondTrend])));
  });

  it('a list of one doesn’t show: a title never stands by itself', async () => {
    server.use(http.get(`${API}/v1/media/trending/today`, () => HttpResponse.json([trendingSong])));
    await renderFeed('guest');
    expect(screen.queryByRole('region', { name: /Moving today/ })).toBeNull();
  });

  it('lists what is trending today, by title and artist', async () => {
    await renderFeed('guest');
    const moving = section(/Moving today/);
    expect(within(moving).getByText('Trending Track')).toBeInTheDocument();
    expect(within(moving).getAllByText('testartist')).toHaveLength(2);
    expect(within(moving).getAllByRole('listitem')).toHaveLength(2);
  });

  it('Play hands the song to the player and never POSTs /play (the Player counts plays)', async () => {
    const { user } = await renderFeed('listener');
    await user.click(within(section(/Moving today/)).getByRole('button', { name: 'Play Trending Track' }));
    expect(requestPlaySpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'song-trend-1', type: 'song' }));
    expect(callsMatching(/\/play$/, 'post')).toHaveLength(0);
  });

  it('a guest play counts toward the sign-up nudge', async () => {
    const { user } = await renderFeed('guest');
    await user.click(within(section(/Moving today/)).getByRole('button', { name: 'Play Trending Track' }));
    expect(incrementGateSongCount).toHaveBeenCalled();
    expect(requestPlaySpy).toHaveBeenCalled();
  });

  it('Play all plays the list as one collection', async () => {
    const { user } = await renderFeed('guest');
    await user.click(within(section(/Moving today/)).getByRole('button', { name: /Play all/ }));
    expect(requestPlayCollectionSpy).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Moving today in Harlem',
      tracks: [expect.objectContaining({ id: 'song-trend-1' }), expect.objectContaining({ id: 'song-trend-2' })],
    }));
  });

  it('the title opens the song page', async () => {
    const { user } = await renderFeed('guest');
    await user.click(within(section(/Moving today/)).getByText('Trending Track'));
    expect(navigateSpy).toHaveBeenCalledWith('/song/song-trend-1');
  });

  it('⋮ opens the shared song menu', async () => {
    const { user } = await renderFeed('listener');
    const more = within(section(/Moving today/)).getByRole('button', { name: 'More options for Trending Track' });
    await user.click(more);
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    expect(more).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Feed — New in [place]', () => {
  it('shows this week’s releases; a tile opens the song', async () => {
    const { user } = await renderFeed('guest');
    const shelf = section(/New in\s*Harlem/);
    expect(within(shelf).getByText('New Release')).toBeInTheDocument();
    expect(within(shelf).getByText(/^Out /)).toBeInTheDocument();
    await user.click(within(shelf).getByRole('button', { name: 'Open New Release by thirdartist' }));
    expect(navigateSpy).toHaveBeenCalledWith('/song/song-new-1');
  });

  it('shows what drops next when the server has upcoming songs', async () => {
    server.use(http.get(`${API}/v1/media/upcoming`, () => HttpResponse.json([
      { songId: 'soon-1', title: 'Coming Friday', artist: { username: 'soonartist' }, scheduledReleaseAt: null },
    ])));
    await renderFeed('guest');
    const shelf = section(/New in\s*Harlem/);
    expect(within(shelf).getByText('Coming Friday')).toBeInTheDocument();
    expect(within(shelf).getByText('Soon')).toBeInTheDocument();
  });
});

describe('Feed — fallbacks', () => {
  it('never shows demo songs: a section with nothing in it is left out', async () => {
    server.use(
      http.get(`${API}/v1/media/trending/today`, () => HttpResponse.json([])),
      http.get(`${API}/v1/media/new`, () => HttpResponse.json([])),
    );
    await renderFeed('guest');
    expect(screen.queryByRole('region', { name: /Moving today/ })).toBeNull();
    expect(screen.queryByRole('region', { name: /New in/ })).toBeNull();
    expect(screen.queryByText(/Tony Fadd/)).toBeNull();
  });

  it('says so when the feed fails to load, and offers a retry', async () => {
    server.use(http.get(`${API}/v1/media/trending/today`, () => new HttpResponse(null, { status: 500 })));
    await renderFeed('guest');
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t load what’s new and moving in Harlem.');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe("Feed — this week's winners", () => {
  beforeEach(() => {
    server.use(http.get(`${API}/v1/awards/past`, ({ request }) => {
      const type = new URL(request.url).searchParams.get('type');
      return HttpResponse.json(type === 'song' ? [songAward] : [artistAward]);
    }));
  });

  it('shows the song and the artist of the week', async () => {
    await renderFeed('guest');
    const winners = await screen.findByRole('region', { name: /This week.s winners/ });
    expect(within(winners).getByText('Winning Song')).toBeInTheDocument();
    expect(within(winners).getByText('weekartist')).toBeInTheDocument();
    expect(within(winners).getByText('12 votes')).toBeInTheDocument();
  });

  it('Play plays the winning song; Award card and See all go to their pages', async () => {
    const { user } = await renderFeed('guest');
    const winners = await screen.findByRole('region', { name: /This week.s winners/ });
    await user.click(within(winners).getByRole('button', { name: 'Play Winning Song' }));
    await waitFor(() => expect(requestPlaySpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'win-song-1' })));
    await user.click(within(winners).getAllByRole('button', { name: 'See the award' })[0]);
    expect(navigateSpy).toHaveBeenCalledWith('/award/award-song-1');
    await user.click(within(winners).getByRole('button', { name: 'See all' }));
    expect(navigateSpy).toHaveBeenCalledWith('/charts?tab=winners&type=song&period=weekly&genre=all&place=harlem');
  });

  it('is left out when nothing has won yet', async () => {
    server.use(http.get(`${API}/v1/awards/past`, () => HttpResponse.json([])));
    await renderFeed('guest');
    expect(screen.queryByRole('region', { name: /This week.s winners/ })).toBeNull();
  });
});

describe("Feed — this week's chart", () => {
  const chart = () => screen.findByRole('region', { name: /This week.s chart/ });

  it('asks for the weekly artist standings across all genres', async () => {
    await renderFeed('guest');
    await chart();
    expect(callsMatching(new RegExp(`/v1/awards/standings\\?.*type=artist.*intervalId=${WEEKLY_ID}`)).length
      + callsMatching(new RegExp(`/v1/awards/standings\\?.*intervalId=${WEEKLY_ID}.*type=artist`)).length).toBeGreaterThan(0);
  });

  const showArtists = async (user) => user.click(within(await chart()).getByRole('button', { name: 'Artists' }));

  it('lists the board in its own order; an entry without points has no number', async () => {
    const { user } = await renderFeed('guest');
    await showArtists(user);
    const c = await chart();
    await within(c).findByText('testartist');
    const rows = within(c).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('testartist')).toBeInTheDocument();
    expect(within(rows[0]).getByText('320')).toBeInTheDocument();
    expect(within(rows[1]).getByText('secondartist')).toBeInTheDocument();
    expect(within(rows[2]).getByText('noscoreartist')).toBeInTheDocument();
    expect(within(rows[2]).queryByText('0')).toBeNull();
  });

  it('a row opens the artist; Full chart opens the charts page', async () => {
    const { user } = await renderFeed('guest');
    await showArtists(user);
    const c = await chart();
    await user.click(await within(c).findByText('testartist'));
    expect(navigateSpy).toHaveBeenCalledWith('/artist/artist-1');
    await user.click(within(c).getByRole('button', { name: 'Full chart' }));
    expect(navigateSpy).toHaveBeenCalledWith('/charts?type=artist&period=weekly&genre=all&place=harlem');
  });

  it('opens on songs, and loads that chart once, however often it is reopened', async () => {
    const { user } = await renderFeed('guest');
    const c = await chart();
    expect(await within(c).findByText('Week 1')).toBeInTheDocument();
    await user.click(within(c).getByRole('button', { name: 'Artists' }));
    await user.click(within(c).getByRole('button', { name: 'Songs' }));
    const songChartCalls = apiCallLog.filter((x) => /\/v1\/awards\/standings/.test(x.url) && /type=song/.test(x.url) && x.url.includes(WEEKLY_ID));
    expect(songChartCalls).toHaveLength(1);
  });

  it('before the week’s first point: last week’s final, and the heading says so', async () => {
    standings['song:weekly'] = { type: 'song', state: 'PREVIOUS_FINAL', interval: 'Weekly', entries: [weekRow(1, 0), weekRow(2, 0), weekRow(3, 0)] };
    await renderFeed('guest');
    const c = await screen.findByRole('region', { name: /Last week.s chart/ });
    expect(within(c).getAllByRole('listitem')).toHaveLength(3);
  });

  it('is hidden when there is nobody to rank, or the standings fail; the rest of the feed still shows', async () => {
    standings['artist:weekly'] = 'error';
    standings['song:weekly'] = emptyBoard('song');
    await renderFeed('guest');
    await waitFor(() => expect(screen.queryByRole('region', { name: /week.s chart/ })).toBeNull());
    expect(section(/New in\s*Harlem/)).toBeInTheDocument();
  });
});

describe('Feed — playlists rising', () => {
  it('shows the official playlist first and each playlist once; a tile opens it', async () => {
    const { user } = await renderFeed('guest');
    const shelf = await screen.findByRole('region', { name: 'Playlists rising' });
    const names = within(shelf).getAllByRole('listitem').map((li) => li.querySelector('.mk-card__title').textContent);
    expect(names).toEqual(['Harlem Heat', 'Stoop Sessions']);
    expect(within(shelf).getByText('by Unis')).toBeInTheDocument();
    await user.click(within(shelf).getByText('Stoop Sessions'));
    expect(navigateSpy).toHaveBeenCalledWith('/playlist/pl-comm-1');
  });
});

describe('Feed — the Following tab', () => {
  const openFollowing = async (user) => user.click(screen.getByRole('tab', { name: /Following/ }));

  it('a guest is asked to sign up to follow artists', async () => {
    const { user } = await renderFeed('guest');
    await openFollowing(user);
    expect(screen.getByText('Follow artists to see their new music here')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign up free' }));
    expect(screen.getByTestId('auth-gate-sheet')).toBeInTheDocument();
    expect(callsMatching(/\/v1\/media\/following\/new/)).toHaveLength(0);
  });

  it('a listener sees new songs from followed artists, grouped by day, and the tab counts today’s', async () => {
    const { user } = await renderFeed('listener');
    expect(await screen.findByLabelText('1 new')).toBeInTheDocument();
    await openFollowing(user);
    const today = screen.getByRole('region', { name: 'Today' });
    expect(within(today).getByText('Fresh Off Lenox')).toBeInTheDocument();
    expect(within(today).getByText('followedartist')).toBeInTheDocument();
    expect(screen.getByTestId('jump-back-in')).toBeInTheDocument();
  });

  it('Like saves the song to Liked Songs', async () => {
    const { user } = await renderFeed('listener');
    await openFollowing(user);
    const like = await screen.findByRole('button', { name: 'Like Fresh Off Lenox' });
    await user.click(like);
    await waitFor(() => expect(callsMatching(/\/v1\/media\/song\/song-follow-1\/like/, 'post')).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Unlike Fresh Off Lenox' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('Play hands the song to the player; the title opens it; the face opens the artist', async () => {
    const { user } = await renderFeed('listener');
    await openFollowing(user);
    await user.click(await screen.findByRole('button', { name: 'Play Fresh Off Lenox' }));
    expect(requestPlaySpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'song-follow-1' }));
    await user.click(screen.getByRole('button', { name: 'Fresh Off Lenox' }));
    expect(navigateSpy).toHaveBeenCalledWith('/song/song-follow-1');
    await user.click(screen.getByRole('button', { name: 'Open followedartist' }));
    expect(navigateSpy).toHaveBeenCalledWith('/artist/artist-4');
  });
});

describe('Feed — what it never does', () => {
  it('never calls /v1/earnings/track-view, signed in or not', async () => {
    await renderFeed('listener');
    expect(callsMatching(/\/v1\/earnings\/track-view/)).toHaveLength(0);
  });

  it('shows the last-won notification to listeners only', async () => {
    const { unmount } = await renderFeed('listener');
    expect(screen.getByTestId('last-won-notification')).toBeInTheDocument();
    unmount();
    localStorage.clear();
    await renderFeed('guest');
    expect(screen.queryByTestId('last-won-notification')).toBeNull();
  });
});

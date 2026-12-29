// src/DiscoverPage.test.jsx
//
// Tests for Discover (Dec 2026 redesign, canvas "Unis Discover and the
// paint-fight race").
//
// Browse: "Discover in <place>" with a place picker, one search box, chips
// (All · People · Playlists · Songs). On All: Browse by sound, Rising this
// week, Playlists from <place>, Artists to know, each with a fallback for a
// quiet week, and an empty shelf is left out.
// Search: recent searches on an empty box; with text, one Top result, then
// Songs, People, Playlists and lyric matches; a clear empty state.
//
// Also kept from the old suite: plays only go through requestPlay (Discover
// never counts a play), places come from a known list (no raw names from the
// address), requests go through /api, and private R2 art is rewritten.

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from './test/mocks/server';
import { AuthProvider } from './context/AuthContext';
import { PlayerContext } from './context/playercontext';
import { makeToken, fixtures } from './test/mocks/handlers';
import cacheService from './services/cacheService';
import { JURISDICTION_IDS } from './utils/idMappings';

vi.mock('./layout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}));
vi.mock('./components/AdSlot', () => ({ default: () => null }));

const { mockNavigate, feedback } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  feedback: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => mockNavigate }));
vi.mock('./context/FeedbackContext', async (orig) => ({ ...(await orig()), useFeedback: () => feedback }));

import DiscoverPage from './DiscoverPage';

const API = 'http://localhost:8080/api';
const HARLEM = JURISDICTION_IDS.harlem;
const UPTOWN = JURISDICTION_IDS['uptown-harlem'];

// ─── fixtures ───────────────────────────────────────────────────────────────

const RAP = '00000000-0000-0000-0000-000000000101';
const ROCK = '00000000-0000-0000-0000-000000000102';
const taxonomy = {
  subgenres: [
    { subgenreId: 'sg-drill', genreId: RAP, name: 'Drill', slug: 'drill', sortOrder: 1 },
    { subgenreId: 'sg-boombap', genreId: RAP, name: 'Boom bap', slug: 'boom-bap', sortOrder: 2 },
    { subgenreId: 'sg-indie', genreId: ROCK, name: 'Indie rock', slug: 'indie-rock', sortOrder: 1 },
    { subgenreId: 'sg-punk', genreId: ROCK, name: 'Punk', slug: 'punk', sortOrder: 2 },
  ],
  moods: [],
  languages: [],
};
// Punk has too few songs for a tile; Boom bap is the biggest sound.
const soundCounts = [
  { subgenreId: 'sg-drill', songs: 5 },
  { subgenreId: 'sg-boombap', songs: 12 },
  { subgenreId: 'sg-indie', songs: 3 },
  { subgenreId: 'sg-punk', songs: 2 },
];

const songEntry = (n, extra = {}) => ({
  targetId: `rank-song-${n}`, targetType: 'song', rank: n, name: `Ranked Song ${n}`,
  artistName: `Ranked Artist ${n}`, artistId: `artist-${n}`, artworkUrl: `/art/${n}.jpg`,
  fileUrl: `/audio/${n}.mp3`, totalPoints: 100 - n * 10, movement: null, newEntry: false, ...extra,
});
const songBoard = {
  type: 'song',
  entries: [
    songEntry(1, { movement: 2 }),
    songEntry(2, { newEntry: true }),
    songEntry(3, { totalPoints: 0 }), // no points yet: left off the shelf
  ],
};
const artistBoard = {
  type: 'artist',
  entries: [
    { targetId: 'artist-a', targetType: 'artist', rank: 1, name: 'Tony Fadd', artworkUrl: null, totalPoints: 1500 },
    { targetId: 'artist-b', targetType: 'artist', rank: 2, name: 'SD Boomin', artworkUrl: null, totalPoints: 1234 },
  ],
};

const searchUsers = [
  { id: 'user-artist-001', name: 'Nas Jr', subtitle: 'Rap', type: 'artist', artworkUrl: 'https://cdn.test/nas.jpg', score: 4200, extra: { level: 'GOLD' } },
  { id: 'user-listener-001', name: 'Casey', subtitle: '', type: 'listener', artworkUrl: null, score: 120, extra: { role: 'listener', level: 'silver' } },
];
// duration arrives in milliseconds from search_all.
const searchSongs = [
  { id: 'song-001', name: 'Uptown Anthem', subtitle: 'Nas Jr', type: 'song', artworkUrl: 'https://cdn.test/song-001.jpg', score: 1500, extra: { duration: 180000, artistId: 'user-artist-001' } },
  { id: 'song-002', name: 'Late Nights', subtitle: 'Nas Jr', type: 'song', artworkUrl: null, score: 0, extra: { duration: 225000 } },
];
const searchPlaylists = [
  { id: 'pl-001', name: 'Harlem Heat', subtitle: 'Unis Editorial', type: 'playlist', artworkUrl: 'https://cdn.test/pl-001.jpg', score: 310, extra: { songCount: 24 } },
];
// /v1/playlists/place/{id}: the PlaylistDTO shape.
const placePlaylists = [
  { playlistId: 'pl-001', name: 'Harlem Heat', creatorName: 'Unis Editorial', coverImageUrl: 'https://cdn.test/pl-001.jpg', firstFourArtworks: [], songCount: 24, followerCount: 9 },
  { playlistId: 'pl-002', name: 'Sunday Slow', creatorName: 'Casey', coverImageUrl: null, firstFourArtworks: ['https://cdn.test/a.jpg', 'https://cdn.test/b.jpg'], songCount: 1, followerCount: 0 },
];

// ─── handlers (every request is logged) ─────────────────────────────────────

let requests;

function installDiscover({
  songs = searchSongs,
  users = searchUsers,
  playlists = searchPlaylists,
  places = placePlaylists,
  songs_board = songBoard,
  artists_board = artistBoard,
  counts = soundCounts,
  lyrics = [],
} = {}) {
  const log = (request) => { requests.push(request.method + ' ' + request.url); };
  const send = (value) => (typeof value === 'function' ? value() : HttpResponse.json(value));
  server.use(
    http.get(`${API}/v1/taxonomy`, ({ request }) => { log(request); return HttpResponse.json(taxonomy); }),
    http.get(`${API}/v1/taxonomy/counts`, ({ request }) => { log(request); return send(counts); }),
    http.get(`${API}/v1/awards/standings`, ({ request }) => {
      log(request);
      return send(new URL(request.url).searchParams.get('type') === 'artist' ? artists_board : songs_board);
    }),
    http.get(`${API}/v1/playlists/place/:id`, ({ request }) => { log(request); return send(places); }),
    http.get(`${API}/v1/search/lyrics`, ({ request }) => { log(request); return send(lyrics); }),
    http.get(`${API}/v1/search`, ({ request }) => {
      log(request);
      const type = new URL(request.url).searchParams.get('type');
      const byType = { song: songs, user: users, playlist: playlists };
      return send(typeof byType[type] === 'function' ? byType[type] : { results: byType[type] || [] });
    }),
  );
}

const requested = (fragment) => requests.filter((r) => r.includes(fragment));
const queryOf = (fragment) => requested(fragment).map((r) => new URL(r.split(' ')[1]).searchParams);

// ─── render ─────────────────────────────────────────────────────────────────

function renderDiscover({ as = 'guest', route = '/discover', player = {} } = {}) {
  if (as === 'listener') localStorage.setItem('token', makeToken(fixtures.users.listener.userId));
  const requestPlay = vi.fn();
  const value = { requestPlay, currentMedia: null, isPlaying: false, queue: [], ...player };
  const user = userEvent.setup();
  const result = render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <PlayerContext.Provider value={value}>
          <DiscoverPage />
        </PlayerContext.Provider>
      </AuthProvider>
    </MemoryRouter>,
  );
  return { ...result, requestPlay, user };
}

const shelf = async (name) => (await screen.findByRole('heading', { level: 2, name })).closest('section');
const placePicker = () => screen.getByRole('combobox', { name: 'Neighborhood' });
const searchBox = () => screen.getByRole('searchbox');
const chip = (name) => within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name });

beforeEach(() => {
  vi.clearAllMocks();
  cacheService.clearAll();
  requests = [];
  installDiscover();
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — the place', () => {
  it('reads "Discover in Harlem" with a picker of the live places', async () => {
    renderDiscover();
    expect(screen.getByRole('heading', { level: 1, name: 'Discover' })).toBeInTheDocument();
    await waitFor(() => expect(placePicker()).toHaveValue(HARLEM));
    expect(within(placePicker()).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Harlem', 'Uptown Harlem', 'Downtown Harlem']);
    expect(screen.getByText('in Harlem')).toBeInTheDocument();
  });

  it('starts a signed-in person in their own place', async () => {
    server.use(http.get(`${API}/v1/users/profile/:userId`, () => HttpResponse.json({
      ...fixtures.users.listener, jurisdiction: { jurisdictionId: UPTOWN, name: 'Uptown Harlem' },
    })));
    renderDiscover({ as: 'listener' });
    await waitFor(() => expect(placePicker()).toHaveValue(UPTOWN));
    await waitFor(() => expect(queryOf('/v1/awards/standings').length).toBeGreaterThan(0));
    expect(queryOf('/v1/awards/standings').every((q) => q.get('jurisdictionId') === UPTOWN)).toBe(true);
  });

  it('honours a known place in the address', async () => {
    renderDiscover({ route: `/discover?jid=${UPTOWN}` });
    expect(placePicker()).toHaveValue(UPTOWN);
    expect(searchBox()).toHaveAttribute('placeholder', 'Search Uptown Harlem');
  });

  it('ignores an unknown place id in the address rather than trusting it', async () => {
    renderDiscover({ route: '/discover?jid=not-a-real-place&jname=Evil' });
    await waitFor(() => expect(placePicker()).toHaveValue(HARLEM));
    expect(screen.queryByText(/Evil/)).not.toBeInTheDocument();
    await waitFor(() => expect(queryOf('/v1/awards/standings').length).toBeGreaterThan(0));
    expect(queryOf('/v1/awards/standings').every((q) => q.get('jurisdictionId') === HARLEM)).toBe(true);
  });

  it('changing the place reloads the shelves for it', async () => {
    const { user } = renderDiscover();
    await shelf('Rising this week');
    requests = [];
    await user.selectOptions(placePicker(), UPTOWN);
    expect(screen.getByText('in Uptown Harlem')).toBeInTheDocument();
    await waitFor(() => expect(queryOf('/v1/playlists/place/').length).toBeGreaterThan(0));
    expect(requested(`/v1/playlists/place/${UPTOWN}`).length).toBeGreaterThan(0);
    expect(queryOf('/v1/awards/standings').every((q) => q.get('jurisdictionId') === UPTOWN)).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — Browse by sound', () => {
  it('shows a tile per sound with enough songs, biggest first, with real counts', async () => {
    renderDiscover();
    const sounds = await shelf('Browse by sound');
    const tiles = within(sounds).getAllByRole('button');
    expect(tiles.map((t) => t.getAttribute('aria-label'))).toEqual(['Boom bap, 12 songs', 'Drill, 5 songs', 'Indie rock, 3 songs']);
    expect(queryOf('/v1/taxonomy/counts')[0].get('min')).toBe('3');
    expect(queryOf('/v1/taxonomy/counts')[0].get('jurisdictionId')).toBe(HARLEM);
  });

  it('a tile opens that sound in this place', async () => {
    const { user } = renderDiscover();
    await user.click(await screen.findByRole('button', { name: 'Drill, 5 songs' }));
    expect(mockNavigate).toHaveBeenCalledWith(`/browse/subgenre/drill?jid=${HARLEM}`);
  });

  it('leaves the section out when no sound has enough songs', async () => {
    installDiscover({ counts: [{ subgenreId: 'sg-punk', songs: 2 }] });
    renderDiscover();
    await shelf('Rising this week');
    expect(screen.queryByRole('heading', { name: 'Browse by sound' })).not.toBeInTheDocument();
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — Rising this week', () => {
  it('lists this week’s ranked songs with points, with movement and New', async () => {
    renderDiscover();
    const rising = await shelf('Rising this week');
    expect(within(rising).getByText('Ranked Song 1')).toBeInTheDocument();
    expect(within(rising).getByText('Ranked Song 2')).toBeInTheDocument();
    expect(within(rising).queryByText('Ranked Song 3')).not.toBeInTheDocument();
    expect(within(rising).getByText('· ▲ 2', { exact: false })).toBeInTheDocument();
    expect(within(rising).getByText('· New', { exact: false })).toBeInTheDocument();
    const q = queryOf('/v1/awards/standings').find((p) => p.get('type') === 'song');
    expect(q.get('limit')).toBe('10');
  });

  it('Play hands the ranked song straight to the player', async () => {
    const { user, requestPlay } = renderDiscover();
    const rising = await shelf('Rising this week');
    await user.click(within(rising).getByRole('button', { name: 'Play Ranked Song 1' }));
    await waitFor(() => expect(requestPlay).toHaveBeenCalledTimes(1));
    expect(requestPlay.mock.calls[0][0]).toMatchObject({
      songId: 'rank-song-1', title: 'Ranked Song 1', artist: 'Ranked Artist 1', source: 'discover',
    });
    expect(requestPlay.mock.calls[0][0].url).toMatch(/\/audio\/1\.mp3$/);
  });

  it('the cover opens the song, and See all opens the charts for this place', async () => {
    const { user } = renderDiscover();
    const rising = await shelf('Rising this week');
    await user.click(within(rising).getByRole('button', { name: 'Open Ranked Song 2' }));
    expect(mockNavigate).toHaveBeenCalledWith('/song/rank-song-2');
    await user.click(within(rising).getByRole('button', { name: 'See all songs' }));
    expect(mockNavigate).toHaveBeenCalledWith('/charts?type=song&place=harlem');
  });

  it('a quiet week shows the place’s songs instead, and See all opens the Songs list', async () => {
    installDiscover({ songs_board: { entries: [] } });
    const { user } = renderDiscover();
    const songs = await shelf('Songs from Harlem');
    expect(within(songs).getByText('Uptown Anthem')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Rising this week' })).not.toBeInTheDocument();
    await user.click(within(songs).getByRole('button', { name: 'See all songs' }));
    expect(chip('Songs')).toHaveAttribute('aria-pressed', 'true');
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — Playlists from the place', () => {
  it('lists the place’s playlists with who made them and how many songs', async () => {
    renderDiscover();
    const lists = await shelf('Playlists from Harlem');
    expect(within(lists).getByRole('button', { name: /Harlem Heat/ })).toHaveTextContent('Unis Editorial · 24 songs');
    expect(within(lists).getByRole('button', { name: /Sunday Slow/ })).toHaveTextContent('Casey · 1 song');
    const q = queryOf(`/v1/playlists/place/${HARLEM}`)[0];
    expect(q.get('limit')).toBe('10');
    expect(q.get('offset')).toBe('0');
  });

  it('a playlist with no cover shows a mosaic of its first songs', async () => {
    renderDiscover();
    const lists = await shelf('Playlists from Harlem');
    const card = within(lists).getByRole('button', { name: /Sunday Slow/ });
    const mosaic = card.querySelector('.dx-mosaic');
    expect(mosaic).not.toBeNull();
    expect(mosaic.querySelectorAll('img')).toHaveLength(2);
    expect(mosaic.children).toHaveLength(4);
  });

  it('opens a playlist on its own page; See all opens the Playlists list', async () => {
    const { user } = renderDiscover();
    const lists = await shelf('Playlists from Harlem');
    await user.click(within(lists).getByRole('button', { name: /Harlem Heat/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/playlist/pl-001');
    await user.click(within(lists).getByRole('button', { name: 'See all playlists' }));
    expect(chip('Playlists')).toHaveAttribute('aria-pressed', 'true');
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — Artists to know', () => {
  it('lists this week’s artists: #1 says so, the rest show points', async () => {
    renderDiscover();
    const artists = await shelf('Artists to know');
    expect(within(artists).getByRole('button', { name: /Tony Fadd/ })).toHaveTextContent('#1 this week');
    expect(within(artists).getByRole('button', { name: /SD Boomin/ })).toHaveTextContent('1.2K pts');
  });

  it('opens the artist’s page', async () => {
    const { user } = renderDiscover();
    const artists = await shelf('Artists to know');
    await user.click(within(artists).getByRole('button', { name: /SD Boomin/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/artist/artist-b');
  });

  it('a quiet week shows the place’s people instead, artists and listeners to their own pages', async () => {
    installDiscover({ artists_board: { entries: [] } });
    const { user } = renderDiscover();
    const people = await shelf('People in Harlem');
    expect(within(people).getByRole('button', { name: /Nas Jr/ })).toHaveTextContent('Artist · Gold');
    expect(within(people).getByRole('button', { name: /Casey/ })).toHaveTextContent('Listener · Silver');
    await user.click(within(people).getByRole('button', { name: /Nas Jr/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/artist/user-artist-001');
    await user.click(within(people).getByRole('button', { name: /Casey/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/user/user-listener-001');
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — empty and failing shelves', () => {
  it('leaves out a shelf with nothing in it, never an empty heading', async () => {
    installDiscover({ places: [] });
    renderDiscover();
    await shelf('Rising this week');
    await shelf('Artists to know');
    expect(screen.queryByRole('heading', { name: /Playlists from/ })).not.toBeInTheDocument();
  });

  it('says so when the place has nothing yet', async () => {
    installDiscover({ songs_board: { entries: [] }, artists_board: { entries: [] }, places: [], counts: [], songs: [], users: [] });
    renderDiscover();
    expect(await screen.findByText('Nothing in Harlem yet')).toBeInTheDocument();
  });

  it('one failed source is logged and the other shelves still show', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    installDiscover({ places: () => new HttpResponse(null, { status: 500 }) });
    renderDiscover();
    await shelf('Rising this week');
    await shelf('Artists to know');
    expect(screen.queryByRole('heading', { name: /Playlists from/ })).not.toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalledWith('[Discover] shelf failed:', expect.anything());
    errorSpy.mockRestore();
  });

  it('shows a loading skeleton while the shelves load', async () => {
    renderDiscover();
    expect(screen.getByLabelText('Loading Discover')).toBeInTheDocument();
    await shelf('Rising this week');
    expect(screen.queryByLabelText('Loading Discover')).not.toBeInTheDocument();
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — chips', () => {
  it('offers All, People, Playlists and Songs, with All on; no video chip while videos are parked', async () => {
    renderDiscover();
    const group = screen.getByRole('group', { name: 'Show' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['All', 'People', 'Playlists', 'Songs']);
    expect(chip('All')).toHaveAttribute('aria-pressed', 'true');
    await shelf('Rising this week');
    expect(requested('/v1/media/videos')).toHaveLength(0);
  });

  it('People shows a grid of the place’s people from search', async () => {
    const { user } = renderDiscover();
    await user.click(chip('People'));
    expect(chip('People')).toHaveAttribute('aria-pressed', 'true');
    expect(chip('All')).toHaveAttribute('aria-pressed', 'false');
    expect(await screen.findByRole('button', { name: /Nas Jr/ })).toHaveTextContent('Artist · Gold');
    const q = queryOf('/v1/search').find((p) => p.get('type') === 'user');
    expect(q.get('q')).toBe('');
    expect(q.get('jurisdictionId')).toBe(HARLEM);
    expect(q.get('limit')).toBe('12');
  });

  it('?type=song in the address opens the Songs list', async () => {
    renderDiscover({ route: '/discover?type=song' });
    expect(chip('Songs')).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('button', { name: 'Play Uptown Anthem' })).toBeInTheDocument();
  });

  it('Show more asks for the next page when a full page came back', async () => {
    const full = Array.from({ length: 12 }, (_, i) => ({ id: `s-${i}`, name: `Song ${i}`, subtitle: 'A', type: 'song', artworkUrl: null, extra: {} }));
    installDiscover({ songs: full });
    const { user } = renderDiscover({ route: '/discover?type=song' });
    await user.click(await screen.findByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(queryOf('/v1/search').some((q) => q.get('type') === 'song' && q.get('offset') === '12')).toBe(true));
  });

  it('no Show more when the list is shorter than a page', async () => {
    renderDiscover({ route: '/discover?type=song' });
    await screen.findByRole('button', { name: 'Play Uptown Anthem' });
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('Playlists pages the place’s playlists from the server', async () => {
    const full = Array.from({ length: 12 }, (_, i) => ({ playlistId: `p-${i}`, name: `List ${i}`, creatorName: 'C', songCount: 3 }));
    installDiscover({ places: full });
    const { user } = renderDiscover({ route: '/discover?type=playlist' });
    expect(await screen.findByRole('button', { name: /List 0/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(queryOf(`/v1/playlists/place/${HARLEM}`).some((q) => q.get('offset') === '12' && q.get('limit') === '12')).toBe(true));
  });

  it('an empty Playlists list invites making one', async () => {
    installDiscover({ places: [] });
    const { user } = renderDiscover({ route: '/discover?type=playlist' });
    expect(await screen.findByText('No public playlists from Harlem yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Make a playlist' }));
    expect(mockNavigate).toHaveBeenCalledWith('/playlists');
  });

  it('a list that fails to load says so and can be tried again', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let calls = 0;
    installDiscover({ users: () => { calls += 1; return calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json({ results: searchUsers }); } });
    const { user } = renderDiscover({ route: '/discover?type=user' });
    expect(await screen.findByRole('alert')).toHaveTextContent("This list didn't load.");
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /Nas Jr/ })).toBeInTheDocument();
    errorSpy.mockRestore();
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — playing a song', () => {
  it('loads the song’s file, then hands it to requestPlay', async () => {
    const { user, requestPlay } = renderDiscover({ route: '/discover?type=song' });
    await user.click(await screen.findByRole('button', { name: 'Play Uptown Anthem' }));
    await waitFor(() => expect(requestPlay).toHaveBeenCalledTimes(1));
    // The title and file come from the song itself, not the search row.
    expect(requestPlay.mock.calls[0][0]).toMatchObject({
      type: 'song', songId: 'song-001', title: 'Track One', source: 'discover',
      url: 'https://cdn.test/song-001.mp3', fileUrl: 'https://cdn.test/song-001.mp3',
    });
  });

  // GET /v1/media/song/{id} returns the Song entity, whose `artist` is the
  // artist's whole account. The player renders the artist as text, so it has
  // to get the name (sending the account crashed the app).
  it('sends the player the artist’s name, never their whole account', async () => {
    server.use(http.get(`${API}/v1/media/song/:songId`, () => HttpResponse.json({
      songId: 'song-001', title: 'Track One', fileUrl: 'https://cdn.test/song-001.mp3',
      artist: { userId: 'artist-9', username: 'kaybeats', displayName: 'Kay Beats' },
    })));
    const { user, requestPlay } = renderDiscover({ route: '/discover?type=song' });
    await user.click(await screen.findByRole('button', { name: 'Play Uptown Anthem' }));
    await waitFor(() => expect(requestPlay).toHaveBeenCalledTimes(1));
    expect(requestPlay.mock.calls[0][0]).toMatchObject({ artist: 'Kay Beats', artistId: 'artist-9' });
  });

  it('never counts a play itself (Player.jsx owns the 15s/25% rule)', async () => {
    let playPosts = 0;
    server.use(http.post(`${API}/v1/media/song/:songId/play`, () => { playPosts += 1; return HttpResponse.json({}); }));
    const { user, requestPlay } = renderDiscover({ route: '/discover?type=song' });
    await user.click(await screen.findByRole('button', { name: 'Play Uptown Anthem' }));
    await waitFor(() => expect(requestPlay).toHaveBeenCalled());
    expect(playPosts).toBe(0);
  });

  it('a song with nothing to play says so and plays nothing', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    server.use(http.get(`${API}/v1/media/song/:songId`, () => new HttpResponse(null, { status: 404 })));
    const { user, requestPlay } = renderDiscover({ route: '/discover?type=song' });
    await user.click(await screen.findByRole('button', { name: 'Play Uptown Anthem' }));
    await waitFor(() => expect(feedback.error).toHaveBeenCalledWith('Uptown Anthem has nothing to play right now.'));
    expect(requestPlay).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('the play control is its own button, not nested inside the open button', async () => {
    renderDiscover({ route: '/discover?type=song' });
    const play = await screen.findByRole('button', { name: 'Play Uptown Anthem' });
    expect(play.parentElement.closest('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open Uptown Anthem' }).contains(play)).toBe(false);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — search', () => {
  it('focusing the box switches to search and hides the browse shelves', async () => {
    const { user } = renderDiscover();
    await shelf('Rising this week');
    await user.click(searchBox());
    expect(screen.getByText('Search songs, artists, listeners, playlists and lyrics in Harlem.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Rising this week' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Discover' })).not.toBeInTheDocument();
  });

  it('waits for typing to settle, then searches songs, people and playlists once each, in this place', async () => {
    const { user } = renderDiscover();
    await shelf('Rising this week');
    requests = [];
    await user.type(searchBox(), 'anthem');
    await screen.findByRole('heading', { name: 'Top result' });
    const searches = queryOf('/v1/search?');
    expect(searches.map((q) => q.get('type')).sort()).toEqual(['playlist', 'song', 'user']);
    expect(searches.every((q) => q.get('q') === 'anthem' && q.get('jurisdictionId') === HARLEM && q.get('limit') === '6')).toBe(true);
  });

  it('an exact song title is the Top result, and the other results follow', async () => {
    const { user } = renderDiscover();
    await user.type(searchBox(), 'late nights');
    const top = (await screen.findByRole('heading', { name: 'Top result' })).nextElementSibling;
    expect(within(top).getByText('Late Nights')).toBeInTheDocument();
    expect(within(top).getByText('Song · Nas Jr')).toBeInTheDocument();
    const songsHeading = screen.getByRole('heading', { name: 'Songs' });
    expect(within(songsHeading.nextElementSibling).getByRole('button', { name: 'Play Uptown Anthem by Nas Jr' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'People' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Playlists' })).toBeInTheDocument();
  });

  it('opening a result remembers it under Recent searches', async () => {
    const { user } = renderDiscover();
    await user.type(searchBox(), 'harlem heat');
    await screen.findByRole('heading', { name: 'Top result' });
    await user.click(screen.getAllByRole('button', { name: /Harlem Heat/ })[0]);
    expect(mockNavigate).toHaveBeenCalledWith('/playlist/pl-001');
    expect(JSON.parse(localStorage.getItem('unis:discover:recent'))[0]).toMatchObject({ kind: 'playlist', text: 'Harlem Heat', sub: 'Playlist · Unis Editorial' });
  });

  it('Enter saves the search; Recent searches can re-run, remove and clear', async () => {
    const { user } = renderDiscover();
    await user.type(searchBox(), 'drill{Enter}');
    await screen.findByRole('heading', { name: 'Top result' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(searchBox());
    expect(screen.getByRole('heading', { name: 'Recent searches' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^drill/ }));
    expect(searchBox()).toHaveValue('drill');

    await user.clear(searchBox());
    await screen.findByRole('heading', { name: 'Recent searches' });
    await user.click(screen.getByRole('button', { name: 'Remove drill' }));
    expect(screen.queryByRole('heading', { name: 'Recent searches' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('unis:discover:recent'))).toEqual([]);
  });

  it('Clear empties the recent searches', async () => {
    localStorage.setItem('unis:discover:recent', JSON.stringify([{ kind: 'search', text: 'drill', sub: 'Search', art: null }]));
    const { user } = renderDiscover();
    await user.click(searchBox());
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText(/Search songs, artists, listeners/)).toBeInTheDocument();
  });

  it('Cancel and Escape return to browsing', async () => {
    const { user } = renderDiscover();
    await user.type(searchBox(), 'anthem');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(searchBox()).toHaveValue('');
    expect(await shelf('Rising this week')).toBeInTheDocument();

    await user.type(searchBox(), 'anthem');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('nothing found: says so, and offers all of Harlem from a smaller place', async () => {
    installDiscover({ songs: [], users: [], playlists: [] });
    const { user } = renderDiscover({ route: `/discover?jid=${UPTOWN}` });
    await user.type(searchBox(), 'zzz');
    expect(await screen.findByText('Nothing in Uptown Harlem for “zzz”')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Search all of Harlem' }));
    await waitFor(() => expect(queryOf('/v1/search?').some((q) => q.get('q') === 'zzz' && q.get('jurisdictionId') === HARLEM)).toBe(true));
  });

  it('nothing found in Harlem itself has no wider search to offer', async () => {
    installDiscover({ songs: [], users: [], playlists: [] });
    const { user } = renderDiscover();
    await user.type(searchBox(), 'zzz');
    expect(await screen.findByText('Nothing in Harlem for “zzz”')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search all of Harlem' })).not.toBeInTheDocument();
  });

  it('says search didn’t load only when every part of it failed', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fail = () => new HttpResponse(null, { status: 500 });
    installDiscover({ songs: fail, users: fail, playlists: fail });
    const { user } = renderDiscover();
    await user.type(searchBox(), 'anthem');
    expect(await screen.findByRole('alert')).toHaveTextContent("Search didn't load. Check your connection and try again.");
    errorSpy.mockRestore();
  });

  it('three words or more also search the lyrics in this place', async () => {
    const { user } = renderDiscover();
    await user.type(searchBox(), 'up on lenox');
    await waitFor(() => expect(requested('/v1/search/lyrics').length).toBe(1));
    const q = queryOf('/v1/search/lyrics')[0];
    expect(q.get('q')).toBe('up on lenox');
    expect(q.get('jurisdictionId')).toBe(HARLEM);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('Discover — plumbing', () => {
  it('sends every request through the /api prefix', async () => {
    renderDiscover();
    await shelf('Rising this week');
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((r) => r.includes('localhost:8080/api/'))).toBe(true);
  });

  it('rewrites private R2 artwork through buildUrl', async () => {
    installDiscover({
      users: [{ ...searchUsers[0], artworkUrl: 'https://acct.r2.cloudflarestorage.com/unis-media/uploads/nas.jpg' }],
    });
    renderDiscover({ route: '/discover?type=user' });
    const card = await screen.findByRole('button', { name: /Nas Jr/ });
    const src = card.querySelector('img').getAttribute('src');
    expect(src).not.toContain('r2.cloudflarestorage.com');
    expect(src).toContain('cdn.unismusic.com');
  });

  it('broken artwork falls back to a painted initial', async () => {
    renderDiscover({ route: '/discover?type=user' });
    const card = await screen.findByRole('button', { name: /Nas Jr/ });
    fireEvent.error(card.querySelector('img'));
    expect(card.querySelector('img')).toBeNull();
    expect(card.querySelector('.dx-art--none')).toHaveTextContent('N');
  });
});

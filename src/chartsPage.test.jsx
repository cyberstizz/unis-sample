// src/chartsPage.test.jsx
//
// Charts (/charts): one page for Live standings and past Winners (Dec 2026,
// replaces Charts, Leaderboards, Milestones and the winners archive).
//
// Live reads /v1/awards/standings through utils/standings.js; Winners reads
// /past and /period-leaderboard through utils/winners.js. Both are mocked
// here; their own tests cover the requests. The page never counts a play.
//
// Covers:
//   • which board is asked for: defaults (This week), home area, deep links,
//     bad values; the filters writing the address
//   • the status line and its countdown; the Vote link; away-from-home note
//   • the #1 hero, Play the chart, Share; rows, movement, Won, the divider
//   • playing a row, pausing the current one, nothing to play
//   • loading, error, empty; paging and a period closing between pages
//   • Winners: tab switch, latest card, streaks, quiet periods, opening a row
//     to its final top 5, Go to a date, Show more, empty and error
//   • desktop: the side column of recent winners

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import * as axiosModule from './components/axiosInstance';
import { JURISDICTION_IDS } from './utils/idMappings';

vi.mock('./chartsPage.scss', () => ({}));
vi.mock('./components/RankMove.scss', () => ({}));
vi.mock('./layout', () => ({ default: ({ children }) => <div data-testid="layout">{children}</div> }));
vi.mock('./intervalDatePicker', () => ({
  default: ({ value, onChange, placeholder }) => (
    <button type="button" onClick={() => onChange('2025-11-12')}>{value || placeholder}</button>
  ),
}));

const { authState, navigateSpy, standings, winnersApi, feedback } = vi.hoisted(() => ({
  authState: { user: null },
  navigateSpy: vi.fn(),
  standings: { fetchStandings: vi.fn(), playEntry: vi.fn() },
  winnersApi: { fetchWinners: vi.fn(), fetchFinalTop: vi.fn() },
  feedback: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigateSpy,
}));
vi.mock('./context/AuthContext', () => ({ useAuth: () => authState }));
vi.mock('./context/FeedbackContext', () => ({ useFeedback: () => feedback }));
vi.mock('./context/playercontext', async () => {
  const { createContext } = await import('react');
  return { PlayerContext: createContext(null) };
});
vi.mock('./utils/standings', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchStandings: standings.fetchStandings,
  playEntry: standings.playEntry,
}));
vi.mock('./utils/winners', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchWinners: winnersApi.fetchWinners,
  fetchFinalTop: winnersApi.fetchFinalTop,
}));

import ChartsPage from './chartsPage';
import { PlayerContext } from './context/playercontext';

// ---------------------------------------------------------------------------
const song = (rank, extra = {}) => ({
  id: `s-${rank}`, type: 'song', rank, name: `Song ${rank}`, artistName: `Artist ${rank}`, artistId: `a-${rank}`,
  artwork: null, fileUrl: `https://cdn.test/s${rank}.mp3`, points: 1000 - rank * 10,
  votes: 0, plays: 0, likes: 0, winner: false, movement: null, isNew: false, ...extra,
});
const artist = (rank, extra = {}) => ({
  ...song(rank), id: `a-${rank}`, type: 'artist', name: `Artist ${rank}`, artistName: '', artistId: null, fileUrl: null, ...extra,
});
const board = (entries, extra = {}) => ({
  type: 'song', state: 'LIVE', periodKey: 'weekly', periodStart: '2026-11-16', periodEnd: '2026-11-22',
  closesAt: null, stillOpenIn: [], total: entries.length, offset: 0, entries, ...extra,
});
const range = (from, to, make = song) => Array.from({ length: to - from + 1 }, (_, i) => make(from + i));

const win = (n, extra = {}) => ({
  id: `aw-${n}`, awardDate: `2025-11-${String(30 - n).padStart(2, '0')}`, label: `Week ${n}`, type: 'song',
  votes: 10, points: 100, genreId: 'g-rap', genre: 'Rap', quiet: false,
  targetId: `w-${n}`, name: `Winner ${n}`, artistName: `Maker ${n}`, artistId: `m-${n}`,
  artwork: null, fileUrl: `https://cdn.test/w${n}.mp3`, streak: 0, ...extra,
});

let player;
let observers;
let apiSpy;
let location;

const LocationProbe = () => { location = useLocation(); return null; };

function renderPage(path = '/charts') {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <PlayerContext.Provider value={player}>
        <ChartsPage />
        <LocationProbe />
      </PlayerContext.Provider>
    </MemoryRouter>,
  );
  return { user };
}

async function renderLoaded(path) {
  const utils = renderPage(path);
  await waitFor(() => expect(screen.queryByLabelText('Loading the chart')).not.toBeInTheDocument());
  return utils;
}

async function renderWinners(path = '/charts?tab=winners') {
  const utils = renderPage(path);
  await waitFor(() => expect(screen.queryByLabelText('Loading past winners')).not.toBeInTheDocument());
  return utils;
}

const requests = () => standings.fetchStandings.mock.calls.map(([q]) => q);
const lastRequest = () => requests().at(-1);
const lastWinnersRequest = () => winnersApi.fetchWinners.mock.calls.at(-1)[0];
const group = (label) => screen.getByRole('group', { name: label });
const rowNames = () => Array.from(document.querySelectorAll('.chx-row .chx-name')).map((n) => n.firstChild.textContent);
const hero = () => screen.getByRole('region', { name: /^Number one/ });
const query = () => Object.fromEntries(new URLSearchParams(location.search));
const scrollIntoView = async () => {
  const live = observers.filter((o) => !o.dead).at(-1);
  await act(async () => { live.callback([{ isIntersecting: true }]); });
};

beforeEach(() => {
  vi.clearAllMocks();
  authState.user = null;
  player = {
    requestPlay: vi.fn(), requestPlayCollection: vi.fn(), currentMedia: null, isPlaying: false, togglePlayPause: vi.fn(),
  };
  standings.fetchStandings.mockResolvedValue(board(range(1, 3)));
  standings.playEntry.mockResolvedValue(true);
  winnersApi.fetchWinners.mockResolvedValue([win(1), win(2), win(3)]);
  winnersApi.fetchFinalTop.mockResolvedValue([
    { rank: 1, id: 'w-2', name: 'Winner 2', points: 400 },
    { rank: 2, id: 'x', name: 'Runner', points: 200 },
  ]);
  apiSpy = vi.spyOn(axiosModule, 'apiCall');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  observers = [];
  window.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() {}
    disconnect() { this.dead = true; }
  };
  window.matchMedia = undefined;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// ===========================================================================
describe('Charts — which board is asked for', () => {
  it('opens on Live, songs, This week, all genres, Harlem', async () => {
    await renderLoaded();
    expect(requests()).toEqual([{
      type: 'song', jurisdictionId: JURISDICTION_IDS.harlem, genre: 'all', period: 'weekly', limit: 50, offset: 0,
    }]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Charts');
    expect(screen.getByRole('tab', { name: 'Live' })).toHaveAttribute('aria-selected', 'true');
    expect(within(group('Period')).getByRole('button', { name: 'This week' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Neighborhood')).toHaveValue('harlem');
    expect(winnersApi.fetchWinners).not.toHaveBeenCalled();
  });

  it("starts on the signed-in user's home area", async () => {
    authState.user = { userId: 'u-1', jurisdiction: { jurisdictionId: JURISDICTION_IDS['uptown-harlem'] } };
    await renderLoaded();
    expect(lastRequest().jurisdictionId).toBe(JURISDICTION_IDS['uptown-harlem']);
    expect(screen.getByText('in Uptown Harlem')).toBeInTheDocument();
  });

  it('a deep link picks the board', async () => {
    await renderLoaded('/charts?type=artist&period=daily&genre=rap&place=downtown-harlem');
    expect(lastRequest()).toEqual({
      type: 'artist', jurisdictionId: JURISDICTION_IDS['downtown-harlem'], genre: 'rap', period: 'daily', limit: 50, offset: 0,
    });
    expect(within(group('Songs or artists')).getByRole('button', { name: 'Artists' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(group('Period')).getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(group('Genre')).getByRole('button', { name: 'Rap' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('ignores values it does not recognise', async () => {
    await renderLoaded('/charts?tab=nope&type=album&period=hourly&genre=jazz&place=queens');
    expect(lastRequest()).toEqual({
      type: 'song', jurisdictionId: JURISDICTION_IDS.harlem, genre: 'all', period: 'weekly', limit: 50, offset: 0,
    });
  });

  it('offers the six periods, Songs and Artists, the genres and the open areas', async () => {
    await renderLoaded();
    const labels = (name) => within(group(name)).getAllByRole('button').map((b) => b.textContent);
    expect(labels('Period')).toEqual(['Today', 'This week', 'This month', 'Quarter', 'Half year', 'Year']);
    expect(labels('Songs or artists')).toEqual(['Songs', 'Artists']);
    expect(labels('Genre')).toEqual(['All', 'Rap', 'Rock', 'Pop']);
    expect(within(screen.getByLabelText('Neighborhood')).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Unis', 'Harlem', 'Uptown Harlem', 'Downtown Harlem']);
  });

  it.each([
    ['Songs or artists', 'Artists', 'type', 'artist'],
    ['Period', 'This month', 'period', 'monthly'],
    ['Genre', 'Rock', 'genre', 'rock'],
  ])('%s → %s writes the address and loads that board', async (groupName, button, key, value) => {
    const { user } = await renderLoaded();
    await user.click(within(group(groupName)).getByRole('button', { name: button }));
    expect(query()[key]).toBe(value);
    await waitFor(() => expect(lastRequest()[key === 'type' ? 'type' : key]).toBe(value));
  });

  it('the place picker writes the address and loads that area', async () => {
    const { user } = await renderLoaded();
    await user.selectOptions(screen.getByLabelText('Neighborhood'), 'uptown-harlem');
    expect(query().place).toBe('uptown-harlem');
    await waitFor(() => expect(lastRequest().jurisdictionId).toBe(JURISDICTION_IDS['uptown-harlem']));
  });

  it('never reports a play itself', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Play Song 2' }));
    expect(apiSpy).not.toHaveBeenCalled();
  });
});

// ===========================================================================
describe('Charts — Live status, vote and home area', () => {
  it('a live board names the award and counts down to the close', async () => {
    const closesAt = new Date(Date.now() + (2 * 24 + 4) * 3600000 + 90000).toISOString();
    standings.fetchStandings.mockResolvedValue(board(range(1, 2), { closesAt }));
    await renderLoaded();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Song of the Week · closes in 2d 4h');
  });

  it("a board still showing last period's final says so", async () => {
    standings.fetchStandings.mockResolvedValue(board(range(1, 2), { state: 'PREVIOUS_FINAL' }));
    await renderLoaded();
    expect(screen.getByRole('status')).toHaveTextContent("Last week's final");
    expect(screen.queryByRole('button', { name: 'Vote' })).not.toBeInTheDocument();
    expect(within(hero()).getByText('#1 last week')).toBeInTheDocument();
  });

  it('Vote opens the Vote tab', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Vote' }));
    expect(navigateSpy).toHaveBeenCalledWith('/voteawards');
  });

  it("someone viewing the other half of Harlem is told votes count at home, and can go back", async () => {
    authState.user = { userId: 'u-1', jurisdiction: { jurisdictionId: JURISDICTION_IDS['uptown-harlem'] } };
    const { user } = await renderLoaded('/charts?place=downtown-harlem');
    expect(screen.getByText(/You vote in Uptown Harlem/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vote' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to Uptown Harlem' }));
    expect(query().place).toBe('uptown-harlem');
  });

  it('all of Harlem counts for both halves, so no note there', async () => {
    authState.user = { userId: 'u-1', jurisdiction: { jurisdictionId: JURISDICTION_IDS['uptown-harlem'] } };
    await renderLoaded('/charts?place=harlem');
    expect(screen.queryByText(/You vote in/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vote' })).toBeInTheDocument();
  });
});

// ===========================================================================
describe('Charts — the #1 hero and the list', () => {
  beforeEach(() => {
    standings.fetchStandings.mockResolvedValue(board([
      song(1, { points: 1200, votes: 48, plays: 1200, likes: 210 }),
      song(2, { points: 900, votes: 1, movement: 2 }),
      song(3, { points: 50, isNew: true, winner: true }),
      song(4, { points: 0 }),
    ], { total: 4 }));
  });

  it('the leader gets the hero with its points and lead over #2', async () => {
    await renderLoaded();
    const h = hero();
    expect(h).toHaveAccessibleName('Number one: Song 1');
    expect(within(h).getByText('#1 this week')).toBeInTheDocument();
    expect(within(h).getByText('48 votes · 1,200 plays · 210 likes')).toBeInTheDocument();
    expect(h).toHaveTextContent('1,200 pts · leads by 300');
  });

  it('a tie at the top says it was decided on the tiebreak', async () => {
    standings.fetchStandings.mockResolvedValue(board([song(1, { points: 50 }), song(2, { points: 50 })]));
    await renderLoaded();
    expect(hero()).toHaveTextContent('tied, ahead on the tiebreak');
  });

  it('rows show rank, movement, why, Won, and the unscored ones under a divider', async () => {
    await renderLoaded();
    expect(rowNames()).toEqual(['Song 2', 'Song 3', 'Song 4']);
    const row2 = screen.getByRole('button', { name: 'Song 2' }).closest('.chx-row');
    expect(within(row2).getByLabelText('Up 2 places')).toBeInTheDocument();
    expect(within(row2).getByText('1 vote')).toBeInTheDocument();
    const row3 = screen.getByRole('button', { name: 'Song 3 Won' }).closest('.chx-row');
    expect(within(row3).getByText('New')).toBeInTheDocument();
    expect(screen.getByText('No points this week yet')).toBeInTheDocument();
    const row4 = screen.getByRole('button', { name: 'Song 4' }).closest('.chx-row');
    expect(row4).toHaveClass('is-unscored');
    expect(within(row4).getByText('–')).toBeInTheDocument();
  });

  it('Play the chart queues every scored song in chart order', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: /Play the chart/ }));
    const [{ tracks, title }] = player.requestPlayCollection.mock.calls[0];
    expect(title).toBe('Harlem chart');
    expect(tracks.map((t) => t.songId)).toEqual(['s-1', 's-2', 's-3']);
    expect(tracks[0]).toMatchObject({ url: 'https://cdn.test/s1.mp3', title: 'Song 1', artist: 'Artist 1' });
  });

  it('artists have no Play the chart, but can still be shared', async () => {
    standings.fetchStandings.mockResolvedValue(board(range(1, 3, artist), { type: 'artist' }));
    await renderLoaded('/charts?type=artist');
    expect(screen.queryByRole('button', { name: /Play the chart/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share this chart' })).toBeInTheDocument();
  });

  it('Share copies the link and says so', async () => {
    const { user } = await renderLoaded('/charts?genre=rap');
    // user-event installs its own clipboard; swap ours in after it.
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Share this chart' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/charts?genre=rap`);
    expect(feedback.success).toHaveBeenCalledWith('Link to this chart copied');
  });

  it('names open the song and the artist', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Song 2' }));
    expect(navigateSpy).toHaveBeenCalledWith('/song/s-2');
    await user.click(screen.getByRole('button', { name: 'Artist 2' }));
    expect(navigateSpy).toHaveBeenCalledWith('/artist/a-2');
  });
});

// ===========================================================================
describe('Charts — playing', () => {
  it('the cover plays the row through the player', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Play Song 3' }));
    expect(standings.playEntry).toHaveBeenCalledWith(expect.objectContaining({ id: 's-3' }), player.requestPlay, 'charts');
  });

  it('the song that is playing pauses instead, and shows the equalizer', async () => {
    player.currentMedia = { songId: 's-2' };
    player.isPlaying = true;
    const { user } = await renderLoaded();
    const row = screen.getByRole('button', { name: 'Song 2' }).closest('.chx-row');
    expect(row).toHaveClass('is-current');
    expect(row.querySelector('.chx-eq')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Pause Song 2' }));
    expect(player.togglePlayPause).toHaveBeenCalled();
    expect(standings.playEntry).not.toHaveBeenCalled();
  });

  it('says so when there is nothing to play', async () => {
    standings.playEntry.mockResolvedValue(false);
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Play Song 2' }));
    await waitFor(() => expect(feedback.error).toHaveBeenCalledWith('Song 2 has nothing to play right now.'));
  });
});

// ===========================================================================
describe('Charts — loading, errors, empty', () => {
  it('shows a failed load and tries again', async () => {
    standings.fetchStandings.mockRejectedValueOnce(new Error('offline'));
    const { user } = await renderLoaded();
    expect(screen.getByRole('alert')).toHaveTextContent("The chart didn't load");
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(rowNames()).toEqual(['Song 2', 'Song 3']));
  });

  it('an empty board invites the first vote or a look at past winners', async () => {
    standings.fetchStandings.mockResolvedValue(board([]));
    const { user } = await renderLoaded();
    expect(screen.getByText('Nothing ranked yet this week')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cast the first vote' }));
    expect(navigateSpy).toHaveBeenCalledWith('/voteawards');
    await user.click(screen.getByRole('button', { name: 'See past winners' }));
    expect(query().tab).toBe('winners');
  });

  it('with nothing scored yet, there is no hero and a note explains the order', async () => {
    standings.fetchStandings.mockResolvedValue(board([song(1, { points: 0 }), song(2, { points: 0 })]));
    await renderLoaded();
    expect(screen.queryByRole('region', { name: /^Number one/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Nothing has scored this week yet/)).toBeInTheDocument();
  });
});

// ===========================================================================
describe('Charts — paging', () => {
  beforeEach(() => {
    standings.fetchStandings.mockImplementation(async ({ offset }) => (offset === 0
      ? board(range(1, 50), { total: 60 })
      : board(range(51, 60), { total: 60, offset: 50 })));
  });

  it('Load more asks for the next 50', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(rowNames()).toHaveLength(59));
    expect(lastRequest().offset).toBe(50);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('loads as the end of the list comes into view', async () => {
    await renderLoaded();
    await scrollIntoView();
    await waitFor(() => expect(rowNames()).toHaveLength(59));
  });

  it('starts again from the top when the period closed between pages', async () => {
    let call = 0;
    standings.fetchStandings.mockImplementation(async ({ offset }) => {
      call += 1;
      if (offset === 0) return board(range(1, 50), { total: 60, periodStart: call > 2 ? '2026-11-23' : '2026-11-16' });
      return board(range(51, 60), { total: 60, periodStart: '2026-11-23' });
    });
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(requests().map((r) => r.offset)).toEqual([0, 50, 0]));
  });
});

// ===========================================================================
describe('Charts — Winners', () => {
  it('the Winners tab asks for past winners with the same filters, and words the periods as awards', async () => {
    const { user } = await renderLoaded('/charts?type=artist&genre=rap&place=uptown-harlem');
    await user.click(screen.getByRole('tab', { name: 'Winners' }));
    expect(query().tab).toBe('winners');
    await waitFor(() => expect(winnersApi.fetchWinners).toHaveBeenCalled());
    expect(lastWinnersRequest()).toEqual({
      type: 'artist', period: 'weekly', genre: 'rap', jurisdictionId: JURISDICTION_IDS['uptown-harlem'], before: null,
    });
    expect(within(group('Period')).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Half-year', 'Yearly']);
  });

  it('Live goes back to the live board', async () => {
    const { user } = await renderWinners();
    await user.click(screen.getByRole('tab', { name: 'Live' }));
    expect(query().tab).toBeUndefined();
    await waitFor(() => expect(standings.fetchStandings).toHaveBeenCalled());
  });

  it('the latest winner gets the feature card with its award card, play and streak', async () => {
    winnersApi.fetchWinners.mockResolvedValue([win(1, { streak: 2 }), win(2)]);
    const { user } = await renderWinners();
    const card = screen.getByRole('heading', { level: 2, name: 'Winner 1' }).closest('article');
    expect(card).toHaveTextContent('Song of the Week');
    expect(card).toHaveTextContent('Week 1');
    expect(card).toHaveTextContent('2 weeks running');
    await user.click(within(card).getByRole('button', { name: 'See the award card' }));
    expect(navigateSpy).toHaveBeenCalledWith('/award/aw-1');
    await user.click(within(card).getByRole('button', { name: 'Play Winner 1' }));
    expect(standings.playEntry).toHaveBeenCalledWith(expect.objectContaining({ id: 'w-1', type: 'song' }), player.requestPlay, 'charts-winners');
  });

  it('a quiet period says it was decided on score', async () => {
    winnersApi.fetchWinners.mockResolvedValue([win(1, { quiet: true }), win(2, { quiet: true })]);
    await renderWinners();
    expect(screen.getByText('Quiet week · decided on score')).toBeInTheDocument();
    expect(screen.getByText(/Maker 2 · Quiet week/)).toBeInTheDocument();
  });

  it('an earlier row opens to its final top 5, one at a time', async () => {
    const { user } = await renderWinners();
    expect(screen.getByRole('heading', { name: 'Earlier weeks' })).toBeInTheDocument();
    const row2 = screen.getByRole('button', { name: /Week 2.*Winner 2/ });
    await user.click(row2);
    expect(row2).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText('Final top 5')).toBeInTheDocument();
    expect(screen.getByText('400 pts')).toBeInTheDocument();
    expect(winnersApi.fetchFinalTop).toHaveBeenCalledWith({
      winner: expect.objectContaining({ id: 'aw-2' }), period: 'weekly', genre: 'all', jurisdictionId: JURISDICTION_IDS.harlem,
    });

    await user.click(screen.getByRole('button', { name: /Week 3.*Winner 3/ }));
    expect(row2).toHaveAttribute('aria-expanded', 'false');

    await user.click(await screen.findByRole('button', { name: 'See the award card →' }));
    expect(navigateSpy).toHaveBeenCalledWith('/award/aw-3');
  });

  it('a final top 5 that fails can be tried again', async () => {
    winnersApi.fetchFinalTop.mockRejectedValueOnce(new Error('offline'));
    const { user } = await renderWinners();
    await user.click(screen.getByRole('button', { name: /Week 2.*Winner 2/ }));
    expect(await screen.findByText(/didn't load/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Final top 5')).toBeInTheDocument();
  });

  it('Go to a date starts the list there, and Back to the latest clears it', async () => {
    const { user } = await renderWinners();
    await user.click(screen.getByRole('button', { name: 'Go to a date' }));
    expect(query().date).toBe('2025-11-12');
    await waitFor(() => expect(lastWinnersRequest().before).toBe('2025-11-12'));
    await user.click(await screen.findByRole('button', { name: 'Back to the latest' }));
    expect(query().date).toBeUndefined();
  });

  it('changing the period drops the date', async () => {
    const { user } = await renderWinners('/charts?tab=winners&date=2025-11-12');
    await user.click(within(group('Period')).getByRole('button', { name: 'Monthly' }));
    expect(query()).toEqual({ tab: 'winners', period: 'monthly' });
  });

  it('a date in a period that has not closed is pulled back to the last closed one', async () => {
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await renderWinners(`/charts?tab=winners&date=${iso}`);
    expect(lastWinnersRequest().before).not.toBe(iso);
  });

  it('shows ten earlier periods, then more on request', async () => {
    winnersApi.fetchWinners.mockResolvedValue(Array.from({ length: 15 }, (_, i) => win(i + 1, { id: `aw-${i + 1}`, awardDate: `2025-10-${String(i + 1).padStart(2, '0')}` })));
    const { user } = await renderWinners();
    expect(document.querySelectorAll('.chw-row')).toHaveLength(10);
    await user.click(screen.getByRole('button', { name: 'Show 4 more weeks' }));
    expect(document.querySelectorAll('.chw-row')).toHaveLength(14);
  });

  it('no winners yet says when the first one lands', async () => {
    winnersApi.fetchWinners.mockResolvedValue([]);
    await renderWinners();
    expect(screen.getByText('No Song of the Week yet in Harlem')).toBeInTheDocument();
  });

  it('a failed load can be tried again', async () => {
    winnersApi.fetchWinners.mockRejectedValueOnce(new Error('offline'));
    const { user } = await renderWinners();
    expect(screen.getByRole('alert')).toHaveTextContent("Past winners didn't load");
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Winner 1' })).toBeInTheDocument();
  });
});

// ===========================================================================
describe('Charts — desktop', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  });

  it('adds column headings and a side column of recent winners that opens the Winners tab', async () => {
    const { user } = await renderLoaded();
    expect(document.querySelector('.chx-row--head')).not.toBeNull();
    const aside = await screen.findByRole('complementary', { name: 'Recent winners' });
    expect(within(aside).getByText("Last week's winner")).toBeInTheDocument();
    expect(within(aside).getByText('Winner 1')).toBeInTheDocument();
    await user.click(within(aside).getByRole('button', { name: 'All winners →' }));
    expect(query().tab).toBe('winners');
  });
});

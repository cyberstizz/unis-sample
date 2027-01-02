// src/voteawards.test.jsx
//
// Tests for the Vote tab ("The Bill", Dec 18 2026 redesign).
//
// Nominees come from utils/standings.js (GET /v1/awards/standings); fetchStandings
// and playEntry are mocked at the module boundary. The ballot reads
// GET /v1/vote/ballot through apiCall, which is spied here. The vote sheet
// (VotingWizard) has its own suites; a stub here exposes the props.
//
// Covers:
//   • opens on a live race: your neighborhood, Today, Artist, your genre
//   • the request each control produces (period chips, Artist/Song, genre, place)
//   • your ballot: six tickets, artist and song open / voted for the chosen
//     genre, guests (all open, no request) and a failed ballot (no marks)
//   • the bill: the top three as posters (rank, place, points, votes from the
//     next spot, Vote, Play); cards and rows for everyone else
//   • See all and Show more paging without duplicates
//   • voted in this race: the line, Your vote mark, Vote buttons hidden,
//     the jump to the other race
//   • empty race, error and retry
//   • Vote opens the sheet with the nominee and the race; a successful vote
//     reloads the race and the ballot
//   • the countdown

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./voteawards.scss', () => ({}));
vi.mock('./layout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}));

vi.mock('./votingWizard', () => ({
  default: (props) => (props.show ? (
    <div data-testid="voting-wizard">
      <span data-testid="vw-nominee-id">{props.nominee?.id || ''}</span>
      <span data-testid="vw-nominee-name">{props.nominee?.name || ''}</span>
      <span data-testid="vw-user">{props.userId || ''}</span>
      <span data-testid="vw-filters">{JSON.stringify(props.filters)}</span>
      <button onClick={props.onClose}>vw-close</button>
      <button onClick={() => props.onVoteSuccess(props.nominee?.id)}>vw-confirm</button>
    </div>
  ) : null),
}));

const { navigateSpy, fetchStandings, playEntry, feedback, auth } = vi.hoisted(() => ({
  navigateSpy: vi.fn(),
  fetchStandings: vi.fn(),
  playEntry: vi.fn(),
  feedback: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  auth: { value: { user: null, isGuest: true } },
}));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigateSpy,
}));

vi.mock('./utils/standings', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchStandings,
  playEntry,
}));

vi.mock('./context/FeedbackContext', async (importOriginal) => ({
  ...(await importOriginal()),
  useFeedback: () => feedback,
}));

vi.mock('./context/AuthContext', () => ({
  useAuth: () => auth.value,
}));

import { PlayerContext } from './context/playercontext';
import * as axiosModule from './components/axiosInstance';
import VoteAwards from './voteawards';

// ---------------------------------------------------------------------------
// FIXTURES
// ---------------------------------------------------------------------------
const RAP_ID = '00000000-0000-0000-0000-000000000101';
const ROCK_ID = '00000000-0000-0000-0000-000000000102';
const HARLEM_ID = '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3';
const UPTOWN_ID = '52740de0-e4e9-4c9e-b68e-1e170f6788c4';
const DOWNTOWN_ID = '4b09eaa2-03bc-4778-b7c2-db8b42c9e732';

const LISTENER = {
  userId: 'user-1',
  username: 'charles',
  jurisdiction: { jurisdictionId: UPTOWN_ID, name: 'Uptown Harlem' },
  genre: { name: 'Rock' },
};

const entry = (overrides) => ({
  id: 'id-x', type: 'artist', rank: 1, name: 'Someone', artistName: '', artistId: null,
  artwork: null, fileUrl: null, homeJurisdictionId: UPTOWN_ID, homeJurisdictionName: 'Uptown Harlem',
  points: 0, votes: 0, plays: 0, likes: 0, winner: false, movement: null, isNew: false,
  ...overrides,
});

const board = (entries, overrides = {}) => ({
  type: entries[0]?.type || 'artist',
  state: 'LIVE',
  periodKey: 'daily',
  periodStart: null,
  closesAt: null,
  stillOpenIn: [],
  total: entries.length,
  offset: 0,
  entries,
  ...overrides,
});

const ARTISTS = [
  entry({ id: 'artist-01', rank: 1, name: 'Tony Fadd', points: 1200, artwork: 'https://cdn.test/tony.jpg', movement: 1 }),
  entry({ id: 'artist-02', rank: 2, name: 'SD Boomin', points: 900, homeJurisdictionName: 'Downtown Harlem', movement: -2 }),
  entry({ id: 'artist-03', rank: 3, name: 'Harlem MC', points: 400, isNew: true }),
];

const manyArtists = (n, start = 1) => Array.from({ length: n }, (_, i) => entry({
  id: `a-${start + i}`, rank: start + i, name: `Artist ${start + i}`, points: 1000 - (start + i),
}));

// Ballot rows as GET /v1/vote/ballot sends them.
const ballotRows = (votes = {}) => ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Midterm', 'Annual'].map((name) => ({
  interval: name,
  intervalId: `iv-${name}`,
  periodStart: '2026-12-07',
  periodEnd: '2026-12-13',
  votes: votes[name] || [],
}));

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------
const requestPlay = vi.fn();
let apiSpy;
let ballot;

const ballotCalls = () => apiSpy.mock.calls.map(([c]) => c).filter((c) => c.url === '/v1/vote/ballot');
const lastStandingsArgs = () => fetchStandings.mock.calls.at(-1)[0];

function renderPage({ signedIn = false } = {}) {
  auth.value = signedIn ? { user: LISTENER, isGuest: false } : { user: null, isGuest: true };
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <PlayerContext.Provider value={{ requestPlay }}>
        <VoteAwards />
      </PlayerContext.Provider>
    </MemoryRouter>
  );
  return { user };
}

async function renderLoaded(options = {}) {
  const utils = renderPage(options);
  await screen.findByRole('region', { name: 'Leader' });
  return utils;
}

const chip = (label) => within(screen.getByRole('group', { name: 'Pick a period' }))
  .getByRole('button', { name: new RegExp(`^${label}`) });
// One nominee, however it's drawn (poster, card or row).
const nomOf = (name) => screen.getByRole('button', { name: `Open ${name}` }).closest('.va-nom');

beforeEach(() => {
  vi.clearAllMocks();
  ballot = ballotRows();
  fetchStandings.mockResolvedValue(board(ARTISTS));
  playEntry.mockResolvedValue(true);
  apiSpy = vi.spyOn(axiosModule, 'apiCall').mockImplementation(async (config) => {
    if (config.url === '/v1/vote/ballot') return { data: ballot };
    throw new Error(`Unexpected request: ${config.method} ${config.url}`);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ===========================================================================
describe('Vote tab — opening on a race', () => {
  it('a guest starts on Harlem, Today, Artist, Rap', async () => {
    await renderLoaded();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Vote\s*in Harlem/);
    expect(lastStandingsArgs()).toEqual({
      type: 'artist', jurisdictionId: HARLEM_ID, genre: 'rap', period: 'daily', limit: 48, offset: 0,
    });
    expect(chip('Today')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('tab', { name: 'Artist' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Rap' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('a member starts on their own neighborhood and genre', async () => {
    await renderLoaded({ signedIn: true });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/in Uptown Harlem/);
    await waitFor(() => expect(lastStandingsArgs()).toMatchObject({ jurisdictionId: UPTOWN_ID, genre: 'rock' }));
  });

  it('names the race: the genre, artist or song, and the period', async () => {
    await renderLoaded();
    expect(screen.getByRole('heading', { level: 2, name: 'Rap Artist of the Day' })).toBeInTheDocument();
  });

  it('shows how long the race has left', async () => {
    const closesAt = new Date(Date.now() + (5 * 60 + 27) * 60000 + 30000).toISOString();
    fetchStandings.mockResolvedValue(board(ARTISTS, { closesAt }));
    await renderLoaded();
    expect(screen.getByText('Closes in')).toBeInTheDocument();
    expect(screen.getByText('5h 27m')).toBeInTheDocument();
  });

  it('says so when the board still shows the last period', async () => {
    fetchStandings.mockResolvedValue(board(ARTISTS, { state: 'PREVIOUS_FINAL' }));
    await renderLoaded();
    expect(screen.getByRole('status')).toHaveTextContent('Yesterday\'s final. The new day starts with the first play, like or vote.');
  });
});

// ===========================================================================
describe('Vote tab — choosing the race', () => {
  it('a period chip loads that period', async () => {
    const { user } = await renderLoaded();
    await user.click(chip('This week'));
    await waitFor(() => expect(lastStandingsArgs().period).toBe('weekly'));
    expect(screen.getByRole('heading', { name: /Artist of the Week/ })).toBeInTheDocument();
  });

  it('offers all six periods, the Half year included', async () => {
    await renderLoaded();
    ['Today', 'This week', 'This month', 'Quarter', 'Half year', 'Year'].forEach((l) => {
      expect(chip(l)).toBeInTheDocument();
    });
  });

  it('Song loads the song race', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('tab', { name: 'Song' }));
    await waitFor(() => expect(lastStandingsArgs().type).toBe('song'));
  });

  it('a genre loads that genre', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Pop' }));
    await waitFor(() => expect(lastStandingsArgs().genre).toBe('pop'));
  });

  it('the place picker switches neighborhoods', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: /neighborhood: harlem/i }));
    await user.click(screen.getByRole('option', { name: 'Downtown Harlem' }));
    await waitFor(() => expect(lastStandingsArgs().jurisdictionId).toBe(DOWNTOWN_ID));
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

// ===========================================================================
describe('Vote tab — your ballot', () => {
  it('asks for the ballot once a member is signed in', async () => {
    await renderLoaded({ signedIn: true });
    await waitFor(() => expect(ballotCalls()).toHaveLength(1));
  });

  it('marks each period open or voted for the chosen genre', async () => {
    ballot = ballotRows({
      Weekly: [{ targetType: 'artist', targetId: 'x', genreId: ROCK_ID, nomineeName: 'X' }],
      Midterm: [
        { targetType: 'artist', targetId: 'y', genreId: ROCK_ID, nomineeName: 'Y' },
        { targetType: 'song', targetId: 'z', genreId: ROCK_ID, nomineeName: 'Z' },
      ],
      // A rap vote doesn't touch the rock ballot.
      Monthly: [{ targetType: 'artist', targetId: 'w', genreId: RAP_ID, nomineeName: 'W' }],
    });
    await renderLoaded({ signedIn: true });
    await waitFor(() => expect(chip('Half year')).toHaveAccessibleName('Half year, Rock: artist vote used on Y, song vote used on Z'));
    expect(chip('Today')).toHaveAccessibleName('Today, Rock: artist vote open, song vote open');
    expect(chip('This week')).toHaveAccessibleName('This week, Rock: artist vote used on X, song vote open');
    expect(chip('This month')).toHaveAccessibleName('This month, Rock: artist vote open, song vote open');
    // What the ticket shows: a stub each for artist and song, "Voted" once it's used.
    const stubs = (label) => [...chip(label).querySelectorAll('.va-stub')].map((s) => s.textContent);
    expect(stubs('Today')).toEqual(['Artist', 'Song']);
    expect(stubs('This week')).toEqual(['Voted', 'Song']);
    expect(stubs('Half year')).toEqual(['Voted', 'Voted']);
  });

  it('a used vote shows the face of the pick', async () => {
    ballot = ballotRows({
      Daily: [{ targetType: 'artist', targetId: 'x', genreId: ROCK_ID, nomineeName: 'X', nomineeArtworkUrl: 'https://cdn.test/x.jpg' }],
    });
    await renderLoaded({ signedIn: true });
    await waitFor(() => expect(chip('Today').querySelector('.va-stub.is-used img')).toHaveAttribute('src', 'https://cdn.test/x.jpg'));
  });

  it('guests see every vote open and no ballot request is made', async () => {
    await renderLoaded();
    expect(ballotCalls()).toHaveLength(0);
    within(screen.getByRole('group', { name: 'Pick a period' })).getAllByRole('button').forEach((ticket) => {
      expect(ticket).toHaveAccessibleName(/: artist vote open, song vote open$/);
    });
  });

  it('a failed ballot hides the marks instead of guessing', async () => {
    apiSpy.mockImplementation(async () => { throw Object.assign(new Error('boom'), { response: { status: 500 } }); });
    await renderLoaded({ signedIn: true });
    await waitFor(() => expect(ballotCalls()).toHaveLength(1));
    await waitFor(() => expect(chip('Today')).toHaveAccessibleName('Today, Rock'));
    expect(chip('Today')).toHaveTextContent('Artist and song');
    expect(document.querySelector('.va-stub__slot')).toBeNull();
  });
});

// ===========================================================================
describe('Vote tab — the bill', () => {
  it('gives the leader the first poster: 1, place, points and the lead', async () => {
    await renderLoaded();
    const leader = screen.getByRole('region', { name: 'Leader' });
    expect(leader.querySelector('.va-nom__rank')).toHaveTextContent(/^1$/);
    expect(within(leader).getByText('Tony Fadd', { selector: '.va-nom__name' })).toBeInTheDocument();
    expect(within(leader).getByText('Uptown Harlem')).toBeInTheDocument();
    expect(leader.querySelector('.va-nom__pts')).toHaveTextContent('1,200 pts');
    expect(within(leader).getByText('Leads by 300')).toBeInTheDocument();
  });

  it('ranks the others with place, points, movement and the votes to the next spot', async () => {
    await renderLoaded();
    const second = nomOf('SD Boomin');
    expect(second.querySelector('.va-nom__rank')).toHaveTextContent(/^2$/);
    expect(within(second).getByText('Downtown Harlem')).toBeInTheDocument();
    expect(second.querySelector('.va-nom__pts')).toHaveTextContent('900 pts');
    // 300 points behind, and a vote in the daily race is worth 10: 31 take the lead.
    expect(within(second).getByText('31 votes from #1')).toBeInTheDocument();
    expect(within(second).getByLabelText(/^Down 2\b/)).toBeInTheDocument();
    expect(nomOf('Harlem MC')).toHaveTextContent('New');
  });

  it('the picture and the name open the artist page', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Open SD Boomin' }));
    expect(navigateSpy).toHaveBeenCalledWith('/artist/artist-02');
    navigateSpy.mockClear();
    await user.click(screen.getByRole('button', { name: 'SD Boomin' }));
    expect(navigateSpy).toHaveBeenCalledWith('/artist/artist-02');
  });

  it('songs show the artist and open the song page', async () => {
    fetchStandings.mockResolvedValue(board([
      entry({ id: 's1', type: 'song', name: 'Midnight', artistName: 'Tony Fadd', points: 50 }),
      entry({ id: 's2', type: 'song', rank: 2, name: 'Late', artistName: '', points: 20 }),
    ]));
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('tab', { name: 'Song' }));
    await waitFor(() => expect(nomOf('Late')).toHaveTextContent('Unknown artist'));
    expect(nomOf('Late').querySelector('.va-nom__pts')).toHaveTextContent('20 pts');
    await user.click(screen.getByRole('button', { name: 'Open Late' }));
    expect(navigateSpy).toHaveBeenCalledWith('/song/s2');
  });

  it('Play on the leader plays through playEntry for the Vote tab', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Play Tony Fadd’s featured song' }));
    expect(playEntry).toHaveBeenCalledWith(expect.objectContaining({ id: 'artist-01', type: 'artist' }), requestPlay, 'voteawards');
  });

  it('says so when the artist has no featured song', async () => {
    playEntry.mockResolvedValue(false);
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Play Tony Fadd’s featured song' }));
    await waitFor(() => expect(feedback.info).toHaveBeenCalledWith(expect.stringMatching(/hasn’t picked a song/)));
  });

  it('records no play of its own', async () => {
    await renderLoaded();
    expect(apiSpy.mock.calls.filter(([c]) => /play|track-view/.test(c.url))).toHaveLength(0);
  });
});

// ===========================================================================
describe('Vote tab — seeing everyone', () => {
  const posters = () => document.querySelectorAll('.va-bill .va-nom');
  const listed = (name) => within(screen.getByRole('list', { name })).getAllByRole('listitem');

  it('shows three posters and five cards, then See all', async () => {
    fetchStandings.mockResolvedValue(board(manyArtists(12), { total: 12 }));
    const { user } = await renderLoaded();
    expect(posters()).toHaveLength(3);
    expect(listed('Next in the race')).toHaveLength(5);
    expect(screen.queryByRole('list', { name: 'Everyone else in the race' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'See all 12 in the race' }));
    expect(listed('Everyone else in the race')).toHaveLength(4);
  });

  it('has no See all when everyone already shows', async () => {
    await renderLoaded();
    expect(screen.queryByRole('button', { name: /see all/i })).toBeNull();
  });

  it('loads more from where the list ends and skips repeats', async () => {
    fetchStandings.mockResolvedValueOnce(board(manyArtists(10), { total: 14 }));
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'See all 14 in the race' }));
    fetchStandings.mockResolvedValueOnce(board([...manyArtists(1, 10), ...manyArtists(4, 11)], { total: 14 }));
    await user.click(screen.getByRole('button', { name: 'Show 4 more' }));
    await waitFor(() => expect(listed('Everyone else in the race')).toHaveLength(6)); // 14 less the first 8
    expect(lastStandingsArgs().offset).toBe(10);
  });
});

// ===========================================================================
describe('Vote tab — voting', () => {
  it('Vote on the leader opens the sheet for this race', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: /^Vote for Tony Fadd$/ }));
    expect(screen.getByTestId('vw-nominee-id')).toHaveTextContent('artist-01');
    expect(JSON.parse(screen.getByTestId('vw-filters').textContent)).toEqual({
      selectedGenre: 'rap', selectedType: 'artist', selectedInterval: 'daily', selectedJurisdiction: 'harlem', fromBallot: true,
    });
  });

  it('anyone else\'s Vote opens the sheet for that nominee, with its rank', async () => {
    const { user } = await renderLoaded({ signedIn: true });
    await user.click(screen.getByRole('button', { name: 'Vote for SD Boomin' }));
    expect(screen.getByTestId('vw-nominee-name')).toHaveTextContent('SD Boomin');
    expect(screen.getByTestId('vw-user')).toHaveTextContent('user-1');
  });

  it('guests can open the sheet too (it asks them to sign in)', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Vote for SD Boomin' }));
    expect(screen.getByTestId('voting-wizard')).toBeInTheDocument();
    expect(screen.getByTestId('vw-user')).toHaveTextContent('');
  });

  it('closing the sheet hides it', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Vote for SD Boomin' }));
    await user.click(screen.getByText('vw-close'));
    expect(screen.queryByTestId('voting-wizard')).toBeNull();
  });

  it('a successful vote reloads the race and the ballot', async () => {
    const { user } = await renderLoaded({ signedIn: true });
    await waitFor(() => expect(ballotCalls()).toHaveLength(1));
    const before = fetchStandings.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Vote for SD Boomin' }));
    await user.click(screen.getByText('vw-confirm'));
    await waitFor(() => expect(fetchStandings.mock.calls.length).toBe(before + 1));
    await waitFor(() => expect(ballotCalls()).toHaveLength(2));
    expect(screen.queryByTestId('voting-wizard')).toBeNull();
  });
});

// ===========================================================================
describe('Vote tab — already voted in this race', () => {
  beforeEach(() => {
    ballot = ballotRows({ Daily: [{ targetType: 'artist', targetId: 'artist-02', genreId: ROCK_ID, nomineeName: 'SD Boomin' }] });
  });

  it('says who got the vote and when the next one opens', async () => {
    await renderLoaded({ signedIn: true });
    expect(await screen.findByText(/Your artist vote for today went to/)).toHaveTextContent(/SD Boomin.*The next one opens at midnight/);
  });

  it('marks the pick and hides the Vote buttons', async () => {
    await renderLoaded({ signedIn: true });
    await screen.findByText(/Your artist vote for today went to/);
    expect(within(nomOf('SD Boomin')).getByText('Your vote')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Vote for/ })).toBeNull();
    expect(screen.getByRole('button', { name: /play tony fadd/i })).toBeInTheDocument();
  });

  it('offers the other race when it is still open', async () => {
    const { user } = await renderLoaded({ signedIn: true });
    await user.click(await screen.findByRole('button', { name: 'Vote in today’s Song race' }));
    await waitFor(() => expect(lastStandingsArgs().type).toBe('song'));
  });
});

// ===========================================================================
describe('Vote tab — empty and error', () => {
  it('an empty race says so and offers Harlem’s race', async () => {
    fetchStandings.mockResolvedValue(board([]));
    const { user } = renderPage({ signedIn: true });
    expect(await screen.findByRole('heading', { name: 'No rock artists in Uptown Harlem yet' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'See Harlem’s rock race' }));
    await waitFor(() => expect(lastStandingsArgs().jurisdictionId).toBe(HARLEM_ID));
  });

  it('a failed race shows an error and tries again', async () => {
    fetchStandings.mockRejectedValueOnce(new Error('down'));
    const { user } = renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t load this race.');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Leader' })).toBeInTheDocument();
  });
});

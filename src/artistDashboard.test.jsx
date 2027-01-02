// src/artistDashboard.test.jsx
//
// ★ Oct 2026 redesign: the dashboard is six tabs plus Settings. These tests
//   cover the shell (header, tabs, hash routing, keyboard), the Home tab
//   (setup strip, today's race, last 7 days, balance, supporters), and the
//   behaviour that moved into each tab (song delete rules, the wins shelf,
//   links, agreement PDF, account actions).
//
// ★ Dec 2026 craft pass: each tab is its own folder now (songStudio,
//   artistFans, artistRaces, artistMoney, artistProfile), and Settings is the
//   second side of the Profile tab instead of a gear in the header.
//
//   Layout is mocked: the real header uses window.matchMedia in an effect,
//   which is what made all 21 of the old tests fail before this rewrite.
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './test/mocks/server';
import { callTracker, fixtures } from './test/mocks/handlers';
import { renderWithProviders } from './test/utils';

// jsPDF uses canvas APIs unavailable in jsdom
vi.mock('jspdf', () => {
  const mockPdf = {
    setTextColor: vi.fn(), setFontSize: vi.fn(), setFont: vi.fn(), text: vi.fn(), save: vi.fn(),
    addPage: vi.fn(), line: vi.fn(), rect: vi.fn(), setDrawColor: vi.fn(), setFillColor: vi.fn(),
    splitTextToSize: vi.fn((txt) => (Array.isArray(txt) ? txt : String(txt).split('\n'))),
    internal: { pageSize: { getWidth: vi.fn(() => 595.28), getHeight: vi.fn(() => 841.89) } },
  };
  return { jsPDF: vi.fn(() => mockPdf), default: vi.fn(() => mockPdf), __mockPdf: mockPdf };
});

// App chrome — tested on its own
vi.mock('./layout', () => ({ default: ({ children }) => <div data-testid="layout">{children}</div> }));

// Wizards / modals — tested independently (inline factories: vi.mock is hoisted)
vi.mock('./uploadWizard', () => ({ default: ({ show }) => (show ? <div data-testid="upload-wizard" /> : null) }));
vi.mock('./editProfileWizard', () => ({ default: ({ show, startOn }) => (show ? <div data-testid="edit-profile-wizard" data-start={startOn} /> : null) }));
vi.mock('./changeDefaultSongWizard', () => ({ default: ({ show }) => (show ? <div data-testid="change-default-wizard" /> : null) }));
vi.mock('./deleteAccountWizard', () => ({ default: ({ show }) => (show ? <div data-testid="delete-account-wizard" /> : null) }));
vi.mock('./lyricsWizard', () => ({ default: ({ show }) => (show ? <div data-testid="lyrics-wizard" /> : null) }));
vi.mock('./changePasswordWizard', () => ({ default: ({ show }) => (show ? <div data-testid="change-password-wizard" /> : null) }));
vi.mock('./phoneVerificationModal', () => ({ default: ({ show }) => (show ? <div data-testid="phone-verify-modal" /> : null) }));

// Heavy section children — each fetches on its own; tested in their own specs
vi.mock('./artistFans/FansTab', () => ({ default: () => <div data-testid="fans-tab" /> }));
vi.mock('./artistRaces/LiveRace', () => ({ default: () => <div data-testid="live-race" /> }));
vi.mock('./artistRaces/Skyline', () => ({ default: () => <div data-testid="skyline" /> }));
vi.mock('./artistMoney/EarningsTab', () => ({ default: () => <div data-testid="earnings-tab" /> }));
vi.mock('./SupporterSection', () => ({ BroadcastComposer: () => <div data-testid="broadcast-composer" /> }));
vi.mock('./SupportedArtistPicker', () => ({ default: () => <div data-testid="supported-artist-picker" /> }));
vi.mock('./artistPhotosManager', () => ({ default: () => <div data-testid="artist-photos-manager" /> }));
// VerificationGate: render children so gated content still appears
vi.mock('./verificationGate', () => ({ default: ({ children }) => <>{children}</> }));

import ArtistDashboard from './artistDashboard';
import cacheService from './services/cacheService';

const API = 'http://localhost:8080/api';
const ARTIST_ID = fixtures.users.artist.userId;

const makeProfile = (overrides = {}) => ({
  userId: ARTIST_ID,
  username: 'testartist',
  bio: 'I am an artist.',
  photoUrl: '/uploads/artist.jpg',
  role: 'artist',
  score: 890,
  level: 'Gold',
  totalPlays: 12345,
  totalVotes: 67,
  jurisdiction: { jurisdictionId: 'jur-harlem', name: 'Harlem' },
  genre: { name: 'Rap' },
  instagramUrl: '', tiktokUrl: '', twitterUrl: '', youtubeUrl: '', contactEmail: '',
  ...overrides,
});

const summaryFor = (profileOverrides = {}, rest = {}) => ({
  profile: makeProfile(profileOverrides),
  referralCode: 'REF123',
  supportedArtist: null,
  pendingSupportedArtist: null,
  voteHistory: { totalCount: 0 },
  ...rest,
});

const WEEK = {
  funnel: [
    { key: 'plays', label: 'Plays', value: 1284, delta: 196 },
    { key: 'listeners', label: 'Listeners', value: 312, delta: -4 },
    { key: 'followers', label: 'Followers', value: 31, delta: 0 },
    { key: 'supporters', label: 'Supporters', value: 4, delta: 2 },
  ],
};

const RANK = {
  status: 'ok',
  defaultPeriod: 'week',
  genreName: 'Rap',
  periods: {
    week: [
      { jurisdictionId: 'j1', jurisdictionName: 'Uptown Harlem', overallRank: 3, genreRank: 2 },
      { jurisdictionId: 'j2', jurisdictionName: 'Harlem', overallRank: 8, genreRank: 5 },
    ],
  },
};

const SUPPORTERS = {
  supportersCount: 42,
  recentSupporters: [{ userId: 'u-1', username: 'Malik' }, { userId: 'u-2', username: 'Dre' }],
  supporterGrowth: [{ count: 3 }],
};

function installCore({
  summary = summaryFor(),
  defaultSong = { songId: 'song-1', title: 'My Track', playCount: 100 },
  songs,
  awards = [],
  songAwards = [],
  // The Races tab's shelf: one row per award won, then every win, newest first.
  awardSlots = [],
  wins = { wins: [], total: 0 },
  earnings = { currentBalance: '38.20', payoutThreshold: 50, referralCount: 0 },
  stripe = { onboardingComplete: false, payoutsEnabled: false },
  videos = [],
  authUser = {},
} = {}) {
  server.use(
    http.get(`${API}/v1/users/profile/:userId`, () => HttpResponse.json({ ...fixtures.users.artist, ...authUser })),
    http.get(`${API}/v1/users/profile-summary/:id`, () => HttpResponse.json(summary)),
    http.get(`${API}/v1/media/songs/artist/:id`, () =>
      HttpResponse.json(songs || [{ songId: 'song-1', title: 'My Track', playCount: 100, isrc: 'USRC17607839' }])),
    http.get(`${API}/v1/users/:id/default-song`, () => HttpResponse.json(defaultSong)),
    http.get(`${API}/v1/users/:id/supporters/count`, () => HttpResponse.json({ count: 42 })),
    http.get(`${API}/v1/users/:id/followers/count`, () => HttpResponse.json({ count: 88 })),
    http.get(`${API}/v1/users/:id/total-plays`, () => HttpResponse.json({ totalPlays: 12345 })),
    http.get(`${API}/v1/users/:id/total-votes`, () => HttpResponse.json({ totalVotes: 67 })),
    http.get(`${API}/v1/earnings/my-summary`, () => HttpResponse.json(earnings)),
    http.get(`${API}/v1/stripe/status`, () => HttpResponse.json(stripe)),
    http.get(`${API}/v1/stripe/payouts`, () => HttpResponse.json([])),
    http.get(`${API}/v1/awards/artist/:id/songs`, () => HttpResponse.json(songAwards)),
    http.get(`${API}/v1/awards/artist/:id`, () => HttpResponse.json(awards)),
    http.get(`${API}/v1/users/:id/awards`, () => HttpResponse.json(awardSlots)),
    http.get(`${API}/v1/artist-analytics/artist/:id/wins`, () => HttpResponse.json(wins)),
    http.get(`${API}/v1/artist-analytics/artist/:id/fanbase`, () => HttpResponse.json(WEEK)),
    http.get(`${API}/v1/artist-analytics/artist/:id/territory-rank`, () => HttpResponse.json(RANK)),
    http.get(`${API}/v1/artist-analytics/artist/:id/supporters`, () => HttpResponse.json(SUPPORTERS)),
    http.get(`${API}/v1/media/videos/artist/:id`, () => HttpResponse.json(videos)),
  );
}

async function loadDashboard(opts, route = '/artistDashboard') {
  installCore(opts);
  renderWithProviders(<ArtistDashboard />, { as: 'artist', route });
  await screen.findByRole('heading', { level: 1, name: /testartist/i }, { timeout: 10000 });
}

const tab = (name) => screen.getByRole('tab', { name });

describe('ArtistDashboard', () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    callTracker.reset();
    cacheService.clearAll();
    server.resetHandlers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    cacheService.clearAll();
  });

  describe('Header', () => {
    it('shows the artist name with their place, genre and tier', async () => {
      await loadDashboard();
      expect(document.querySelector('.ad-head__facts')).toHaveTextContent('Harlem · Rap · Gold tier');
    });

    it('no longer opens a pop-up on every visit', async () => {
      await loadDashboard();
      expect(screen.queryByText(/Thank You!/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /You're Welcome/i })).not.toBeInTheDocument();
    });

    it('opens the upload wizard', async () => {
      await loadDashboard();
      const user = userEvent.setup();
      const header = document.querySelector('.ad-head');
      await user.click(within(header).getByRole('button', { name: /^upload$/i }));
      expect(screen.getByTestId('upload-wizard')).toBeInTheDocument();
    });

    it('links to the public artist page', async () => {
      await loadDashboard();
      const links = screen.getAllByRole('link', { name: /view my page/i });
      expect(links[0]).toHaveAttribute('href', `/artist/${ARTIST_ID}`);
    });
  });

  describe('Tabs', () => {
    it('renders six tabs with Home selected', async () => {
      await loadDashboard();
      expect(screen.getAllByRole('tab')).toHaveLength(6);
      expect(tab('Home')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'ad-panel-home');
    });

    it('switches panels on click', async () => {
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(tab('Fans'));
      expect(tab('Fans')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'ad-panel-fans');
      expect(screen.getByTestId('fans-tab')).toBeInTheDocument();
    });

    it('moves between tabs with the arrow keys', async () => {
      await loadDashboard();
      const user = userEvent.setup();
      tab('Home').focus();
      await user.keyboard('{ArrowRight}');
      expect(tab('Music')).toHaveAttribute('aria-selected', 'true');
      expect(tab('Music')).toHaveFocus();
      await user.keyboard('{End}');
      expect(tab('Profile')).toHaveAttribute('aria-selected', 'true');
      await user.keyboard('{ArrowRight}');
      expect(tab('Home')).toHaveAttribute('aria-selected', 'true');
    });

    it('opens the tab named in the address', async () => {
      await loadDashboard(undefined, '/artistDashboard#earnings');
      expect(tab('Earnings')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('earnings-tab')).toBeInTheDocument();
    });

    it('opens Settings from the Profile tab, and back to Your page', async () => {
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(tab('Profile'));
      await user.click(screen.getByRole('button', { name: 'Settings' }));
      expect(screen.getByRole('button', { name: 'Settings' })).toHaveAttribute('aria-pressed', 'true');
      expect(tab('Profile')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('heading', { name: 'Your color' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'You as a listener' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Your page' }));
      expect(screen.getByRole('heading', { name: 'Your links' })).toBeInTheDocument();
    });
  });

  describe('Home — setup strip', () => {
    it('lists the phone step and opens verification from it', async () => {
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /all steps/i }));
      const step = screen.getByText('Verify your phone').closest('li');
      await user.click(within(step).getByRole('button', { name: /verify/i }));
      expect(screen.getByTestId('phone-verify-modal')).toBeInTheDocument();
    });

    it('shows progress out of seven for an artist', async () => {
      await loadDashboard();
      expect(await screen.findByRole('img', { name: /of 7 steps done/i })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /^Next: /i })).toBeInTheDocument();
    });

    it('disappears once every step is done', async () => {
      await loadDashboard({
        summary: summaryFor({ instagramUrl: 'https://instagram.com/me' }),
        songs: [
          { songId: 'song-1', title: 'My Track' },
          { songId: 'song-2', title: 'Second' },
        ],
        earnings: { currentBalance: '10.00', payoutThreshold: 50, referralCount: 2 },
        stripe: { onboardingComplete: true, payoutsEnabled: true },
        authUser: { phoneVerified: true },
      });
      await screen.findByRole('heading', { name: 'Last 7 days' });
      await waitFor(() => expect(screen.queryByRole('img', { name: /steps done/i })).not.toBeInTheDocument());
    });

    it('sends the links step to the Profile tab', async () => {
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /all steps/i }));
      const step = screen.getByText('Add your links').closest('li');
      await user.click(within(step).getByRole('button', { name: /add links/i }));
      expect(tab('Profile')).toHaveAttribute('aria-selected', 'true');
    });
  });

  describe('Home — at a glance', () => {
    it('shows the last 7 days with changes, and how many follow and support in all', async () => {
      await loadDashboard();
      expect(await screen.findByText('1,284')).toBeInTheDocument();
      expect(screen.getByText('+196')).toBeInTheDocument();
      expect(screen.getByText('−4')).toBeInTheDocument();
      // ★ followers were fetched but never shown before the redesign
      expect(screen.getByText('88 in all')).toBeInTheDocument();
      expect(screen.getByText('42 in all')).toBeInTheDocument();
    });

    it("shows today's race and the latest win", async () => {
      server.use(
        http.get(`${API}/v1/awards/standings`, () => HttpResponse.json({
          type: 'artist',
          state: 'LIVE',
          entries: [
            { targetId: 'other-1', targetType: 'artist', rank: 1, name: 'A', totalPoints: 60 },
            { targetId: 'other-2', targetType: 'artist', rank: 2, name: 'B', totalPoints: 50 },
            { targetId: ARTIST_ID, targetType: 'artist', rank: 3, name: 'testartist', totalPoints: 41 },
          ],
        })),
      );
      await loadDashboard({
        awards: [{ interval: { name: 'weekly' }, jurisdiction: { name: 'Uptown Harlem' }, awardDate: '2026-10-12' }],
      });
      expect(await screen.findByText('#3')).toBeInTheDocument();
      expect(screen.getByText('in Harlem today')).toBeInTheDocument();
      expect(screen.getByText(/^9 points behind B\./)).toBeInTheDocument();
      const ladder = screen.getByRole('list', { name: 'The race around you today' });
      expect(ladder.querySelector('.is-me')).toHaveTextContent('You41 points');
      expect(await screen.findByText(/Latest win: Artist of the Week, Uptown Harlem/)).toBeInTheDocument();
    });

    it('shows the featured song on the Profile tab, ready to play', async () => {
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(tab('Profile'));
      expect(await screen.findByRole('button', { name: 'Play My Track' })).toBeInTheDocument();
    });

    it('opens the broadcast composer from the supporters card', async () => {
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Message all 42' }));
      expect(screen.getByTestId('broadcast-composer')).toBeInTheDocument();
    });

    it('shows the share balance toward the payout minimum', async () => {
      await loadDashboard();
      expect(await screen.findByText('$38.20')).toBeInTheDocument();
      expect(screen.getByText('$11.80 more and you can cash out. The minimum is $50.')).toBeInTheDocument();
    });
  });

  describe('Music', () => {
    // Picks "Delete song…" in a song's ⋯ menu.
    const chooseDelete = async (user, title) => {
      await user.click(tab('Music'));
      await user.click(screen.getByRole('button', { name: `More for ${title}` }));
      await user.click(screen.getByRole('menuitem', { name: /delete song/i }));
    };

    it('opens a song’s details in the Song studio, ISRC included', async () => {
      await loadDashboard({ songs: [{ songId: 'song-1', title: 'My Track', isrc: 'USRC17607839' }] });
      const user = userEvent.setup();
      await user.click(tab('Music'));
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      expect(await screen.findByLabelText(/ISRC/)).toHaveValue('USRC17607839');
    });

    it('blocks deleting the only song with a message', async () => {
      await loadDashboard({ songs: [{ songId: 'song-1', title: 'My Track' }] });
      const user = userEvent.setup();
      await chooseDelete(user, 'My Track');
      expect(await screen.findByText(/You need at least one song/i)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Delete song' })).not.toBeInTheDocument();
    });

    it('blocks deleting the featured song and opens the change-default wizard', async () => {
      await loadDashboard({
        songs: [
          { songId: 'song-1', title: 'My Track' },
          { songId: 'song-2', title: 'Second' },
        ],
      });
      const user = userEvent.setup();
      await chooseDelete(user, 'My Track');
      expect(screen.getByTestId('change-default-wizard')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Delete song' })).not.toBeInTheDocument();
    });

    it('asks before deleting any other song, then deletes it', async () => {
      const deleted = [];
      server.use(http.delete(`${API}/v1/media/song/:id`, ({ params }) => {
        deleted.push(params.id);
        return HttpResponse.json({});
      }));
      await loadDashboard({
        songs: [
          { songId: 'song-1', title: 'My Track' },
          { songId: 'song-2', title: 'Second' },
        ],
      });
      const user = userEvent.setup();
      await chooseDelete(user, 'Second');
      expect(await screen.findByRole('heading', { name: 'Delete “Second”?' })).toBeInTheDocument();
      expect(deleted).toEqual([]);
      await user.click(screen.getByRole('button', { name: 'Delete song' }));
      await waitFor(() => expect(deleted).toEqual(['song-2']));
      expect(await screen.findByText('Song deleted.')).toBeInTheDocument();
    });

    // ⏸ VIDEO PARKED (Dec 2026): full videos are off until ad money pays for them.
    // Switch `it.skip` back to `it` when video returns.
    it.skip('lists the artist videos', async () => {
      await loadDashboard({ videos: [{ videoId: 'v-1', title: 'Live on 125th', playCount: 12, likes: 3 }] });
      const user = userEvent.setup();
      await user.click(tab('Music'));
      expect(await screen.findByText('Live on 125th')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /watch live on 125th/i })).toHaveAttribute('href', '/video/v-1');
    });
  });

  describe('Races', () => {
    it('shows the live race, where they stand, and a shelf waiting for its first win', async () => {
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(tab('Races'));
      expect(screen.getByTestId('live-race')).toBeInTheDocument();
      expect(screen.getByTestId('skyline')).toBeInTheDocument();
      const shelf = (await screen.findByRole('heading', { name: 'Your shelf is ready.' })).closest('section');
      expect(shelf).toHaveTextContent('Six awards are up for grabs');
      expect(shelf.querySelectorAll('.ar-shelf__row > li')).toHaveLength(6);
    });

    it('puts the latest win on the shelf and lists every win', async () => {
      await loadDashboard({
        awardSlots: [{ entity: 'artist', interval: 'weekly', count: 1, latestAwardId: 'aw-1', latestAwardDate: '2026-10-11' }],
        wins: { total: 1, wins: [{ awardId: 'aw-1', type: 'artist', interval: 'weekly', date: '2026-10-11', place: 'Harlem', genre: 'rap' }] },
      });
      const user = userEvent.setup();
      await user.click(tab('Races'));
      const shelf = (await screen.findByRole('heading', { name: '1 win.' })).closest('section');
      expect(shelf).toHaveTextContent('Your latest is Artist of the Week in Harlem.');
      expect(within(shelf).getByRole('link', { name: /^Artist of the Week: testartist.*Open the award card/ })).toHaveAttribute('href', '/award/aw-1');
      const list = shelf.querySelector('.ar-wins');
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
      expect(list).toHaveTextContent('Artist of the Week');
      expect(list).toHaveTextContent('Harlem Rap');
    });
  });

  describe('Profile', () => {
    it('saves one link at a time, sending the others as they are', async () => {
      let payload = null;
      let calls = 0;
      server.use(
        http.put(`${API}/v1/users/profile/:id`, async ({ request }) => {
          calls += 1;
          payload = await request.json();
          return HttpResponse.json({ message: 'ok' });
        }),
      );
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(tab('Profile'));
      await user.click(screen.getByRole('button', { name: 'Add Instagram' }));
      await user.type(screen.getByLabelText('Instagram'), 'https://instagram.com/newhandle');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByText('Instagram saved')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Change Instagram: newhandle' })).toBeInTheDocument();
      // no scheme typed: the dashboard adds https:// (the backend requires it)
      await user.click(screen.getByRole('button', { name: 'Add YouTube' }));
      await user.type(screen.getByLabelText('YouTube'), 'youtube.com/@me');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByText('YouTube saved')).toBeInTheDocument();
      expect(calls).toBe(2);
      expect(payload).toEqual({
        instagramUrl: 'https://instagram.com/newhandle',
        youtubeUrl: 'https://youtube.com/@me',
        tiktokUrl: '',
        twitterUrl: '',
        contactEmail: '',
      });
    });

    it('shows the server message when a link is rejected, and keeps it open to fix', async () => {
      server.use(
        http.put(`${API}/v1/users/profile/:id`, () =>
          HttpResponse.json({ error: 'Enter a valid email address' }, { status: 400 })),
      );
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(tab('Profile'));
      await user.click(screen.getByRole('button', { name: 'Add Contact email' }));
      await user.type(screen.getByLabelText('Contact email'), 'not-an-email');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
      expect(screen.getByLabelText('Contact email')).toHaveValue('not-an-email');
    });

    it.each([
      ['Edit name and bio', 'bio'],
      ['Change photo', 'photo'],
    ])('"%s" opens the edit profile wizard on that step', async (name, step) => {
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(tab('Profile'));
      await user.click(screen.getByRole('button', { name }));
      expect(screen.getByTestId('edit-profile-wizard')).toHaveAttribute('data-start', step);
    });

    it('generates and saves the agreement PDF', async () => {
      const { __mockPdf } = await import('jspdf');
      await loadDashboard();
      const user = userEvent.setup();
      await user.click(tab('Profile'));
      await user.click(screen.getByRole('button', { name: 'Download your agreement' }));
      expect(__mockPdf.save).toHaveBeenCalledTimes(1);
    });
  });

  describe('Settings — account', () => {
    it('opens the change-password wizard', async () => {
      await loadDashboard(undefined, '/artistDashboard#settings');
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /change password/i }));
      expect(screen.getByTestId('change-password-wizard')).toBeInTheDocument();
    });

    it('opens the delete-account wizard', async () => {
      await loadDashboard(undefined, '/artistDashboard#settings');
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /delete account/i }));
      expect(screen.getByTestId('delete-account-wizard')).toBeInTheDocument();
    });
  });
});

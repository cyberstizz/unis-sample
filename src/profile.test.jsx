// src/profile.test.jsx
//
// The listener's own page (Dec 2026 craft pass):
//   - Single consolidated fetch to /v1/users/profile-summary/{userId}
//   - Four tabs (src/listener/): Home, Votes, Invite, Profile; Settings is the
//     second side of Profile
//   - Supported-artist picker + pending change, both on Home
//   - PlayerContext uses requestPlay (not playMedia)
//
// Home, Votes, Your page and Settings render for real. The wizards, the
// artist picker and the Invite tab are mocked: we test Profile's wiring there.

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './test/mocks/server';
import { callTracker, fixtures } from './test/mocks/handlers';
import { renderWithProviders } from './test/utils';
import * as axiosModule from './components/axiosInstance';
import cacheService from './services/cacheService';

// ---------------------------------------------------------------------------
// MOCKS
// ---------------------------------------------------------------------------
vi.mock('./layout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}));

// ---- Hoisted spies ----
const {
  editWizardSpy,
  deleteWizardSpy,
  changePasswordSpy,
  artistPickerSpy,
  requestPlaySpy,
} = vi.hoisted(() => ({
  editWizardSpy:         vi.fn(),
  deleteWizardSpy:       vi.fn(),
  changePasswordSpy:     vi.fn(),
  artistPickerSpy:       vi.fn(),
  requestPlaySpy:        vi.fn(),
}));

vi.mock('./editProfileWizard', () => ({
  default: (props) => {
    editWizardSpy(props);
    return props.show ? (
      <div data-testid="edit-wizard">
        <button onClick={props.onClose}>edit-close</button>
        <button onClick={() => props.onSuccess && props.onSuccess()}>edit-success</button>
      </div>
    ) : null;
  },
}));

vi.mock('./deleteAccountWizard', () => ({
  default: (props) => {
    deleteWizardSpy(props);
    return props.show ? (
      <div data-testid="delete-wizard">
        <button onClick={props.onClose}>delete-close</button>
      </div>
    ) : null;
  },
}));

vi.mock('./changePasswordWizard', () => ({
  default: (props) => {
    changePasswordSpy(props);
    return props.show ? (
      <div data-testid="change-password-wizard">
        <button onClick={props.onClose}>cp-close</button>
      </div>
    ) : null;
  },
}));

vi.mock('./listener/ListenerInvite', () => ({
  default: (props) => <div data-testid="invite-tab" data-code={props.code} data-name={props.me.name} />,
}));

vi.mock('./SupportedArtistPicker', () => ({
  default: (props) => {
    artistPickerSpy(props);
    return props.show ? (
      <div data-testid="artist-picker" data-currentartistid={props.currentArtistId || 'null'}>
        <button onClick={props.onClose}>picker-close</button>
        <button onClick={() => props.onSuccess && props.onSuccess()}>picker-success</button>
      </div>
    ) : null;
  },
}));

vi.mock('./context/playercontext', async () => {
  const actual = await vi.importActual('./context/playercontext');
  const React = require('react');
  return {
    ...actual,
    PlayerContext: React.createContext({ requestPlay: requestPlaySpy }),
  };
});

// Import AFTER mocks
import Profile from './profile';

// ---------------------------------------------------------------------------
// CONSTANTS
// ---------------------------------------------------------------------------
const API = 'http://localhost:8080/api';
const LISTENER_ID = 'user-listener-001';
const ARTIST_ID = 'user-artist-001';
const PENDING_ARTIST_ID = 'user-artist-002';

// ---------------------------------------------------------------------------
// FIXTURES
// ---------------------------------------------------------------------------
const baseSummary = (overrides = {}) => ({
  profile: {
    userId: LISTENER_ID,
    username: 'charles',
    email: 'charles@unis.com',
    bio: null,
    photoUrl: null,
    score: 0,
    level: null,
    role: 'listener',
    supportedArtistId: null,
    instagramUrl: null,
    twitterUrl: null,
    tiktokUrl: null,
    jurisdiction: null,
    createdAt: '2026-03-15T15:35:02Z',
  },
  supportedArtist: null,
  pendingSupportedArtist: null,
  voteHistory: { totalCount: 0, recent: [] },
  referralCode: 'CHARLES-ABC12',
  settings: {
    emailNotifications: true,
    publicProfile: true,
    showVoteHistory: false,
  },
  ...overrides,
});

const supportedArtist = (overrides = {}) => ({
  userId: ARTIST_ID,
  username: 'Tony Fadd',
  photoUrl: '/uploads/tony.jpg',
  defaultSong: {
    songId: 'song-default-001',
    title: 'Featured Banger',
    fileUrl: '/uploads/banger.mp3',
    artworkUrl: '/uploads/banger.jpg',
    duration: 180,
  },
  ...overrides,
});

// ---------------------------------------------------------------------------
// apiCall LOGGER
// ---------------------------------------------------------------------------
let apiCallLog = [];
function setupApiCallLog() {
  apiCallLog = [];
  const original = axiosModule.apiCall;
  vi.spyOn(axiosModule, 'apiCall').mockImplementation(async (config) => {
    apiCallLog.push({ ...config, timestamp: Date.now() });
    return original(config);
  });
}
function callsTo(urlSubstring, method) {
  return apiCallLog.filter((c) => {
    const m = method ? (c.method || 'get').toLowerCase() === method.toLowerCase() : true;
    return m && c.url && c.url.includes(urlSubstring);
  });
}

// ---------------------------------------------------------------------------
// MSW HELPERS
// ---------------------------------------------------------------------------
function mockSummary(summary = baseSummary()) {
  server.use(
    http.get(`${API}/v1/users/profile-summary/:userId`, ({ params }) => {
      if (params.userId === LISTENER_ID) return HttpResponse.json(summary);
      return new HttpResponse(null, { status: 404 });
    })
  );
}

// The page has tabs (Home, Votes, Invite, Profile; Settings is a side of
// Profile). Pass a tab to open it through the URL hash, like /profile#settings.
async function renderAndWait(tab) {
  renderWithProviders(<Profile />, { as: 'listener', route: tab ? `/profile#${tab}` : '/profile' });
  await waitFor(
    () => {
      const stillLoading = !!screen.queryByText(/loading your page/i);
      const isError = !!screen.queryByText(/your page didn’t load/i);
      const guestMsg = !!screen.queryByText(/please sign in/i);
      const hasH1 = !!document.querySelector('h1');
      if (stillLoading) throw new Error('still loading');
      if (guestMsg) throw new Error('still guest');
      if (!hasH1 && !isError) throw new Error('not yet rendered');
    },
    { timeout: 5000 }
  );
}

// ---------------------------------------------------------------------------
// LIFECYCLE
// ---------------------------------------------------------------------------
beforeEach(() => {
  cacheService.clearAll();
  callTracker.reset();
  requestPlaySpy.mockReset();
  editWizardSpy.mockReset();
  deleteWizardSpy.mockReset();
  changePasswordSpy.mockReset();
  artistPickerSpy.mockReset();
  setupApiCallLog();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ===========================================================================
// AUTH GATING
// ===========================================================================
describe('Profile — auth gating', () => {
  it('shows the sign-in prompt for guests (expired/absent session)', async () => {
    renderWithProviders(<Profile />, { as: 'guest' });
    await waitFor(() => {
      // Copy changed from "Please log in." to a fuller prompt, now backed by
      // the AuthGateSheet instead of a bare div.
      expect(screen.getByText(/please sign in to view your profile/i)).toBeInTheDocument();
    });
  });

  it('does not call profile-summary when user is null', async () => {
    renderWithProviders(<Profile />, { as: 'guest' });
    await new Promise((r) => setTimeout(r, 50));
    expect(callsTo('/v1/users/profile-summary/')).toHaveLength(0);
  });
});

// ===========================================================================
// LOADING / ERROR / RETRY
// ===========================================================================
describe('Profile — loading state', () => {
  it('shows "Loading your page..." while the summary fetch is in-flight', async () => {
    let resolveFn;
    const pending = new Promise((r) => { resolveFn = r; });
    server.use(
      http.get(`${API}/v1/users/profile-summary/:userId`, async () => {
        await pending;
        return HttpResponse.json(baseSummary());
      })
    );
    renderWithProviders(<Profile />, { as: 'listener' });
    expect(await screen.findByText(/loading your page/i)).toBeInTheDocument();
    resolveFn();
    await waitFor(() => {
      expect(screen.queryByText(/loading your page/i)).not.toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { level: 1, name: 'charles' })).toBeInTheDocument();
  });
});

describe('Profile — core fetch error', () => {
  it('shows the error state with a Try again button when the summary fetch fails', async () => {
    server.use(
      http.get(`${API}/v1/users/profile-summary/:userId`, () =>
        new HttpResponse(null, { status: 500 })
      )
    );
    renderWithProviders(<Profile />, { as: 'listener' });
    expect(await screen.findByText(/your page didn’t load/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('Try again re-fires the summary fetch', async () => {
    let callCount = 0;
    server.use(
      http.get(`${API}/v1/users/profile-summary/:userId`, () => {
        callCount++;
        if (callCount === 1) return new HttpResponse(null, { status: 500 });
        return HttpResponse.json(baseSummary());
      })
    );
    renderWithProviders(<Profile />, { as: 'listener' });
    await screen.findByText(/your page didn’t load/i);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => {
      expect(document.querySelector('h1')).not.toBeNull();
    });
    expect(callCount).toBeGreaterThanOrEqual(2);
  });
});

// ===========================================================================
// SINGLE-FETCH BEHAVIOR (replaces old "parallel fetch" assertions)
// ===========================================================================
describe('Profile — fetches profile-summary in a single call', () => {
  it('hits exactly one summary endpoint on mount', async () => {
    mockSummary();
    await renderAndWait();
    expect(callsTo('/v1/users/profile-summary/').length).toBe(1);
  });

  it('does not call the legacy /v1/users/profile/{id} endpoint', async () => {
    mockSummary();
    await renderAndWait();
    // Profile.jsx should never hit /v1/users/profile/{id} directly anymore
    expect(callsTo(`/v1/users/profile/${LISTENER_ID}`)).toHaveLength(0);
  });

  it('leaves the vote record to the Votes tab', async () => {
    mockSummary();
    await renderAndWait();
    expect(callsTo('/v1/vote/history')).toHaveLength(0);
    expect(callsTo('/v1/vote/record')).toHaveLength(0);
  });
});

// ===========================================================================
// PROFILE DATA RENDER
// ===========================================================================
describe('Profile — profile data render', () => {
  it('renders the username as h1', async () => {
    mockSummary(baseSummary({ profile: { ...baseSummary().profile, username: 'CharlesUnis' } }));
    await renderAndWait();
    expect(document.querySelector('h1').textContent).toBe('CharlesUnis');
  });

  it('renders the bio when present', async () => {
    mockSummary(baseSummary({ profile: { ...baseSummary().profile, bio: 'Harlem rap fan' } }));
    await renderAndWait('profile');
    expect(screen.getByText('Harlem rap fan')).toBeInTheDocument();
  });

  it('asks for a bio when there is none', async () => {
    mockSummary();
    await renderAndWait('profile');
    expect(screen.getByText('Say who you are in a line or two.')).toBeInTheDocument();
  });

  it('renders an initial-letter placeholder when photoUrl is null', async () => {
    mockSummary(baseSummary({ profile: { ...baseSummary().profile, username: 'CharlesUnis', photoUrl: null } }));
    await renderAndWait();
    const avatar = document.querySelector('.ad-head__avatar');
    expect(avatar.querySelector('img')).toBeNull();
    expect(avatar.textContent).toBe('C');
  });

  it('renders the photo when photoUrl is present', async () => {
    mockSummary(baseSummary({ profile: { ...baseSummary().profile, photoUrl: 'https://cdn.test/me.jpg' } }));
    await renderAndWait();
    const img = document.querySelector('.ad-head__avatar img');
    expect(img).not.toBeNull();
    expect(img.src).toContain('me.jpg');
  });
});

// ===========================================================================
// SCORE, LEVEL, VOTES
// ===========================================================================
describe('Profile — score, level and votes', () => {
  it('shows the score and how far the next level is', async () => {
    mockSummary(baseSummary({ profile: { ...baseSummary().profile, score: 120, level: 'gold' } }));
    await renderAndWait();
    expect(screen.getByRole('heading', { name: '380 points to Platinum.' })).toBeInTheDocument();
    expect(screen.getByText('You have 120.')).toBeInTheDocument();
  });

  it('says so at the top level', async () => {
    mockSummary(baseSummary({ profile: { ...baseSummary().profile, score: 1250, level: 'diamond' } }));
    await renderAndWait();
    expect(screen.getByRole('heading', { name: 'You’re Diamond.' })).toBeInTheDocument();
    expect(screen.getByText('The top, with 1,250 points.')).toBeInTheDocument();
  });

  it('falls back to 0 when score is missing', async () => {
    mockSummary(baseSummary({ profile: { ...baseSummary().profile, score: undefined } }));
    await renderAndWait();
    expect(screen.getByText('You have 0.')).toBeInTheDocument();
  });

  it('renders level when set', async () => {
    mockSummary(baseSummary({ profile: { ...baseSummary().profile, level: 'Gold' } }));
    await renderAndWait();
    expect(document.querySelector('.ad-head__facts')).toHaveTextContent('Gold');
  });

  it('falls back to "Silver" when level is null', async () => {
    mockSummary();
    await renderAndWait();
    expect(document.querySelector('.ad-head__facts')).toHaveTextContent('Silver');
  });

  it('shows the vote count from voteHistory.totalCount on Your page', async () => {
    mockSummary(baseSummary({ voteHistory: { totalCount: 7, recent: [] } }));
    await renderAndWait('profile');
    expect(document.querySelector('.lx-poster__facts')).toHaveTextContent('7 votes');
  });
});

// ===========================================================================
// SUPPORTED ARTIST HERO
// ===========================================================================
describe('Profile — supported artist hero', () => {
  it('renders the artist when supportedArtist is present', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    expect(screen.getByRole('heading', { name: 'You’re with Tony Fadd.' })).toBeInTheDocument();
  });

  it('says what backing them does', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    expect(document.querySelector('.lx-back__me')).toHaveTextContent('15% of your monthly share goes to them');
  });

  it('uses the ARTIST photo behind it (not the song artwork)', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    // Artist photo takes precedence over song artwork
    expect(document.querySelector('.lx-back__photo').src).toContain('tony.jpg');
  });

  it('falls back to song artwork only when artist has no photo', async () => {
    mockSummary(baseSummary({
      supportedArtist: supportedArtist({ photoUrl: null }),
    }));
    await renderAndWait();
    expect(document.querySelector('.lx-back__photo').src).toContain('banger.jpg');
  });

  it('renders the empty-state hero when no supported artist', async () => {
    mockSummary();
    await renderAndWait();
    expect(screen.getByRole('heading', { name: 'Who are you riding with?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /choose an artist/i })).toBeInTheDocument();
  });

  it('hides the play button when supported artist has no defaultSong', async () => {
    mockSummary(baseSummary({
      supportedArtist: supportedArtist({ defaultSong: null }),
    }));
    await renderAndWait();
    expect(screen.getByRole('button', { name: 'Change artist' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^play/i })).not.toBeInTheDocument();
  });
});

// ===========================================================================
// PLAY DEFAULT SONG
// ===========================================================================
describe('Profile — playDefaultSong', () => {
  it('clicking play calls requestPlay with the song details', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Play Featured Banger' }));
    await waitFor(() => expect(requestPlaySpy).toHaveBeenCalled());
    const [media] = requestPlaySpy.mock.calls[0];
    expect(media.type).toBe('song');
    expect(media.title).toBe('Featured Banger');
    expect(media.artist).toBe('Tony Fadd');
    expect(media.artistId).toBe(ARTIST_ID);
  });

  it('does not POST /play itself (the Player counts plays)', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Play Featured Banger' }));
    await waitFor(() => expect(requestPlaySpy).toHaveBeenCalled());
    expect(callsTo('/v1/media/song/song-default-001/play', 'post')).toHaveLength(0);
  });
});

// ===========================================================================
// PENDING SUPPORTED-ARTIST BANNER
// ===========================================================================
describe('Profile — pending supported-artist banner', () => {
  const pending = {
    userId: PENDING_ARTIST_ID,
    username: 'Stizz',
    photoUrl: '/uploads/stizz.jpg',
    effectiveDate: '2026-07-01T00:00:00',
  };

  it('renders the banner when pendingSupportedArtist is present', async () => {
    mockSummary(baseSummary({
      supportedArtist: supportedArtist(),
      pendingSupportedArtist: pending,
    }));
    await renderAndWait();
    expect(screen.getByText(/switching to/i)).toHaveTextContent('Switching to Stizz on July 1.');
  });

  it('does NOT render the banner when pendingSupportedArtist is null', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    expect(screen.queryByText(/switching to/i)).not.toBeInTheDocument();
  });

  it('clicking Cancel calls the cancel-pending endpoint', async () => {
    mockSummary(baseSummary({
      supportedArtist: supportedArtist(),
      pendingSupportedArtist: pending,
    }));
    server.use(
      http.delete(`${API}/v1/users/:userId/supported-artist/pending`, () =>
        HttpResponse.json({ status: 'cancelled' })
      )
    );
    await renderAndWait();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    await waitFor(() => {
      const cancelCall = callsTo('/supported-artist/pending', 'delete')[0];
      expect(cancelCall).toBeTruthy();
      expect(cancelCall.url).toContain(LISTENER_ID);
    });
  });

  it('reloads the summary after cancel', async () => {
    mockSummary(baseSummary({
      supportedArtist: supportedArtist(),
      pendingSupportedArtist: pending,
    }));
    server.use(
      http.delete(`${API}/v1/users/:userId/supported-artist/pending`, () =>
        HttpResponse.json({ status: 'cancelled' })
      )
    );
    await renderAndWait();
    const beforeCalls = callsTo('/v1/users/profile-summary/').length;
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    await waitFor(() => {
      expect(callsTo('/v1/users/profile-summary/').length).toBeGreaterThan(beforeCalls);
    });
  });
});

// ===========================================================================
// SUPPORTED-ARTIST PICKER INTEGRATION
// ===========================================================================
describe('Profile — supported-artist picker', () => {
  it('renders the picker hidden by default', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    expect(screen.queryByTestId('artist-picker')).not.toBeInTheDocument();
  });

  it('"Change artist" button opens the picker with currentArtistId set', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Change artist' }));
    const picker = screen.getByTestId('artist-picker');
    expect(picker).toBeInTheDocument();
    expect(picker.dataset.currentartistid).toBe(ARTIST_ID);
  });

  it('"Choose an artist" button opens the picker with no current artist', async () => {
    mockSummary();
    await renderAndWait();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /choose an artist/i }));
    const picker = screen.getByTestId('artist-picker');
    expect(picker).toBeInTheDocument();
    expect(picker.dataset.currentartistid).toBe('null');
  });

  it('picker onSuccess reloads the summary', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    const beforeCalls = callsTo('/v1/users/profile-summary/').length;
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Change artist' }));
    await user.click(screen.getByRole('button', { name: /picker-success/i }));
    await waitFor(() => {
      expect(callsTo('/v1/users/profile-summary/').length).toBeGreaterThan(beforeCalls);
    });
  });

  it('picker onClose hides the picker', async () => {
    mockSummary(baseSummary({ supportedArtist: supportedArtist() }));
    await renderAndWait();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Change artist' }));
    await user.click(screen.getByRole('button', { name: /picker-close/i }));
    expect(screen.queryByTestId('artist-picker')).not.toBeInTheDocument();
  });
});

// ===========================================================================
// THE OTHER TABS
// ===========================================================================
describe('Profile — what each tab gets', () => {
  it('passes the referral code and name to Invite', async () => {
    mockSummary();
    await renderAndWait('invite');
    const invite = screen.getByTestId('invite-tab');
    expect(invite.dataset.code).toBe('CHARLES-ABC12');
    expect(invite.dataset.name).toBe('charles');
  });

  it('Votes shows every pick, the winners counted', async () => {
    mockSummary();
    server.use(
      http.get(`${API}/v1/vote/record`, () => HttpResponse.json({
        cast: 2,
        won: 1,
        picks: [
          { voteId: 'v1', targetType: 'artist', targetId: 'a1', name: 'Lenox Kid', interval: 'Daily', place: 'Harlem', date: '2026-12-02', won: true },
          { voteId: 'v2', targetType: 'song', targetId: 's1', name: 'Late', interval: 'Weekly', place: 'Harlem', date: '2026-12-01', won: false },
        ],
      })),
      http.get(`${API}/v1/vote/ballot`, () => HttpResponse.json([])),
    );
    await renderAndWait('votes');
    expect(await screen.findByRole('heading', { name: 'You’ve called a winner.' })).toBeInTheDocument();
    const picks = screen.getByRole('heading', { name: 'Your picks' }).closest('section');
    const rows = within(picks).getAllByRole('link');
    expect(rows[0]).toHaveAttribute('href', '/artist/a1');
    expect(rows[0]).toHaveTextContent('Artist of the day, Harlem');
    expect(rows[0]).toHaveTextContent('Won');
    expect(rows[1]).toHaveAttribute('href', '/song/s1');
    expect(rows[1]).not.toHaveTextContent('Won');
  });

  it('Settings shows how each one is set', async () => {
    mockSummary();
    await renderAndWait('settings');
    expect(screen.getByRole('switch', { name: 'The Sunday email' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Your photos' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Your votes' })).not.toBeChecked();
    // Never changed by this user: the server default, on.
    expect(screen.getByRole('switch', { name: 'Your top four' })).toBeChecked();
  });

  it('flipping a setting saves just that one', async () => {
    mockSummary();
    let saved = null;
    server.use(http.patch(`${API}/v1/users/:userId/preferences`, async ({ request, params }) => {
      saved = { userId: params.userId, body: await request.json() };
      return HttpResponse.json({});
    }));
    await renderAndWait('settings');
    const user = userEvent.setup();
    await user.click(screen.getByRole('switch', { name: 'Your votes' }));
    await waitFor(() => expect(saved).toEqual({ userId: LISTENER_ID, body: { showVoteHistory: true } }));
    expect(screen.getByRole('switch', { name: 'Your votes' })).toBeChecked();
  });

  it('a setting that fails to save goes back', async () => {
    mockSummary();
    server.use(http.patch(`${API}/v1/users/:userId/preferences`, () => new HttpResponse(null, { status: 500 })));
    await renderAndWait('settings');
    const user = userEvent.setup();
    await user.click(screen.getByRole('switch', { name: 'Your votes' }));
    await waitFor(() => expect(callsTo('/preferences', 'patch')).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Your votes' })).not.toBeChecked());
  });

  it('Your page saves one link at a time, sending the others as they are', async () => {
    mockSummary(baseSummary({ profile: { ...baseSummary().profile, tiktokUrl: 'https://tiktok.com/@charles' } }));
    let payload = null;
    server.use(http.put(`${API}/v1/users/profile/:userId`, async ({ request }) => {
      payload = await request.json();
      return HttpResponse.json({});
    }));
    await renderAndWait('profile');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Add Instagram' }));
    await user.type(screen.getByLabelText('Instagram'), 'instagram.com/charles');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: 'Change Instagram: charles' })).toBeInTheDocument();
    expect(payload).toEqual({
      instagramUrl: 'https://instagram.com/charles',
      tiktokUrl: 'https://tiktok.com/@charles',
      twitterUrl: '',
      youtubeUrl: '',
      contactEmail: '',
    });
  });
});

// ===========================================================================
// TABS
// ===========================================================================
describe('Profile — tabs', () => {
  it('shows Home, Votes, Invite and Profile tabs, with Home open', async () => {
    mockSummary();
    await renderAndWait();
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Home', 'Votes', 'Invite', 'Profile']);
    expect(screen.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true');
  });

  it('opens a tab on click', async () => {
    mockSummary();
    await renderAndWait();
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Invite' }));
    expect(screen.getByTestId('invite-tab')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Invite' })).toHaveAttribute('aria-selected', 'true');
  });

  it.each([
    ['activity', 'Votes'],
    ['earn', 'Invite'],
  ])('the old #%s link still opens %s', async (hash, name) => {
    mockSummary();
    await renderAndWait(hash);
    expect(screen.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
  });

  it('Settings is the second side of Profile, with the theme and release alerts', async () => {
    mockSummary();
    await renderAndWait('profile');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Your color' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'New music in Unis' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'New music by email' })).toBeInTheDocument();
  });
});

// ===========================================================================
// WIZARDS
// ===========================================================================
describe('Profile — Edit Profile wizard', () => {
  it.each([
    ['Edit name and bio', 'bio'],
    ['Add a photo', 'photo'],
  ])('"%s" opens it on that step', async (name, step) => {
    mockSummary();
    await renderAndWait('profile');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name }));
    expect(screen.getByTestId('edit-wizard')).toBeInTheDocument();
    expect(editWizardSpy.mock.calls.at(-1)[0].startOn).toBe(step);
  });

  it('receives the profile as userProfile prop', async () => {
    mockSummary();
    await renderAndWait('profile');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Edit name and bio' }));
    const lastCall = editWizardSpy.mock.calls[editWizardSpy.mock.calls.length - 1][0];
    expect(lastCall.userProfile.username).toBe('charles');
  });

  it('onSuccess reloads the summary', async () => {
    mockSummary();
    await renderAndWait('profile');
    const beforeCalls = callsTo('/v1/users/profile-summary/').length;
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Edit name and bio' }));
    await user.click(screen.getByRole('button', { name: /edit-success/i }));
    await waitFor(() => {
      expect(callsTo('/v1/users/profile-summary/').length).toBeGreaterThan(beforeCalls);
    });
  });

  it('onClose hides the wizard', async () => {
    mockSummary();
    await renderAndWait('profile');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Edit name and bio' }));
    await user.click(screen.getByRole('button', { name: /edit-close/i }));
    expect(screen.queryByTestId('edit-wizard')).not.toBeInTheDocument();
  });
});

describe('Profile — Delete Account wizard', () => {
  it('opens on click', async () => {
    mockSummary();
    await renderAndWait('settings');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /delete account/i }));
    expect(screen.getByTestId('delete-wizard')).toBeInTheDocument();
  });
});

describe('Profile — Change Password wizard', () => {
  it('opens on click', async () => {
    mockSummary();
    await renderAndWait('settings');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /change password/i }));
    expect(screen.getByTestId('change-password-wizard')).toBeInTheDocument();
  });
});
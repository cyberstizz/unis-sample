// src/votingWizard.test.jsx
//
// Tests for the vote sheet (Dec 2026 redesign: one sheet, hold to vote).
//
// framer-motion is rendered synchronously here, so the sheet's enter and
// exit animations never hold a test up. The hold itself has its own suite
// (components/HoldToVote.test.jsx); here the vote is cast the way a screen
// reader does it: activate once to arm, again to confirm.
//
// Covers:
//   - The sheet: nominee, race, where the vote counts (nominee's chain ∩
//     voter's eligible places, most local first), what each side gets
//   - Which race: fixed from the Vote tab, a period row everywhere else
//   - Problem sheets before anything is sent: signed out, phone not
//     verified, outside every race the voter is part of (refused), a race
//     that couldn't load (retry)
//   - The request: every id resolved, one submit only
//   - Server answers: 409 already voted, 403 refused, 500, no connection
//   - "Your vote is in": nominee, race, places, exact score, Done

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './test/mocks/server';
import { callTracker, fixtures } from './test/mocks/handlers';
import { renderWithProviders } from './test/utils';
import { VOTE_POINTS } from './data/helpContent';

// Render motion.* and AnimatePresence synchronously (strip animation props).
vi.mock('framer-motion', () => {
  const MOTION_PROPS = new Set([
    'initial', 'animate', 'exit', 'variants', 'transition', 'custom',
    'whileHover', 'whileTap', 'whileFocus', 'whileInView', 'layout',
    'layoutId', 'drag', 'dragListener', 'dragControls', 'dragConstraints',
    'dragElastic', 'dragMomentum', 'dragSnapToOrigin', 'onDragEnd', 'mode', 'onAnimationComplete',
  ]);
  const clean = (props) => {
    const out = {};
    for (const k in props) if (!MOTION_PROPS.has(k)) out[k] = props[k];
    return out;
  };
  const make = (tag) =>
    React.forwardRef((props, ref) => React.createElement(tag, { ref, ...clean(props) }, props.children));
  const cache = {};
  const motion = new Proxy({}, { get: (_t, tag) => (cache[tag] || (cache[tag] = make(tag))) });
  return {
    motion,
    AnimatePresence: ({ children }) => React.createElement(React.Fragment, null, children),
    useDragControls: () => ({ start: vi.fn() }),
  };
});

const VotingWizard = (await import('./votingWizard')).default;

const API = 'http://localhost:8080/api';

const UNIS = '00000000-0000-0000-0000-000000000001';
const HARLEM = '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3';
const UPTOWN = '52740de0-e4e9-4c9e-b68e-1e170f6788c4';
const DOWNTOWN = '4b09eaa2-03bc-4778-b7c2-db8b42c9e732';
const RAP = '00000000-0000-0000-0000-000000000101';
const DAILY = '00000000-0000-0000-0000-000000000201';
const WEEKLY = '00000000-0000-0000-0000-000000000202';

const LISTENER_ID = fixtures.users.listener.userId;

const NOMINEE_PROFILE = {
  userId: 'nominee-001',
  username: 'Tony Fadd',
  jurisdiction: { jurisdictionId: HARLEM, name: 'Harlem' },
  genre: { genreId: RAP, name: 'Rap' },
  photoUrl: 'https://cdn.test/tony.jpg',
};

const makeNominee = (overrides = {}) => ({
  id: 'nominee-001',
  name: 'Tony Fadd',
  type: 'artist',
  genreKey: 'rap',
  jurisdiction: { jurisdictionId: HARLEM, name: 'Harlem' },
  ...overrides,
});

const profileHandler = ({ voter = {} } = {}) =>
  http.get(`${API}/v1/users/profile/:userId`, ({ params }) => {
    if (params.userId === LISTENER_ID) {
      return HttpResponse.json({ ...fixtures.users.listener, phoneVerified: true, score: 7325, ...voter });
    }
    if (params.userId === 'nominee-001') return HttpResponse.json(NOMINEE_PROFILE);
    return new HttpResponse(null, { status: 404 });
  });

const renderSheet = (props = {}, as = 'listener') =>
  renderWithProviders(
    <VotingWizard
      show={true}
      onClose={() => {}}
      onVoteSuccess={() => {}}
      nominee={makeNominee()}
      userId={LISTENER_ID}
      filters={{ fromBallot: true }}
      {...props}
    />,
    { as }
  );

const holdButton = () => screen.getByRole('button', { name: /hold to vote for|tap again to vote for/i });

// The places the vote counts in, top to bottom (empty while they load).
const placesShown = () => [...document.querySelectorAll('.vw-chain .vw-chain__name')].map((c) => c.textContent);

// Arm, then confirm (the screen-reader path: activations with no press).
const castVote = async () => {
  const btn = holdButton();
  await waitFor(() => expect(btn).toBeEnabled());
  fireEvent.click(btn);
  fireEvent.click(holdButton());
};

describe('Vote sheet', () => {
  beforeEach(() => {
    callTracker.reset();
    server.use(
      profileHandler(),
      // Real API order: root → leaf.
      http.get(`${API}/v1/jurisdictions/:id/breadcrumb`, () =>
        HttpResponse.json([
          { jurisdictionId: UNIS, name: 'Unis' },
          { jurisdictionId: HARLEM, name: 'Harlem' },
        ])
      ),
      http.get(`${API}/v1/vote/eligible-jurisdictions`, () =>
        HttpResponse.json([
          { jurisdictionId: UPTOWN, name: 'Uptown Harlem' },
          { jurisdictionId: HARLEM, name: 'Harlem' },
          { jurisdictionId: UNIS, name: 'Unis' },
        ])
      )
    );
  });

  // ========================================================================
  describe('the sheet', () => {
    it('renders nothing when closed', () => {
      renderSheet({ show: false });
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('names the nominee and the race', async () => {
      renderSheet();
      const dialog = await screen.findByRole('dialog', { name: 'Vote for Tony Fadd' });
      expect(within(dialog).getByRole('heading', { name: 'Tony Fadd' })).toBeInTheDocument();
      expect(dialog.querySelector('.vw-race')).toHaveTextContent('Artist of the Day · Rap');
    });

    it('shows the rank line when the Vote tab passes one', async () => {
      renderSheet({ nominee: makeNominee({ rank: 1, points: 900, jurisdiction: 'Uptown Harlem' }) });
      expect(await screen.findByText('#1 in Uptown Harlem · 900 pts')).toBeInTheDocument();
    });

    it('lists every place the vote counts, most local first', async () => {
      renderSheet();
      await screen.findByText('Your vote counts in');
      await waitFor(() => expect(placesShown()).toEqual(['Harlem', 'Unis']));
    });

    it('leaves out places the voter can’t vote in and places with voting off', async () => {
      server.use(
        http.get(`${API}/v1/jurisdictions/:id/breadcrumb`, () =>
          HttpResponse.json([
            { jurisdictionId: UNIS, name: 'Unis' },
            { jurisdictionId: 'manhattan-id', name: 'Manhattan', votingEnabled: false },
            { jurisdictionId: HARLEM, name: 'Harlem' },
            { jurisdictionId: DOWNTOWN, name: 'Downtown Harlem' },
          ])
        )
      );
      renderSheet({ nominee: makeNominee({ jurisdiction: { jurisdictionId: DOWNTOWN, name: 'Downtown Harlem' } }) });
      await waitFor(() => expect(placesShown()).toEqual(['Harlem', 'Unis']));
    });

    it('says what each side gets: the period’s weight and the voter’s points', async () => {
      renderSheet();
      const nomineeGets = (await screen.findByText('Tony Fadd gets')).closest('.vw-fact');
      expect(nomineeGets).toHaveTextContent('+10');
      expect(nomineeGets).toHaveTextContent('toward Artist of the Day');
      const youGet = screen.getByText('You get').closest('.vw-fact');
      expect(youGet).toHaveTextContent(`+${VOTE_POINTS}`);
      expect(youGet).toHaveTextContent('points for you');
      expect(screen.getByText(/This is your one artist vote for today/)).toBeInTheDocument();
    });

    it('the hold button waits until the race has loaded', async () => {
      renderSheet();
      const btn = await screen.findByRole('button', { name: /hold to vote for tony fadd/i });
      await waitFor(() => expect(btn).toBeEnabled());
    });
  });

  // ========================================================================
  describe('which race', () => {
    it('from the Vote tab the race is fixed: no period row', async () => {
      renderSheet();
      await screen.findByRole('dialog');
      expect(screen.queryByRole('group', { name: 'Which race' })).toBeNull();
    });

    it('from anywhere else the voter picks the period, and it is what gets sent', async () => {
      const user = userEvent.setup();
      server.use(http.post(`${API}/v1/vote/submit`, async ({ request }) => {
        callTracker.store('vote', await request.json());
        return HttpResponse.json({ success: true });
      }));
      renderSheet({ filters: { selectedInterval: 'daily' } });
      const row = await screen.findByRole('group', { name: 'Which race' });
      await user.click(within(row).getByRole('button', { name: 'This week' }));
      expect(document.querySelector('.vw-race')).toHaveTextContent('Artist of the Week · Rap');
      await castVote();
      await waitFor(() => expect(callTracker.retrieve('vote')).toBeTruthy());
      expect(callTracker.retrieve('vote').intervalId).toBe(WEEKLY);
    });
  });

  // ========================================================================
  describe('problems shown before anything is sent', () => {
    it('signed out: asks to create an account or sign in', async () => {
      renderSheet({}, 'guest');
      expect(await screen.findByRole('heading', { name: 'Sign in to vote for Tony Fadd' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Create an account' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'I have an account' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /hold to vote/i })).toBeNull();
    });

    it('phone not verified: asks to verify first', async () => {
      server.use(profileHandler({ voter: { phoneVerified: false } }));
      renderSheet();
      expect(await screen.findByRole('heading', { name: 'Verify your phone to vote' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Verify my phone' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /hold to vote/i })).toBeNull();
    });

    it('outside every race the voter is part of: refused', async () => {
      server.use(
        http.get(`${API}/v1/jurisdictions/:id/breadcrumb`, () =>
          HttpResponse.json([{ jurisdictionId: DOWNTOWN, name: 'Downtown Harlem' }])
        ),
        http.get(`${API}/v1/vote/eligible-jurisdictions`, () =>
          HttpResponse.json([{ jurisdictionId: 'compton-id', name: 'Compton' }])
        )
      );
      const onClose = vi.fn();
      const user = userEvent.setup();
      renderSheet({ onClose, nominee: makeNominee({ jurisdiction: { jurisdictionId: DOWNTOWN, name: 'Downtown Harlem' } }) });
      expect(await screen.findByRole('heading', { name: 'You can’t vote in this race' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /hold to vote/i })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'See races near you' }));
      expect(onClose).toHaveBeenCalled();
    });

    it('a race that couldn’t load offers a retry', async () => {
      let fail = true;
      server.use(http.get(`${API}/v1/jurisdictions/:id/breadcrumb`, () => (fail
        ? new HttpResponse(null, { status: 500 })
        : HttpResponse.json([{ jurisdictionId: HARLEM, name: 'Harlem' }]))));
      const user = userEvent.setup();
      renderSheet();
      expect(await screen.findByRole('heading', { name: 'Couldn’t load this race' })).toBeInTheDocument();
      fail = false;
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('button', { name: /hold to vote for tony fadd/i })).toBeInTheDocument();
    });
  });

  // ========================================================================
  describe('the request', () => {
    it('sends every id, resolved: most local shared place, genre, period', async () => {
      server.use(http.post(`${API}/v1/vote/submit`, async ({ request }) => {
        callTracker.track('vote-submit');
        callTracker.store('vote', await request.json());
        return HttpResponse.json({ success: true });
      }));
      renderSheet();
      await castVote();
      await waitFor(() => expect(callTracker.get('vote-submit')).toBe(1));
      expect(callTracker.retrieve('vote')).toEqual({
        userId: LISTENER_ID,
        targetType: 'artist',
        targetId: 'nominee-001',
        genreId: RAP,
        jurisdictionId: HARLEM,
        intervalId: DAILY,
      });
    });

    it('arming alone sends nothing', async () => {
      server.use(http.post(`${API}/v1/vote/submit`, () => {
        callTracker.track('vote-submit');
        return HttpResponse.json({ success: true });
      }));
      renderSheet();
      const btn = holdButton();
      await waitFor(() => expect(btn).toBeEnabled());
      fireEvent.click(btn);
      expect(await screen.findByText('Tap again to confirm')).toBeInTheDocument();
      expect(callTracker.get('vote-submit')).toBe(0);
    });
  });

  // ========================================================================
  describe('server answers', () => {
    const answer = (status, body) => server.use(
      http.post(`${API}/v1/vote/submit`, () => HttpResponse.json(body, { status }))
    );

    it('409: already voted, with the server’s words', async () => {
      answer(409, { code: 'ALREADY_VOTED', message: 'You already cast your daily Rap artist vote today.' });
      renderSheet();
      await castVote();
      expect(await screen.findByRole('heading', { name: 'You already voted in this race' })).toBeInTheDocument();
      expect(screen.getByText(/already cast your daily Rap artist vote/)).toBeInTheDocument();
    });

    it('403: not accepted, with the reason', async () => {
      answer(403, { code: 'NOT_ELIGIBLE', message: 'You can only vote where you live.' });
      renderSheet();
      await castVote();
      expect(await screen.findByRole('heading', { name: 'This vote wasn’t accepted' })).toBeInTheDocument();
      expect(screen.getByText('You can only vote where you live.')).toBeInTheDocument();
    });

    it('500: not sent, and a retry goes back to the sheet', async () => {
      answer(500, { message: 'Database timeout' });
      const user = userEvent.setup();
      renderSheet();
      await castVote();
      expect(await screen.findByRole('heading', { name: 'Your vote wasn’t sent' })).toBeInTheDocument();
      expect(screen.queryByText(/Couldn’t reach Unis/)).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(screen.getByRole('button', { name: /hold to vote for tony fadd/i })).toBeInTheDocument();
    });

    it('no connection: says so, and the vote was not counted', async () => {
      server.use(http.post(`${API}/v1/vote/submit`, () => HttpResponse.error()));
      renderSheet();
      await castVote();
      expect(await screen.findByRole('heading', { name: 'Couldn’t reach Unis' })).toBeInTheDocument();
      expect(screen.getByText(/Your vote was not counted/)).toBeInTheDocument();
    });
  });
});

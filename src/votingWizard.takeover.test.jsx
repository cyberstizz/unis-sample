// src/votingWizard.takeover.test.jsx
//
// "Your vote is in" (Dec 2026 redesign): a real vote driven to success, then
// the full-screen done view — nominee, race, places, the EXACT score after
// the vote, Share and Done. framer-motion renders synchronously here.

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './test/mocks/server';
import { callTracker, fixtures } from './test/mocks/handlers';
import { renderWithProviders } from './test/utils';

const API = 'http://localhost:8080/api';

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

const HARLEM = '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3';
const UPTOWN = '52740de0-e4e9-4c9e-b68e-1e170f6788c4';

const makeNominee = () => ({
  id: 'nominee-001',
  name: 'Tony Fadd',
  type: 'artist',
  genreKey: 'rap',
  jurisdiction: { jurisdictionId: UPTOWN, name: 'Uptown Harlem' },
});

describe('Vote sheet — your vote is in', () => {
  beforeEach(() => {
    callTracker.reset();
    server.use(
      http.get(`${API}/v1/jurisdictions/:id/breadcrumb`, () =>
        HttpResponse.json([
          { jurisdictionId: HARLEM, name: 'Harlem' },
          { jurisdictionId: UPTOWN, name: 'Uptown Harlem' },
        ])
      ),
      http.get(`${API}/v1/vote/eligible-jurisdictions`, () =>
        HttpResponse.json([
          { jurisdictionId: UPTOWN, name: 'Uptown Harlem' },
          { jurisdictionId: HARLEM, name: 'Harlem' },
        ])
      ),
      // A phone-verified listener with a real score: 7,325 → 7,327.
      http.get(`${API}/v1/users/profile/:userId`, () =>
        HttpResponse.json({ ...fixtures.users.listener, phoneVerified: true, score: 7325 })
      ),
      http.post(`${API}/v1/vote/submit`, () => HttpResponse.json({ success: true })),
    );
  });

  const voteAndWait = async (props = {}) => {
    renderWithProviders(
      <VotingWizard
        show={true}
        onClose={() => {}}
        onVoteSuccess={() => {}}
        nominee={makeNominee()}
        userId="user-listener-001"
        filters={{ selectedType: 'artist', selectedInterval: 'weekly', fromBallot: true }}
        {...props}
      />,
      { as: 'listener' }
    );
    const hold = await screen.findByRole('button', { name: /hold to vote for tony fadd/i });
    await waitFor(() => expect(hold).toBeEnabled());
    fireEvent.click(hold);
    fireEvent.click(screen.getByRole('button', { name: /tap again to vote for tony fadd/i }));
    return screen.findByRole('heading', { name: /your vote is in for/i });
  };

  it('names the nominee and the race, most local place first', async () => {
    const head = await voteAndWait();
    expect(head).toHaveTextContent('Your vote is in for Tony Fadd');
    expect(document.querySelector('.vw-done__eyebrow')).toHaveTextContent('Artist of the Week · Uptown Harlem');
  });

  it('lists every place it counted and the exact score after (+2)', async () => {
    await voteAndWait();
    const line = document.querySelector('.vw-done__line');
    expect(line).toHaveTextContent('Counted in Uptown Harlem and Harlem.');
    expect(line).toHaveTextContent('You’re at 7,327 points (+2).');
  });

  it('Done hands back to the page', async () => {
    const onVoteSuccess = vi.fn();
    const user = userEvent.setup();
    await voteAndWait({ onVoteSuccess });
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onVoteSuccess).toHaveBeenCalledWith('nominee-001');
  });

  it('offers Share my vote', async () => {
    await voteAndWait();
    expect(screen.getByRole('button', { name: 'Share my vote' })).toBeInTheDocument();
  });
});

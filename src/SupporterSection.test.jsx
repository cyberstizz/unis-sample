// src/SupporterSection.test.jsx
//
// The artist's supporters (Dec 2026): the crowd on the dashboard's Fans tab
// (artistFans/FanCrowd) and the broadcast composer it opens
// (SupporterSection.jsx, which now holds only the composer).
//
// jsdom has no layout, so every element measures 0 wide and the crowd would
// never seat anyone. WIDTH stands in for the stage's measured width.
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './test/mocks/server';
import { renderWithProviders } from './test/utils';
import cacheService from './services/cacheService';

const { mockNavigate } = vi.hoisted(() => ({ mockNavigate: vi.fn() }));
vi.mock('react-router-dom', async (orig) => {
  const actual = await orig();
  return { ...actual, useNavigate: () => mockNavigate };
});

import FanCrowd from './artistFans/FanCrowd';

const API = 'http://localhost:8080/api';
const DESKTOP = 1028;
const PHONE = 358;
let WIDTH = DESKTOP;

const SUPPORTERS = {
  supportersCount: 12,
  topSupporter: { userId: 'fan-1', username: 'BigFan', photoUrl: null, plays: 50, since: '2025-01-15T12:00:00' },
  recentSupporters: [
    { userId: 'fan-2', username: 'Casey', photoUrl: null, since: '2025-02-15T12:00:00' },
    { userId: 'fan-3', username: 'Drew', photoUrl: null, since: '2025-03-15T12:00:00' },
  ],
  supporterGrowth: [],
};

function installSupporters(data = SUPPORTERS) {
  server.use(
    http.get(`${API}/v1/artist-analytics/artist/:id/supporters`, () => HttpResponse.json(data)),
    http.post(`${API}/v1/messages/broadcast`, () => HttpResponse.json({ sent: 12, skipped: 0, total: 12 })),
  );
}

const renderCrowd = (props = {}) =>
  renderWithProviders(<FanCrowd artistId="artist-1" canMessage {...props} />, { as: 'artist' });

// Everyone seated, in order: front row center first.
const seats = async () => {
  const list = await screen.findByRole('list', { name: 'Your supporters' });
  return within(list).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
};

describe('Supporters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    cacheService.clearAll();
    server.resetHandlers();
    WIDTH = DESKTOP;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
      width: WIDTH, height: 600, top: 0, left: 0, right: WIDTH, bottom: 600, x: 0, y: 0, toJSON: () => {},
    }));
    installSupporters();
  });
  afterEach(() => { cleanup(); cacheService.clearAll(); vi.restoreAllMocks(); });

  describe('the crowd', () => {
    it('seats the top supporter front and center, with everyone else around them', async () => {
      renderCrowd();
      expect(await screen.findByRole('heading', { name: '12 people back you.' })).toBeInTheDocument();
      expect(await seats()).toEqual(['BigFan', 'Casey', 'Drew']);
      const top = screen.getByText('Front row, center').closest('.af-crowd__top');
      expect(top).toHaveTextContent('BigFan');
      expect(top).toHaveTextContent('50 plays, with you since January 2025');
    });

    it('shows a supporter’s photo when they have one', async () => {
      installSupporters({
        ...SUPPORTERS,
        recentSupporters: [{ userId: 'fan-2', username: 'Casey', photoUrl: 'https://cdn.test/c.jpg', since: '2025-02-15T12:00:00' }],
      });
      renderCrowd();
      await seats();
      const casey = screen.getByRole('button', { name: 'Casey' });
      expect(casey.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/c.jpg');
      // No photo: their initial.
      expect(screen.getByRole('button', { name: 'BigFan' })).toHaveTextContent('B');
    });

    it('rings the ones who joined in the last 30 days', async () => {
      installSupporters({ ...SUPPORTERS, supporterGrowth: [{ day: '2025-03-01', count: 1 }] });
      renderCrowd();
      expect(await screen.findByText(/The newest is ringed\./)).toBeInTheDocument();
      await seats();
      const ringed = [...document.querySelectorAll('.af-seats .is-new button')].map((b) => b.getAttribute('aria-label'));
      expect(ringed).toEqual(['Casey']);
    });

    it('rings nobody when nobody joined in the last 30 days', async () => {
      renderCrowd();
      await seats();
      expect(document.querySelector('.af-seats .is-new')).toBeNull();
      expect(screen.queryByText(/ringed/)).not.toBeInTheDocument();
    });

    it('shows an open front row when there are no supporters', async () => {
      installSupporters({ supportersCount: 0, topSupporter: null, recentSupporters: [], supporterGrowth: [] });
      renderCrowd();
      expect(await screen.findByRole('heading', { name: 'The front row is open.' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Share your page' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Message/ })).not.toBeInTheDocument();
    });

    it('shows an error when the fetch fails, and Try again reloads', async () => {
      server.use(http.get(`${API}/v1/artist-analytics/artist/:id/supporters`, () =>
        HttpResponse.json({ error: 'boom' }, { status: 500 })));
      const user = userEvent.setup();
      renderCrowd();
      expect(await screen.findByRole('heading', { name: 'Couldn’t load your supporters' })).toBeInTheDocument();
      installSupporters();
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('heading', { name: '12 people back you.' })).toBeInTheDocument();
    });
  });

  describe('one supporter', () => {
    it('tapping a face opens their card, with a message button and their profile', async () => {
      const user = userEvent.setup();
      renderCrowd();
      await seats();
      await user.click(screen.getByRole('button', { name: 'BigFan' }));
      const card = screen.getByRole('dialog', { name: 'BigFan' });
      expect(card).toHaveTextContent('Backing you since January 15, 2025');
      expect(within(card).getByRole('link', { name: 'See profile' })).toHaveAttribute('href', '/user/fan-1');
      await user.click(within(card).getByRole('button', { name: 'Message' }));
      expect(mockNavigate).toHaveBeenCalledWith('/messages', {
        state: { compose: { userId: 'fan-1', username: 'BigFan', photoUrl: null } },
      });
    });

    it('Escape closes the card', async () => {
      const user = userEvent.setup();
      renderCrowd();
      await seats();
      await user.click(screen.getByRole('button', { name: 'Casey' }));
      expect(screen.getByRole('dialog', { name: 'Casey' })).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog', { name: 'Casey' })).not.toBeInTheDocument();
    });

    it('on a phone, See all lists them by name', async () => {
      WIDTH = PHONE;
      const user = userEvent.setup();
      renderCrowd();
      await user.click(await screen.findByRole('button', { name: 'See all 12' }));
      const list = screen.getByRole('dialog', { name: '12 supporters' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(2);
      expect(within(list).getByText('Casey')).toBeInTheDocument();
      expect(within(list).getByText('Drew')).toBeInTheDocument();
    });
  });

  describe('the broadcast composer', () => {
    const openComposer = async (user) => {
      await user.click(await screen.findByRole('button', { name: 'Message all 12' }));
      return screen.findByPlaceholderText(/Share a new drop/i);
    };

    it('sends one message to all supporters', async () => {
      let payload = null;
      server.use(http.post(`${API}/v1/messages/broadcast`, async ({ request }) => {
        payload = await request.json();
        return HttpResponse.json({ sent: 12, skipped: 0, total: 12 });
      }));
      const user = userEvent.setup();
      renderCrowd();
      const box = await openComposer(user);
      await user.type(box, 'New single out now!');
      await user.click(screen.getByRole('button', { name: /Send to all supporters/i }));
      await waitFor(() => expect(payload).toEqual({ body: 'New single out now!' }));
      // Confirmed twice: in the dialog itself, and in the app-wide toast.
      expect(await screen.findByText('Sent to 12 supporters')).toBeInTheDocument();
      expect(await screen.findByText('Message sent to 12 supporters')).toBeInTheDocument();
    });

    it('keeps Send off until a message is typed', async () => {
      const user = userEvent.setup();
      renderCrowd();
      await openComposer(user);
      expect(screen.getByRole('button', { name: /Send to all supporters/i })).toBeDisabled();
    });

    it('says so when the broadcast fails, and keeps the message to retry', async () => {
      server.use(http.post(`${API}/v1/messages/broadcast`, () =>
        HttpResponse.json({}, { status: 500 })));
      const user = userEvent.setup();
      renderCrowd();
      const box = await openComposer(user);
      await user.type(box, 'Hi everyone');
      await user.click(screen.getByRole('button', { name: /Send to all supporters/i }));
      // Shown in the dialog and in the app-wide toast; the dialog stays open to retry.
      const messages = await screen.findAllByText(/Could not send the broadcast/i);
      expect(messages.length).toBeGreaterThanOrEqual(1);
      expect(screen.getByPlaceholderText(/Share a new drop/i)).toHaveValue('Hi everyone');
      expect(screen.getByRole('button', { name: /Send to all supporters/i })).toBeEnabled();
    });

    it('is not offered to a team member who can only look', async () => {
      const user = userEvent.setup();
      renderCrowd({ canMessage: false });
      await seats();
      expect(screen.queryByRole('button', { name: /^Message/ })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Casey' }));
      const card = screen.getByRole('dialog', { name: 'Casey' });
      expect(within(card).queryByRole('button', { name: 'Message' })).not.toBeInTheDocument();
    });
  });
});

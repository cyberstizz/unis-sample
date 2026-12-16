// src/earnings.test.jsx
//
// Tests for the Earnings page (Dec 2026 redesign, canvas "Unis earnings
// redesign"): one page, no tabs.
//
// Covers:
//   • loading, the five requests (never cached), Refresh, partial and total failure
//   • the balance card: what you can withdraw, last month's share, the
//     "$X more and you can withdraw" sentence (no progress bar), the four
//     "how you get paid" steps, and the action for each Stripe state
//     (no account, unfinished, ready); brand-new people can share an invite
//   • Stripe links are only followed when they are https stripe.com
//   • withdrawing goes through a confirm sheet; success, refusal and failure
//   • "<Month> so far": plays only, never a running dollar amount
//   • "Where it's come from": referrals (with levels), supporters and Unis Plus
//     for artists, adjustments when there are any, the total
//   • the 12-month chart, the network list and the payouts list with paging
//   • ?stripe=complete / ?stripe=refresh and ?tab=… deep links
//   • money formatting for tiny, zero, missing and large amounts
//
// Pattern notes:
//   • window.location is replaced with a plain object so assigning href (the
//     Stripe redirect) does not make jsdom try to navigate.
//   • apiCall is wrapped (not replaced) so the URLs and options can be checked.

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

vi.mock('./earnings.scss', () => ({}));
vi.mock('./assets/randomrapper.jpeg', () => ({ default: 'randomrapper.jpeg' }));

// Import AFTER mocks
import Earnings from './earnings';

// ---------------------------------------------------------------------------
// FIXTURE DATA
// ---------------------------------------------------------------------------
const API = 'http://localhost:8080/api';

// Shape of GET /v1/earnings/my-summary under the Community Share.
const richSummary = {
  model: 'community_share',
  currentBalance: 42.5,
  payoutThreshold: 50.0,
  payoutReady: false,
  totalEarnings: { lifetime: 95.0, lastMonth: 12.5, thisMonth: 0 },
  referralEarnings: {
    lifetime: 25.0,
    lastMonth: 8.0,
    thisMonth: 0,
    level1: { lifetime: 18.0, lastMonth: 5.0, thisMonth: 0 },
    level2: { lifetime: 5.0,  lastMonth: 2.0, thisMonth: 0 },
    level3: { lifetime: 2.0,  lastMonth: 1.0, thisMonth: 0 },
  },
  supporterEarnings: { lifetime: 17.0, lastMonth: 4.5, thisMonth: 0 },
  lastClosedMonth: '2026-03',
  listeningThisMonth: {
    month: '2026-04',
    level1: { people: 7, plays: 350 },
    level2: { people: 3, plays: 90 },
    level3: { people: 1, plays: 12 },
    networkPlays: 452,
    supporterPlays: 610,
  },
  referralCount: 7,
  supporterCount: 4,
  referralViewsThisMonth: 350,
  rates: { supporter: 15, level1: 10, level2: 5, level3: 2, dailyPlayCap: 50 },
};

const readyForPayoutSummary = {
  ...richSummary,
  currentBalance: 75.0,
  payoutReady: true,
};

const refFixtures = [
  { userId: 'ref-1', username: 'referredOne',  photoUrl: '/uploads/r1.jpg', leftUnis: false, playsThisMonth: 120, earnings: 4.25 },
  { userId: 'ref-2', username: 'referredTwo',  photoUrl: null,              leftUnis: false, playsThisMonth: 1,   earnings: 1.10 },
  { userId: 'ref-3', username: 'referredThree',photoUrl: '/uploads/r3.jpg', leftUnis: true,  playsThisMonth: 0,   earnings: 0.35 },
];

const historyFixtures = [
  { month: '2026-02', date: '2026-02-01', closed: true,  referralEarnings: 1.0, supporterEarnings: 0.25, adjustments: 0, total: 1.25 },
  { month: '2026-03', date: '2026-03-01', closed: true,  referralEarnings: 2.1, supporterEarnings: 0,    adjustments: 0, total: 2.10 },
  { month: '2026-04', date: '2026-04-01', closed: false, referralEarnings: 0,   supporterEarnings: 0,    adjustments: 0, total: 0 },
];

const payoutFixtures = [
  {
    payoutId: 'po_100',
    amount: 52.0,
    status: 'completed',
    periodStart: '2026-01-01',
    periodEnd: '2026-01-31',
    createdAt: '2026-02-02T10:00:00Z',
  },
  {
    payoutId: 'po_101',
    amount: 50.0,
    status: 'pending',
    periodStart: '2026-02-01',
    periodEnd: '2026-02-28',
    createdAt: '2026-03-01T10:00:00Z',
  },
];

const stripeNoAccount  = { hasAccount: false, onboardingComplete: false, payoutsEnabled: false };
const stripePending    = { hasAccount: true,  onboardingComplete: false, payoutsEnabled: false, stripeAccountId: 'acct_pending' };
const stripeReadyFull  = { hasAccount: true,  onboardingComplete: true,  payoutsEnabled: true,  stripeAccountId: 'acct_ready' };

// ---------------------------------------------------------------------------
// apiCall LOGGER
// ---------------------------------------------------------------------------
let apiCallLog = [];
function setupApiCallLog() {
  apiCallLog = [];
  const original = axiosModule.apiCall;
  vi.spyOn(axiosModule, 'apiCall').mockImplementation(async (config) => {
    apiCallLog.push({ ...config });
    return original(config);
  });
}
function callsMatching(urlSubstring, method) {
  return apiCallLog.filter(c => {
    const methodMatch = method ? (c.method || 'get').toLowerCase() === method.toLowerCase() : true;
    return methodMatch && c.url && c.url.includes(urlSubstring);
  });
}

// ---------------------------------------------------------------------------
// window.location stub
// ---------------------------------------------------------------------------
//
// The component does three things with window.location:
//   1. Reads window.location.search on mount (for ?stripe=complete handling)
//   2. Assigns window.location.href = url in handleStartOnboarding
//   3. Calls window.history.replaceState (NOT window.location.replaceState)
//
// In jsdom, assigning window.location.href = 'https://...' actually tries to
// navigate, which warns. We replace window.location with an object that
// RETAINS a valid href value — critically, MSW/axios use the browser URL as
// a base when resolving relative request URLs, so an empty href causes every
// test to throw "Invalid base URL".
//
let originalLocation;
function stubLocation(searchString = '') {
  originalLocation = window.location;
  const stub = {
    // Keep a valid http origin so URL resolution works
    href: `http://localhost:3000/earnings${searchString}`,
    origin: 'http://localhost:3000',
    protocol: 'http:',
    host: 'localhost:3000',
    hostname: 'localhost',
    port: '3000',
    search: searchString,
    pathname: '/earnings',
    hash: '',
    toString() { return this.href; },
  };
  delete window.location;
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: stub,
  });
  return stub;
}
function restoreLocation() {
  if (originalLocation) {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    });
    originalLocation = null;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function mockEndpoints({
  summary = richSummary,
  referrals = [],
  history = [],
  stripeStatus = stripeReadyFull,
  payouts = [],
} = {}) {
  server.use(
    http.get(`${API}/v1/earnings/my-summary`,   () => HttpResponse.json(summary)),
    http.get(`${API}/v1/earnings/my-referrals`, () => HttpResponse.json(referrals)),
    http.get(`${API}/v1/earnings/my-history`,   () => HttpResponse.json(history)),
    http.get(`${API}/v1/stripe/status`,         () => HttpResponse.json(stripeStatus)),
    http.get(`${API}/v1/stripe/payouts`,        () => HttpResponse.json(payouts)),
  );
}

async function renderEarnings({ as = 'artist', config = {} } = {}) {
  mockEndpoints(config);
  const result = renderWithProviders(<Earnings />, { as });
  // Wait for loading to finish
  await screen.findByRole('heading', { level: 1, name: 'Earnings' });
  await waitFor(() => expect(callsMatching('/v1/stripe/payouts').length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryByText(/loading your earnings/i)).not.toBeInTheDocument());
  return result;
}

// ---------------------------------------------------------------------------
// LIFECYCLE
// ---------------------------------------------------------------------------
beforeEach(() => {
  cacheService.clearAll();
  callTracker.reset();
  setupApiCallLog();
  stubLocation('');
});

// restoreAllMocks also empties setup.js's window.matchMedia stub (a vi.fn),
// so a plain working one goes back after each test.
const stillMatchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
  dispatchEvent() { return false; },
});

afterEach(() => {
  restoreLocation();
  vi.restoreAllMocks();
  window.matchMedia = stillMatchMedia;
});


// ---------------------------------------------------------------------------
// More helpers
// ---------------------------------------------------------------------------
const STRIPE_ONBOARD = 'https://connect.stripe.com/setup/e/acct_123/abc';
const STRIPE_DASH = 'https://connect.stripe.com/express/acct_ready';

const balanceCard = () => screen.getByRole('region', { name: 'Balance' });
const monthCard = (name) => screen.getByRole('region', { name });
const sourcesCard = () => screen.getByRole('heading', { name: 'Where it’s come from' }).nextElementSibling;
const networkSection = () => screen.getByRole('heading', { name: /^Your network/ }).closest('section');
const payoutsSection = () => screen.getByRole('heading', { name: 'Payouts' }).closest('section');
const pageNote = () => document.querySelector('.er-note--error');
const silenceConsole = () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
};

// ===========================================================================
describe('Earnings — loading and requests', () => {
  it('shows "Loading your earnings..." until the data lands', async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    mockEndpoints();
    server.use(http.get(`${API}/v1/earnings/my-summary`, async () => { await gate; return HttpResponse.json(richSummary); }));
    renderWithProviders(<Earnings />, { as: 'artist' });
    expect(await screen.findByText('Loading your earnings...')).toBeInTheDocument();
    release();
    expect(await screen.findByRole('heading', { level: 1, name: 'Earnings' })).toBeInTheDocument();
  });

  it('asks for the summary, Stripe status, payouts, network and 12 months of history, never from cache', async () => {
    await renderEarnings();
    for (const url of ['/v1/earnings/my-summary', '/v1/stripe/status', '/v1/stripe/payouts', '/v1/earnings/my-referrals', '/v1/earnings/my-history?months=12']) {
      const calls = callsMatching(url);
      expect(calls).toHaveLength(1);
      expect(calls[0].useCache).toBe(false);
    }
  });

  it('Refresh asks for all five again', async () => {
    const user = userEvent.setup();
    await renderEarnings();
    await user.click(screen.getByRole('button', { name: 'Refresh earnings' }));
    await waitFor(() => expect(callsMatching('/v1/earnings/my-history')).toHaveLength(2));
    expect(callsMatching('/v1/earnings/my-summary')).toHaveLength(2);
    expect(callsMatching('/v1/stripe/status')).toHaveLength(2);
    expect(callsMatching('/v1/stripe/payouts')).toHaveLength(2);
    expect(callsMatching('/v1/earnings/my-referrals')).toHaveLength(2);
  });

  it('a guest gets no earnings requests', async () => {
    mockEndpoints();
    renderWithProviders(<Earnings />, { as: 'guest' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Earnings' })).toBeInTheDocument();
    expect(callsMatching('/v1/earnings/')).toHaveLength(0);
  });

  it('one failed request leaves the rest of the page working, with no error shown', async () => {
    silenceConsole();
    mockEndpoints({ referrals: refFixtures });
    server.use(http.get(`${API}/v1/stripe/payouts`, () => new HttpResponse(null, { status: 500 })));
    renderWithProviders(<Earnings />, { as: 'artist' });
    expect(await screen.findByText('$42.50')).toBeInTheDocument();
    expect(screen.getByText('referredOne')).toBeInTheDocument();
    expect(screen.getByText(/No payouts yet/)).toBeInTheDocument();
    expect(pageNote()).toBeNull();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('payouts failed'), expect.anything());
  });

  it('says so when everything failed', async () => {
    silenceConsole();
    const fail = () => new HttpResponse(null, { status: 500 });
    server.use(
      http.get(`${API}/v1/earnings/my-summary`, fail),
      http.get(`${API}/v1/earnings/my-referrals`, fail),
      http.get(`${API}/v1/earnings/my-history`, fail),
      http.get(`${API}/v1/stripe/status`, fail),
      http.get(`${API}/v1/stripe/payouts`, fail),
    );
    renderWithProviders(<Earnings />, { as: 'artist' });
    expect(await screen.findByText('Couldn’t load your earnings. Try Refresh in a moment.')).toBeInTheDocument();
  });

  it('the error can be dismissed', async () => {
    silenceConsole();
    const user = userEvent.setup();
    const fail = () => new HttpResponse(null, { status: 500 });
    server.use(
      http.get(`${API}/v1/earnings/my-summary`, fail),
      http.get(`${API}/v1/earnings/my-referrals`, fail),
      http.get(`${API}/v1/earnings/my-history`, fail),
      http.get(`${API}/v1/stripe/status`, fail),
      http.get(`${API}/v1/stripe/payouts`, fail),
    );
    renderWithProviders(<Earnings />, { as: 'artist' });
    await screen.findByText('Couldn’t load your earnings. Try Refresh in a moment.');
    await user.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(pageNote()).toBeNull();
  });
});

// ===========================================================================
describe('Earnings — the balance card', () => {
  it('leads with what can be withdrawn and what last month paid', async () => {
    await renderEarnings();
    expect(within(balanceCard()).getByText('Available to withdraw')).toBeInTheDocument();
    expect(within(balanceCard()).getByText('$42.50')).toBeInTheDocument();
    expect(within(balanceCard()).getByText('March’s share: $12.50')).toBeInTheDocument();
  });

  it('before any month has closed, explains when shares are added', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, lastClosedMonth: null } } });
    expect(within(balanceCard()).getByText('Shares are added once a month, after each month closes')).toBeInTheDocument();
  });

  it('under the minimum: says how much more, with no progress bar, and Withdraw is off', async () => {
    await renderEarnings();
    const card = balanceCard();
    expect(card).toHaveTextContent('$7.50 more and you can withdraw. The minimum is $50.00; anything under it rolls over.');
    expect(card.querySelector('[role="progressbar"], progress')).toBeNull();
    const withdraw = within(card).getByRole('button', { name: 'Withdraw' });
    expect(withdraw).toBeDisabled();
    expect(withdraw).toHaveAccessibleDescription('Available once your balance reaches $50.00.');
  });

  it('over the minimum: says so and offers the whole balance', async () => {
    await renderEarnings({ config: { summary: readyForPayoutSummary } });
    expect(balanceCard()).toHaveTextContent('You’re over the $50.00 minimum.');
    expect(within(balanceCard()).getByRole('button', { name: 'Withdraw $75.00' })).toBeEnabled();
  });

  it('uses the minimum the server sends, and $50 when it sends none', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, payoutThreshold: 25 } } });
    expect(balanceCard()).toHaveTextContent('You’re over the $25.00 minimum.');
  });

  it('falls back to a $50 minimum when the server sends none', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, payoutThreshold: 0 } } });
    expect(balanceCard()).toHaveTextContent('The minimum is $50.00');
  });

  it('shows the four steps to getting paid, lit as each is reached', async () => {
    await renderEarnings({ config: { summary: readyForPayoutSummary, payouts: payoutFixtures } });
    const steps = within(screen.getByRole('list', { name: 'How you get paid' })).getAllByRole('listitem');
    expect(steps.map((s) => s.textContent)).toEqual(['Earned', 'Added monthly', 'Withdraw at $50', 'Paid on the 1st']);
    expect(steps.map((s) => s.classList.contains('is-on'))).toEqual([true, true, true, true]);
  });

  it('leaves later steps unlit until they happen', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, lastClosedMonth: null } } });
    const steps = within(screen.getByRole('list', { name: 'How you get paid' })).getAllByRole('listitem');
    expect(steps.map((s) => s.classList.contains('is-on'))).toEqual([true, false, false, false]);
  });
});

// ===========================================================================
describe('Earnings — Stripe setup', () => {
  it('no account: asks to connect a bank and opens Stripe onboarding', async () => {
    const user = userEvent.setup();
    server.use(http.post(`${API}/v1/stripe/onboard`, () => HttpResponse.json({ url: STRIPE_ONBOARD })));
    await renderEarnings({ config: { stripeStatus: stripeNoAccount } });
    expect(balanceCard()).toHaveTextContent('Connect your bank through Stripe so you can withdraw. It takes about 3 minutes.');
    await user.click(within(balanceCard()).getByRole('button', { name: /Set up payouts/ }));
    await waitFor(() => expect(window.location.href).toBe(STRIPE_ONBOARD));
    expect(callsMatching('/v1/stripe/onboard', 'post')).toHaveLength(1);
  });

  it('refuses an onboarding link that is not https stripe.com', async () => {
    silenceConsole();
    const user = userEvent.setup();
    server.use(http.post(`${API}/v1/stripe/onboard`, () => HttpResponse.json({ url: 'https://stripe.com.evil.test/x' })));
    await renderEarnings({ config: { stripeStatus: stripeNoAccount } });
    await user.click(within(balanceCard()).getByRole('button', { name: /Set up payouts/ }));
    expect(await screen.findByText('Couldn’t open payout setup. Please try again.')).toBeInTheDocument();
    expect(window.location.href).toBe('http://localhost:3000/earnings');
  });

  it('refuses a plain http Stripe link too', async () => {
    silenceConsole();
    const user = userEvent.setup();
    server.use(http.post(`${API}/v1/stripe/onboard`, () => HttpResponse.json({ url: 'http://connect.stripe.com/setup' })));
    await renderEarnings({ config: { stripeStatus: stripeNoAccount } });
    await user.click(within(balanceCard()).getByRole('button', { name: /Set up payouts/ }));
    expect(await screen.findByText('Couldn’t open payout setup. Please try again.')).toBeInTheDocument();
    expect(window.location.href).toBe('http://localhost:3000/earnings');
  });

  it('says so when the onboarding request fails', async () => {
    silenceConsole();
    const user = userEvent.setup();
    server.use(http.post(`${API}/v1/stripe/onboard`, () => new HttpResponse(null, { status: 500 })));
    await renderEarnings({ config: { stripeStatus: stripeNoAccount } });
    await user.click(within(balanceCard()).getByRole('button', { name: /Set up payouts/ }));
    expect(await screen.findByText('Couldn’t open payout setup. Please try again.')).toBeInTheDocument();
  });

  it('an unfinished account: Stripe needs a few details', async () => {
    await renderEarnings({ config: { stripeStatus: stripePending } });
    expect(balanceCard()).toHaveTextContent('Stripe still needs a few details before it can pay you.');
    expect(within(balanceCard()).getByRole('button', { name: /Finish payout setup/ })).toBeInTheDocument();
    expect(within(balanceCard()).queryByRole('button', { name: /^Withdraw/ })).not.toBeInTheDocument();
  });

  it('a ready account: the Stripe dashboard opens in a new tab', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    server.use(http.get(`${API}/v1/stripe/dashboard-link`, () => HttpResponse.json({ url: STRIPE_DASH })));
    await renderEarnings();
    await user.click(screen.getByRole('button', { name: 'Stripe dashboard (opens in a new tab)' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith(STRIPE_DASH, '_blank', 'noopener,noreferrer'));
  });

  it('does not open a dashboard link that is not Stripe, and says so', async () => {
    silenceConsole();
    const user = userEvent.setup();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    server.use(http.get(`${API}/v1/stripe/dashboard-link`, () => HttpResponse.json({ url: 'https://evil.test/' })));
    await renderEarnings();
    await user.click(screen.getByRole('button', { name: 'Stripe dashboard (opens in a new tab)' }));
    expect(await screen.findByText('Couldn’t open your Stripe dashboard.')).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });
});

// ===========================================================================
describe('Earnings — brand new', () => {
  const brandNew = { ...richSummary, lastClosedMonth: null, currentBalance: 0, totalEarnings: { lifetime: 0, lastMonth: 0, thisMonth: 0 } };

  it('explains when the first share arrives', async () => {
    await renderEarnings({ config: { summary: brandNew, stripeStatus: stripeNoAccount } });
    expect(balanceCard()).toHaveTextContent('Your first share arrives after your first full month. Set up payouts now so it’s ready.');
  });

  it('offers their invite link, copied when the phone can’t share', async () => {
    const user = userEvent.setup();
    server.use(http.get(`${API}/v1/users/profile/:userId`, () => HttpResponse.json({ ...fixtures.users.listener, referralCode: 'MAYA-7Q2' })));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const hadShare = 'share' in navigator;
    const share = navigator.share;
    if (hadShare) delete navigator.share;
    try {
      await renderEarnings({ as: 'listener', config: { summary: brandNew, stripeStatus: stripeNoAccount } });
      await user.click(within(balanceCard()).getByRole('button', { name: 'Share your invite link' }));
      expect(writeText).toHaveBeenCalledWith('Join me on Unis, where Harlem votes on its music. https://unismusic.com/join/MAYA-7Q2');
      expect(await screen.findByText('Invite link copied')).toBeInTheDocument();
    } finally {
      if (hadShare) navigator.share = share;
    }
  });

  it('uses the phone’s share sheet when there is one', async () => {
    const user = userEvent.setup();
    server.use(http.get(`${API}/v1/users/profile/:userId`, () => HttpResponse.json({ ...fixtures.users.listener, referralCode: 'MAYA-7Q2' })));
    const shareFn = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: shareFn, configurable: true, writable: true });
    try {
      await renderEarnings({ as: 'listener', config: { summary: brandNew, stripeStatus: stripeNoAccount } });
      await user.click(within(balanceCard()).getByRole('button', { name: 'Share your invite link' }));
      expect(shareFn).toHaveBeenCalledWith({ title: 'Join me on Unis', text: 'Join me on Unis, where Harlem votes on its music.', url: 'https://unismusic.com/join/MAYA-7Q2' });
    } finally {
      delete navigator.share;
    }
  });

  it('has no invite button once they have earned', async () => {
    await renderEarnings();
    expect(screen.queryByRole('button', { name: 'Share your invite link' })).not.toBeInTheDocument();
  });
});

// ===========================================================================
describe('Earnings — withdrawing', () => {
  it('Withdraw opens a confirm sheet with the amount, the fee and when it arrives', async () => {
    const user = userEvent.setup();
    await renderEarnings({ config: { summary: readyForPayoutSummary } });
    await user.click(within(balanceCard()).getByRole('button', { name: 'Withdraw $75.00' }));
    const sheet = screen.getByRole('dialog', { name: 'Withdraw $75.00?' });
    expect(sheet).toHaveTextContent('Amount$75.00');
    expect(sheet).toHaveTextContent('Payout feeCovered by Unis');
    expect(sheet).toHaveTextContent('You receive$75.00');
    expect(sheet).toHaveTextContent(/ArrivesStripe pays on [A-Z][a-z]{2} 1/);
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Confirm withdrawal' })).toHaveFocus());
  });

  it('Cancel and Escape close the sheet without asking for money', async () => {
    const user = userEvent.setup();
    await renderEarnings({ config: { summary: readyForPayoutSummary } });
    await user.click(within(balanceCard()).getByRole('button', { name: 'Withdraw $75.00' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(within(balanceCard()).getByRole('button', { name: 'Withdraw $75.00' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(callsMatching('/v1/stripe/payout', 'post')).toHaveLength(0);
  });

  it('confirming requests the payout, says so, and reloads only the money parts', async () => {
    const user = userEvent.setup();
    await renderEarnings({ config: { summary: readyForPayoutSummary } });
    await user.click(within(balanceCard()).getByRole('button', { name: 'Withdraw $75.00' }));
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));

    expect(await screen.findByText('Withdrawal of $50.00 requested')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(callsMatching('/v1/stripe/payout', 'post')).toHaveLength(1);
    await waitFor(() => expect(callsMatching('/v1/earnings/my-summary')).toHaveLength(2));
    expect(callsMatching('/v1/stripe/status')).toHaveLength(2);
    expect(callsMatching('/v1/stripe/payouts')).toHaveLength(2);
    expect(callsMatching('/v1/earnings/my-referrals')).toHaveLength(1);
    expect(callsMatching('/v1/earnings/my-history')).toHaveLength(1);
  });

  it('a refused payout shows the server’s reason and keeps the sheet open', async () => {
    silenceConsole();
    const user = userEvent.setup();
    server.use(http.post(`${API}/v1/stripe/payout`, () => HttpResponse.json({ success: false, error: 'Balance below minimum' })));
    await renderEarnings({ config: { summary: readyForPayoutSummary } });
    await user.click(within(balanceCard()).getByRole('button', { name: 'Withdraw $75.00' }));
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
    expect(await screen.findByText('Balance below minimum')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('a failed request shows its reason, or a plain fallback', async () => {
    silenceConsole();
    const user = userEvent.setup();
    server.use(http.post(`${API}/v1/stripe/payout`, () => HttpResponse.json({ error: 'Stripe is down' }, { status: 502 })));
    await renderEarnings({ config: { summary: readyForPayoutSummary } });
    await user.click(within(balanceCard()).getByRole('button', { name: 'Withdraw $75.00' }));
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
    expect(await screen.findByText('Stripe is down')).toBeInTheDocument();
  });
});

// ===========================================================================
describe('Earnings — this month so far', () => {
  it('shows plays in the network, never a running dollar amount', async () => {
    await renderEarnings({ as: 'listener' });
    const card = monthCard('April so far');
    expect(card).toHaveTextContent('452 counted plays in your network');
    expect(card).toHaveTextContent('up to 50 a day');
    expect(card).toHaveTextContent('Money for April is worked out after the month closes');
    expect(card.textContent).not.toMatch(/\$/);
  });

  it('artists also see plays from fans who support them; listeners don’t', async () => {
    await renderEarnings({ as: 'artist' });
    expect(monthCard('April so far')).toHaveTextContent('610 more from fans who support you');
  });

  it('listeners don’t see the fan line', async () => {
    await renderEarnings({ as: 'listener' });
    expect(monthCard('April so far')).not.toHaveTextContent('fans who support you');
  });

  it('uses the daily cap the server sends', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, rates: { ...richSummary.rates, dailyPlayCap: 30 } } } });
    expect(monthCard('April so far')).toHaveTextContent('up to 30 a day');
  });

  it('falls back to the older play count when the month detail is missing', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, listeningThisMonth: undefined } } });
    expect(monthCard('This month so far')).toHaveTextContent('350 counted plays in your network');
  });
});

// ===========================================================================
describe('Earnings — where it’s come from', () => {
  it('lists referrals with how many people, and the total earned', async () => {
    await renderEarnings();
    const card = sourcesCard();
    expect(within(card).getByRole('button', { name: /Referrals/ })).toHaveTextContent('Referrals · 7 people you invited$25.00');
    expect(card).toHaveTextContent('Earned so far$95.00');
  });

  it('the referrals row opens to show the three levels', async () => {
    const user = userEvent.setup();
    await renderEarnings();
    const row = within(sourcesCard()).getByRole('button', { name: /Referrals/ });
    expect(row).toHaveAttribute('aria-expanded', 'false');
    await user.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    const levels = document.getElementById('er-levels');
    expect(levels).toHaveTextContent('Level 1, people you invited · 10%$18.00');
    expect(levels).toHaveTextContent('Level 2, who they invited · 5%$5.00');
    expect(levels).toHaveTextContent('Level 3 · 2%$2.00');
    await user.click(row);
    expect(document.getElementById('er-levels')).toBeNull();
  });

  it('artists see supporters and Unis Plus', async () => {
    await renderEarnings({ as: 'artist', config: { summary: { ...richSummary, plusEarnings: { lifetime: 3.2 } } } });
    expect(sourcesCard()).toHaveTextContent('Supporters · 4 fans$17.00');
    expect(sourcesCard()).toHaveTextContent('Unis Plus$3.20');
  });

  it('listeners don’t', async () => {
    await renderEarnings({ as: 'listener' });
    expect(sourcesCard()).not.toHaveTextContent('Supporters');
    expect(sourcesCard()).not.toHaveTextContent('Unis Plus');
  });

  it('shows adjustments only when there are some', async () => {
    await renderEarnings();
    expect(sourcesCard()).not.toHaveTextContent('Adjustments');
  });

  it('shows a non-zero adjustment', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, adjustments: { lifetime: -1.5 } } } });
    expect(sourcesCard()).toHaveTextContent('Adjustments$-1.50');
  });
});

// ===========================================================================
describe('Earnings — the last 12 months', () => {
  it('draws the months oldest to newest, names the best, and marks the open one', async () => {
    await renderEarnings({ config: { history: [historyFixtures[2], historyFixtures[0], historyFixtures[1]] } });
    const chart = screen.getByRole('img', { name: 'Monthly earnings, February to April. Best month March, $2.10.' });
    const bars = chart.querySelectorAll('.er-bar');
    expect([...bars].map((b) => b.getAttribute('title'))).toEqual(['February: $1.25', 'March: $2.10', 'April: not closed yet']);
    expect(bars[1]).toHaveClass('is-best');
    expect(bars[2]).toHaveClass('is-open');
    expect(bars[1].style.height).toBe('100%');
    expect(screen.getByText(/The outlined bar is April, still open\./)).toBeInTheDocument();
  });

  it('says there is nothing yet when no month has earned', async () => {
    await renderEarnings({ config: { history: [] } });
    expect(screen.getByText('No earnings yet. Your first share shows up here after your first month closes.')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Monthly earnings/ })).not.toBeInTheDocument();
  });
});

// ===========================================================================
describe('Earnings — your network', () => {
  it('lists the people you invited with their plays this month and what they earned you', async () => {
    await renderEarnings({ config: { referrals: refFixtures } });
    const section = networkSection();
    expect(within(section).getByRole('heading', { name: 'Your network 3' })).toBeInTheDocument();
    const rows = within(section).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('referredOne120 plays this month$4.25');
    expect(rows[1]).toHaveTextContent('referredTwo1 play this month$1.10');
    expect(rows[2]).toHaveTextContent('referredThreeLeft Unis$0.35');
  });

  it('uses the photo when there is one, the default picture otherwise', async () => {
    await renderEarnings({ config: { referrals: refFixtures } });
    const imgs = networkSection().querySelectorAll('img');
    expect(imgs[0].getAttribute('src')).toMatch(/\/uploads\/r1\.jpg$/);
    expect(imgs[1].getAttribute('src')).toBe('randomrapper.jpeg');
  });

  it('shows the level when the server sends it', async () => {
    await renderEarnings({ config: { referrals: [{ ...refFixtures[0], level: 2 }] } });
    expect(within(networkSection()).getByText('L2')).toBeInTheDocument();
  });

  it('nobody yet: explains how the invite share works', async () => {
    await renderEarnings({ config: { referrals: [] } });
    expect(networkSection()).toHaveTextContent('Nobody yet. Share your invite code');
  });

  it('shows five, then See all, then more in pages', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 32 }, (_, i) => ({ userId: `r-${i}`, username: `person${i}`, playsThisMonth: i, earnings: 0.1 }));
    await renderEarnings({ config: { referrals: many } });
    expect(within(networkSection()).getAllByRole('listitem')).toHaveLength(5);
    await user.click(within(networkSection()).getByRole('button', { name: 'See all' }));
    expect(within(networkSection()).getAllByRole('listitem')).toHaveLength(25);
    await user.click(within(networkSection()).getByRole('button', { name: 'Show more (7 left)' }));
    expect(within(networkSection()).getAllByRole('listitem')).toHaveLength(32);
    expect(within(networkSection()).queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument();
  });
});

// ===========================================================================
describe('Earnings — payouts', () => {
  it('lists each payout with its amount, date and status in plain words', async () => {
    const extra = [
      { payoutId: 'po_102', amount: 60, status: 'in_transit', createdAt: '2026-04-01T10:00:00Z' },
      { payoutId: 'po_103', amount: 51, status: 'failed', createdAt: '2026-04-02T10:00:00Z' },
    ];
    await renderEarnings({ config: { payouts: [...payoutFixtures, ...extra] } });
    const rows = within(payoutsSection()).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('$52.00Feb 2, 2026Paid');
    expect(rows[1]).toHaveTextContent('$50.00Mar 1, 2026Requested');
    expect(rows[2]).toHaveTextContent('On the way');
    expect(rows[3]).toHaveTextContent('Didn’t go through');
  });

  it('no payouts yet: says what will show here', async () => {
    await renderEarnings({ config: { payouts: [] } });
    expect(payoutsSection()).toHaveTextContent('No payouts yet. Each withdrawal shows up here with its status, from requested to paid.');
  });

  it('pages a long payout history twelve at a time', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 15 }, (_, i) => ({ payoutId: `p-${i}`, amount: 50, status: 'completed', createdAt: '2026-01-02T10:00:00Z' }));
    await renderEarnings({ config: { payouts: many } });
    expect(within(payoutsSection()).getAllByRole('listitem')).toHaveLength(12);
    await user.click(within(payoutsSection()).getByRole('button', { name: 'Show more (3 left)' }));
    expect(within(payoutsSection()).getAllByRole('listitem')).toHaveLength(15);
  });

  it('explains how the share is worked out', async () => {
    await renderEarnings();
    const how = screen.getByText(/How it.s worked out/).closest('details');
    expect(how).toHaveTextContent('15% to the artist they support, 10% / 5% / 2% to the three people above them');
    expect(how).toHaveTextContent('You don’t earn from your own listening or from seeing ads. Minimum withdrawal $50.00');
  });
});

// ===========================================================================
describe('Earnings — links into the page', () => {
  it('?stripe=complete says setup was saved and cleans the address', async () => {
    stubLocation('?stripe=complete');
    const replace = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    await renderEarnings();
    expect(await screen.findByText('Payout setup saved')).toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith({}, '', '/earnings');
  });

  it('?stripe=refresh says setup wasn’t finished, and the message survives the load', async () => {
    silenceConsole();
    stubLocation('?stripe=refresh');
    vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    await renderEarnings({ config: { stripeStatus: stripePending } });
    expect(pageNote()).toHaveTextContent('Payout setup wasn’t finished. Pick up where you left off below.');
  });

  it('?tab=payouts scrolls to the payouts', async () => {
    stubLocation('?tab=payouts');
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await renderEarnings({ config: { payouts: payoutFixtures } });
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(scroll.mock.contexts[0]).toBe(payoutsSection());
  });
});

// ===========================================================================
describe('Earnings — money formatting', () => {
  it('keeps four decimals for amounts under a cent', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, currentBalance: 0.004 } } });
    expect(within(balanceCard()).getByText('$0.0040')).toBeInTheDocument();
  });

  it('says "under $0.0001" for the very smallest amounts', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, currentBalance: 0.00001 } } });
    expect(within(balanceCard()).getByText('under $0.0001')).toBeInTheDocument();
  });

  it('adds thousands separators', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, currentBalance: 12345.6 } } });
    expect(within(balanceCard()).getByText('$12,345.60')).toBeInTheDocument();
  });

  it('shows $0.00 for a missing balance', async () => {
    await renderEarnings({ config: { summary: { ...richSummary, currentBalance: null } } });
    expect(within(balanceCard()).getByText('$0.00')).toBeInTheDocument();
  });
});

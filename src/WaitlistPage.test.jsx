// src/WaitlistPage.test.jsx
// The visitor sign-up at /waitlist/join (WaitlistPage.jsx): people outside an
// open city create a visitor account (everything but the vote) and count
// toward the 1,000 their area needs.
//
// apiCall is mocked by URL; the router, feedback and theme logo are real
// enough to render the standalone page.

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

vi.mock('./waitlistPage.scss', () => ({}));
vi.mock('./components/axiosInstance', () => ({ apiCall: vi.fn() }));
const feedback = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock('./context/FeedbackContext', () => ({ useFeedback: () => feedback }));
// The map has its own drawing and flights; here it's enough that it's there.
vi.mock('./map/UnisMap', () => ({ default: () => null }));

import { apiCall } from './components/axiosInstance';
import WaitlistPage from './WaitlistPage';

// ── Fake server ──────────────────────────────────────────────────────────────
let server;
const resetServer = () => {
  server = {
    referral: { 'UNIS-FRIEND': { valid: true, referrerUsername: 'maya' } },
    taken: ['takenname'],
    zips: {
      90001: { stateCode: 'CA', stateName: 'California', name: 'Los Angeles', open: false },
      12601: { stateCode: 'NY', stateName: 'New York', name: 'Poughkeepsie', open: false },
      14211: { stateCode: 'NY', stateName: 'New York', name: 'East Side, Buffalo', open: false },
      10029: { stateCode: 'NY', stateName: 'New York', name: 'Harlem', open: true },
    },
    progress: { signupCount: 420, threshold: 1000, progressPercent: 42, readyToActivate: false },
    register: (body) => ({
      data: { referralCode: 'UNIS-NEW01', metroRegion: server.zips[body.zipCode].name, stateCode: 'CA', visitorHeld: false },
    }),
  };
  apiCall.mockImplementation(async ({ url, method, data }) => {
    if (url.startsWith('/v1/waitlist/check-referral/')) {
      const code = decodeURIComponent(url.split('/').pop());
      return { data: server.referral[code] || { valid: false } };
    }
    if (url.startsWith('/v1/users/check-username')) {
      const name = new URLSearchParams(url.split('?')[1]).get('username');
      return { data: { available: !server.taken.includes(name.toLowerCase()) } };
    }
    if (url.startsWith('/v1/waitlist/zip/')) {
      const zipCode = url.split('/').pop();
      if (!server.zips[zipCode]) throw Object.assign(new Error('404'), { response: { status: 404 } });
      return { data: { zipCode, ...server.zips[zipCode] } };
    }
    if (url.startsWith('/v1/waitlist/region-progress')) return { data: server.progress };
    if (url.startsWith('/v1/jurisdictions/')) return { data: [] };
    if (url === '/v1/waitlist/register' && method === 'post') return server.register(data);
    if (url === '/auth/resend-verification') return { data: {} };
    throw new Error(`unexpected ${method} ${url}`);
  });
};

const calls = (prefix, method) => apiCall.mock.calls
  .map(([c]) => c)
  .filter((c) => c.url.startsWith(prefix) && (!method || c.method === method));

function renderPage(route = '/waitlist/join') {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[route]}>
      <Routes><Route path="/waitlist/join" element={<WaitlistPage />} /></Routes>
    </MemoryRouter>,
  );
  return { user };
}

const field = (label) => screen.getByLabelText(label);
const submit = () => screen.getByRole('button', { name: /^join (the waitlist|for )|creating your account/i });

async function enterZip(user, zip = '90001', says = 'Your area is Los Angeles, California.') {
  await user.type(field('ZIP code'), zip);
  await screen.findByText(says);
}

async function fillValid(user, { code = 'UNIS-FRIEND', dob = '2000-05-01' } = {}) {
  await enterZip(user);
  await user.type(field('Email'), 'fan@example.com');
  await user.type(field('Username'), 'newfan');
  await user.type(field('Password'), 'password123');
  if (dob) await user.type(field('Date of birth'), dob);
  if (code) await user.type(field('Referral code'), code);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetServer();
  window.scrollTo = vi.fn();
});

// =============================================================================
describe('WaitlistPage — the page', () => {
  it('pitches visitor accounts and shows the form', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Use Unis from anywhere.');
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it('says the choice of listener or artist is permanent, and when artists upload', async () => {
    const { user } = renderPage();
    expect(screen.getByText('This choice is permanent. If you make music, choose Artist.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Artist' }));
    expect(screen.getByText(/upload your songs when your area opens, not today\. This choice is permanent/)).toBeInTheDocument();
  });

  it('starts as a Listener and switches to Artist', async () => {
    const { user } = renderPage();
    const listener = screen.getByRole('button', { name: 'Listener' });
    const artist = screen.getByRole('button', { name: 'Artist' });
    expect(listener).toHaveAttribute('aria-pressed', 'true');
    await user.click(artist);
    expect(artist).toHaveAttribute('aria-pressed', 'true');
    expect(listener).toHaveAttribute('aria-pressed', 'false');
  });

  it('links Harlem residents to the resident sign-up', () => {
    renderPage();
    const links = screen.getAllByRole('link', { name: /sign up as a resident/i });
    expect(links[0]).toHaveAttribute('href', '/login?signup=1');
  });

  it('links the Terms and Privacy Policy', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms');
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
  });

  it('the logo goes back to the map', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Unis waitlist' })).toHaveAttribute('href', '/waitlist');
  });
});

// =============================================================================
describe('WaitlistPage — ZIP code', () => {
  it.each([
    ['12601', 'Your area is Poughkeepsie, New York.'],
    ['14211', 'Your area is East Side, Buffalo, New York.'],
  ])('names the area for %s', async (zip, says) => {
    const { user } = renderPage();
    await enterZip(user, zip, says);
  });

  it('says when there is no such ZIP', async () => {
    const { user } = renderPage();
    await user.type(field('ZIP code'), '00000');
    expect(await screen.findByText(/don.t know that ZIP code/i)).toBeInTheDocument();
    expect(field('ZIP code')).toHaveAttribute('aria-invalid', 'true');
  });

  it('opens with the ZIP, code and artist type from the link', async () => {
    renderPage('/waitlist/join?zip=90001&ref=unis-friend&type=artist');
    expect(field('ZIP code')).toHaveValue('90001');
    expect(await screen.findByText('Your area is Los Angeles, California.')).toBeInTheDocument();
    expect(field('Referral code')).toHaveValue('UNIS-FRIEND');
    expect(screen.getByRole('button', { name: 'Artist' })).toHaveAttribute('aria-pressed', 'true');
    // the code from the link is checked straight away
    expect(await screen.findByText('maya gets the credit for bringing you.')).toBeInTheDocument();
  });

  it('sends people in an open area to the resident sign-up', async () => {
    const { user } = renderPage();
    await user.type(field('ZIP code'), '10029');
    expect(await screen.findByText('You live in Harlem. Harlem is open.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign up as a Harlem resident' })).toHaveAttribute('href', '/login?signup=1');
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent('Harlem is open. Sign up as a resident instead.');
    expect(calls('/v1/waitlist/register')).toHaveLength(0);
  });
});

// =============================================================================
describe('WaitlistPage — how close the area is', () => {
  it('asks for a ZIP before showing a count', () => {
    renderPage();
    expect(screen.getByText('Type your ZIP code and the map finds your area.')).toBeInTheDocument();
  });

  it('shows how many more people the area needs', async () => {
    const { user } = renderPage();
    await enterZip(user);
    expect(await screen.findByText('580 more people and Los Angeles can open.')).toBeInTheDocument();
    expect(screen.getByText(/420 of 1,000/)).toBeInTheDocument();
    expect(calls('/v1/waitlist/region-progress')[0].url).toBe('/v1/waitlist/region-progress?state=CA&metro=Los%20Angeles');
  });

  it('never gives a count under 100', async () => {
    server.progress = { signupCount: null, threshold: 1000, progressPercent: null, readyToActivate: false };
    const { user } = renderPage();
    await enterZip(user);
    expect(await screen.findByText(/Under 100 so far/)).toBeInTheDocument();
    expect(screen.getByText('Los Angeles can open at 1,000 people.')).toBeInTheDocument();
  });

  it('says when an area has hit its number', async () => {
    server.progress = { signupCount: 1000, threshold: 1000, progressPercent: 100, readyToActivate: true };
    const { user } = renderPage();
    await enterZip(user);
    expect(await screen.findByText('Los Angeles hit 1,000. It’s in line to open.')).toBeInTheDocument();
  });
});

// =============================================================================
describe('WaitlistPage — checks as you go', () => {
  it('checks the username when you leave the field', async () => {
    const { user } = renderPage();
    await user.type(field('Username'), 'newfan');
    await user.tab();
    expect(await screen.findByText(/^Available\./)).toBeInTheDocument();
  });

  it('says when a username is taken', async () => {
    const { user } = renderPage();
    await user.type(field('Username'), 'takenname');
    await user.tab();
    expect(await screen.findByText('That username is taken. Try another.')).toBeInTheDocument();
    expect(field('Username')).toHaveAttribute('aria-invalid', 'true');
  });

  it('uppercases the referral code and names who gets the credit', async () => {
    const { user } = renderPage();
    await user.type(field('Referral code'), 'unis-friend');
    expect(field('Referral code')).toHaveValue('UNIS-FRIEND');
    await user.tab();
    expect(await screen.findByText('maya gets the credit for bringing you.')).toBeInTheDocument();
  });

  it('flags a code that isn’t valid', async () => {
    const { user } = renderPage();
    await user.type(field('Referral code'), 'NOPE123');
    await user.tab();
    expect(await screen.findByText(/that code isn.t valid/i)).toBeInTheDocument();
    expect(field('Referral code')).toHaveAttribute('aria-invalid', 'true');
  });

  it('doesn’t check codes shorter than 3 characters', async () => {
    const { user } = renderPage();
    await user.type(field('Referral code'), 'AB');
    await user.tab();
    expect(calls('/v1/waitlist/check-referral/')).toHaveLength(0);
  });
});

// =============================================================================
describe('WaitlistPage — what stops a submit', () => {
  it.each([
    ['no ZIP', async () => {}, 'Please enter your 5-digit ZIP code.'],
    ['half a ZIP', async (user) => { await user.type(field('ZIP code'), '126'); }, 'Please enter your 5-digit ZIP code.'],
    ['missing email', async (user) => { await enterZip(user); }, 'Email, username and password are required.'],
  ])('%s', async (_label, setup, message) => {
    const { user } = renderPage();
    await setup(user);
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(calls('/v1/waitlist/register')).toHaveLength(0);
  });

  it('a short password', async () => {
    const { user } = renderPage();
    await fillValid(user);
    await user.clear(field('Password'));
    await user.type(field('Password'), 'short');
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent('Password must be at least 8 characters.');
  });

  it('no date of birth', async () => {
    const { user } = renderPage();
    await fillValid(user, { dob: '' });
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter your date of birth.');
  });

  it('under 13', async () => {
    const { user } = renderPage();
    const year = new Date().getFullYear() - 10;
    await fillValid(user, { dob: `${year}-01-01` });
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent('You need to be 13 or older to join Unis.');
  });

  it('no referral code', async () => {
    const { user } = renderPage();
    await fillValid(user, { code: '' });
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent(/a referral code is required/i);
  });

  it('a code already found invalid', async () => {
    const { user } = renderPage();
    await fillValid(user, { code: 'NOPE123' });
    await user.tab();
    await screen.findByText(/that code isn.t valid/i);
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent(/that code isn.t valid/i);
    expect(calls('/v1/waitlist/register')).toHaveLength(0);
  });

  it('a username already found taken', async () => {
    const { user } = renderPage();
    await fillValid(user);
    await user.clear(field('Username'));
    await user.type(field('Username'), 'takenname');
    await user.tab();
    await screen.findByText('That username is taken. Try another.');
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent('That username is taken. Try another.');
  });

  it('editing a field clears the message', async () => {
    const { user } = renderPage();
    await user.click(submit());
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.type(field('ZIP code'), '9');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

// =============================================================================
describe('WaitlistPage — creating the account', () => {
  it('sends everything the server needs', async () => {
    const { user } = renderPage();
    await fillValid(user);
    await user.click(submit());
    await waitFor(() => expect(calls('/v1/waitlist/register', 'post')).toHaveLength(1));
    expect(calls('/v1/waitlist/register', 'post')[0].data).toEqual({
      email: 'fan@example.com',
      username: 'newfan',
      password: 'password123',
      dateOfBirth: '2000-05-01',
      userType: 'LISTENER',
      zipCode: '90001',
      referredByCode: 'UNIS-FRIEND',
    });
  });

  it('sends the artist type', async () => {
    const { user } = renderPage();
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: 'Artist' }));
    await user.click(submit());
    await waitFor(() => expect(calls('/v1/waitlist/register', 'post')).toHaveLength(1));
    expect(calls('/v1/waitlist/register', 'post')[0].data.userType).toBe('ARTIST');
  });

  it('shows a busy button while it works', async () => {
    let finish;
    server.register = () => new Promise((r) => { finish = r; });
    const { user } = renderPage();
    await fillValid(user);
    await user.click(submit());
    expect(await screen.findByRole('button', { name: 'Creating your account…' })).toBeDisabled();
    finish({ data: { referralCode: 'X', metroRegion: 'Los Angeles', stateCode: 'CA' } });
    await screen.findByText('Check your email');
  });

  it('shows the server’s reason when it fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    server.register = () => Promise.reject({ response: { status: 409, data: { error: 'That email is already on Unis.' } } });
    const { user } = renderPage();
    await fillValid(user);
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('That email is already on Unis.');
  });

  it('falls back to a general message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    server.register = () => Promise.reject(new Error('down'));
    const { user } = renderPage();
    await fillValid(user);
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t create your account/i);
  });
});

// =============================================================================
describe('WaitlistPage — after sign-up', () => {
  async function signUp(extra = {}) {
    server.register = (body) => ({
      data: { referralCode: 'UNIS-NEW01', metroRegion: server.zips[body.zipCode].name, stateCode: 'CA', ...extra },
    });
    const view = renderPage();
    await fillValid(view.user);
    await view.user.click(submit());
    await screen.findByText('Now bring your people');
    return view;
  }

  it('welcomes them in, with their code and how to confirm the email', async () => {
    await signUp();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Los Angeles');
    expect(screen.getByText('You’re one of 420 from')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'You moved it.' })).toBeInTheDocument();
    expect(screen.getByText('UNIS-NEW01')).toBeInTheDocument();
    expect(screen.getByText(/link we sent to fan@example\.com and you’re in/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in to Unis' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(feedback.success).toHaveBeenCalledWith('Your visitor account is ready');
  });

  it('a held sign-up says the spot is held and offers no sign-in yet', async () => {
    await signUp({ visitorHeld: true });
    expect(screen.getByRole('heading', { name: 'Your spot is held.' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in to Unis' })).not.toBeInTheDocument();
    expect(feedback.success).toHaveBeenCalledWith('You’re on the list');
  });

  it('copies the code', async () => {
    const { user } = await signUp();
    // after userEvent.setup(), which installs its own clipboard
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith('UNIS-NEW01');
    expect(feedback.success).toHaveBeenCalledWith('Copied UNIS-NEW01');
  });

  it('shows the code to copy by hand when the clipboard refuses', async () => {
    const { user } = await signUp();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('no')) }, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(feedback.info).toHaveBeenCalledWith('Your code: UNIS-NEW01'));
  });

  it('shares a link with the code', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    const { user } = await signUp();
    await user.click(screen.getByRole('button', { name: 'Share your code' }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({
      url: `${window.location.origin}/waitlist?ref=UNIS-NEW01`,
    }));
    delete navigator.share;
  });

  it('resends the confirmation email', async () => {
    const { user } = await signUp();
    await user.click(screen.getByRole('button', { name: 'Send it again' }));
    await waitFor(() => expect(calls('/auth/resend-verification', 'post')[0].data).toEqual({ email: 'fan@example.com' }));
    expect(feedback.success).toHaveBeenCalledWith('Sent. Check your inbox and spam folder.');
  });

  it('counts the city again, fresh, now that they are in it', async () => {
    await signUp();
    await waitFor(() => expect(calls('/v1/waitlist/region-progress').some((c) => c.useCache === false)).toBe(true));
  });
});

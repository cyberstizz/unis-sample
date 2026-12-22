// src/createAccountWizard.test.jsx
//
// Comprehensive tests for CreateAccountWizard — the largest file in the
// codebase and the registration entry point for every user.
//
// Scope covered:
//   - Step configuration (listener path 7 steps, artist path 8)
//   - Per-step field validation (canProceed gate) for BOTH role branches
//   - Debounced validators (referral, username, email)
//   - Password strength + Show (no confirm field since the Nov 2026 redesign)
//   - Birthday boxes (Month / Day / Year), 13+ gate, under-18 explicit flag
//   - File validation (size, type, extension, error display) for photo,
//     artist photo, audio, and artwork inputs
//   - Location detection via Nominatim (Harlem bounds, dividing line,
//     out-of-bounds waitlist prompt, geocode error)
//   - Support-artist step (load, search filter, jurisdiction filter,
//     empty state, load error, audio preview toggle)
//   - Submit flow — the phased order of operations for BOTH roles:
//       LISTENER: PATCH photo -> POST register
//       ARTIST:   PATCH photo -> POST register -> POST signup-song
//   - Submit error branches: photo 413/415/timeout/generic, register
//     409/generic, song 413/generic, missing signupToken
//   - Success screen ("Check your email") + verification email echo
//   - Partial-success recovery (account created, song failed)
//
// Design note on upload order:
// The wizard uploads the photo BEFORE register (so photoUrl rides in the
// register payload) and the artist song AFTER register (token-authorized,
// no login). Tests lock this in — a "refactor" of the order trips them.
//
// Infra note on the submit tests:
// They mock `apiCall` at the module level rather than going through MSW,
// because the wizard uses multipart FormData and MSW+axios+jsdom hang on
// multipart bodies. Mocking apiCall gives clean call-order/payload assertions.

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './test/mocks/server';
import { callTracker } from './test/mocks/handlers';
import { renderWithProviders } from './test/utils';
import cacheService from './services/cacheService';
import CreateAccountWizard from './createAccountWizard';

const API = 'http://localhost:8080/api';

// The main button changes its words by step (Continue, This is home,
// Support <name>, Create my account…), so tests find it by its test id.
const nextBtn = () => screen.getByTestId('caw-next');

// ─── Mock navigate so we can assert redirect behavior ───
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

// ─── Fake files of controlled size/type ───
const makeFile = (name, type, size) => {
  const blob = new Blob([new Uint8Array(size)], { type });
  return new File([blob], name, { type });
};

const smallPhoto   = () => makeFile('photo.jpg', 'image/jpeg', 100 * 1024); // 100KB
const bigPhoto     = () => makeFile('huge.jpg', 'image/jpeg', 6 * 1024 * 1024); // 6MB (over 5MB)
const badType      = () => makeFile('doc.pdf', 'application/pdf', 100 * 1024);
const smallAudio   = () => makeFile('track.mp3', 'audio/mpeg', 1 * 1024 * 1024); // 1MB
const bigAudio     = () => makeFile('huge.wav', 'audio/wav', 60 * 1024 * 1024); // 60MB (over 50MB)
const smallArtwork = () => makeFile('cover.png', 'image/png', 80 * 1024); // 80KB

describe('CreateAccountWizard', () => {
  beforeEach(() => {
    callTracker.reset();
    mockNavigate.mockClear();
    cacheService.clearAll();
    // restoreAllMocks() (below) resets the directly-assigned HTMLMediaElement
    // mocks from setup.js into bare stubs that return undefined. The audio
    // preview path does `audioRef.current.play().catch(...)`, so play() must
    // return a promise. Re-install the media mocks at the top of every test.
    window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    window.HTMLMediaElement.prototype.pause = vi.fn();
    window.HTMLMediaElement.prototype.load = vi.fn();
  });

  afterEach(() => {
    server.resetHandlers();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  // ========================================================================
  // Shared flow-driving helpers (function declarations are hoisted within
  // this describe closure, so nested describes can use them).
  // ========================================================================
  async function advanceToBasicInfo(user) {
    server.use(
      http.get(`${API}/v1/users/validate-referral/:code`, () =>
        HttpResponse.json({ valid: true, referrerUsername: 'Ref' })
      )
    );
    await user.type(screen.getByPlaceholderText(/HARLEM-JOHN/i), 'GOODCODE');
    await waitFor(
      () => expect(nextBtn()).toBeEnabled(),
      { timeout: 2000 }
    );
    await user.click(nextBtn());
    await screen.findByText(/Claim your/i);
  }

  // Fill the basicInfo fields with valid values; leaves you ON basicInfo.
  async function fillBasicInfo(user, { username = 'testuser', email = 'new@test.com' } = {}) {
    await user.type(screen.getByPlaceholderText(/yourname/i), username);
    await user.type(screen.getByPlaceholderText(/you@email/i), email);
    await user.type(screen.getByPlaceholderText(/At least 8 characters/i), 'Strong123');
    await fillBirthday(user, new Date().getFullYear() - 25);
  }

  // The three birthday boxes (Month select, Day, Year).
  async function fillBirthday(user, year, month = '1', day = '1') {
    await user.selectOptions(screen.getByLabelText('Month'), month);
    await user.type(screen.getByLabelText('Day'), day);
    await user.type(screen.getByLabelText('Year'), String(year));
  }

  // Welcome -> basicInfo -> location -> role (stops on role step).
  async function advanceToRoleStep(user) {
    await advanceToBasicInfo(user);
    await fillBasicInfo(user);

    await waitFor(
      () => expect(nextBtn()).toBeEnabled(),
      { timeout: 3000 }
    );
    await user.click(nextBtn());

    // Location: manual select
    await screen.findByText(/Where.s/i);
    await user.click(screen.getByRole('radio', { name: /^Uptown Harlem/ }));
    await waitFor(
      () => expect(nextBtn()).toBeEnabled(),
      { timeout: 2000 }
    );
    await user.click(nextBtn());

    // Leaving "Your Hood" asks one honest question first (HarlemCheckSheet).
    await passHarlemCheck(user, 'Uptown Harlem');
    await screen.findByText(/Listen or/i);
  }

  async function passHarlemCheck(user, area) {
    await screen.findByRole('heading', { name: new RegExp(`Do you live in ${area}`, 'i') });
    await user.click(screen.getByRole('checkbox', { name: `I live in ${area}` }));
    await user.click(within(screen.getByRole('dialog', { name: /Do you live in/i })).getByRole('button', { name: 'This is home' }));
  }

  // ========================================================================
  // Basic render
  // ========================================================================
  describe('rendering', () => {
    it('returns null when show is false', () => {
      const { container } = renderWithProviders(
        <CreateAccountWizard show={false} onClose={() => {}} />
      );
      expect(container.firstChild).toBeNull();
    });

    it('starts on the welcome step', () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      expect(screen.getByPlaceholderText(/HARLEM-JOHN/i)).toBeInTheDocument();
      expect(nextBtn()).toBeDisabled();
    });

    it('shows correct step progress (1 of 7 before a role is picked)', () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '7');
      expect(screen.getByText(/Step 1 of 7/)).toBeInTheDocument();
    });

    it('close button calls onClose', async () => {
      const onClose = vi.fn();
      renderWithProviders(<CreateAccountWizard show={true} onClose={onClose} />);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /close sign-up/i }));
      expect(onClose).toHaveBeenCalled();
    });
  });

  // ========================================================================
  // Welcome step — referral code validation
  // ========================================================================
  describe('welcome step — referral code', () => {
    it('Continue is disabled until referral code validates', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      expect(nextBtn()).toBeDisabled();
    });

    it('calls the validate-referral endpoint and enables Continue on success', async () => {
      server.use(
        http.get(`${API}/v1/users/validate-referral/:code`, () =>
          HttpResponse.json({ valid: true, referrerUsername: 'Alice' })
        )
      );

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await user.type(screen.getByPlaceholderText(/HARLEM-JOHN/i), 'VALID-CODE');

      await waitFor(
        () => expect(screen.getByText(/Referred by Alice/i)).toBeInTheDocument(),
        { timeout: 2000 }
      );

      expect(nextBtn()).toBeEnabled();
    });

    it('shows invalid-code error when the API returns valid=false', async () => {
      server.use(
        http.get(`${API}/v1/users/validate-referral/:code`, () =>
          HttpResponse.json({ valid: false })
        )
      );

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await user.type(screen.getByPlaceholderText(/HARLEM-JOHN/i), 'BADCODE');

      await waitFor(
        () => expect(screen.getByText(/doesn.t match anyone/i)).toBeInTheDocument(),
        { timeout: 2000 }
      );
      expect(nextBtn()).toBeDisabled();
    });

    it('no longer accepts the retired UNIS-LAUNCH-2024 code when the endpoint throws', async () => {
      server.use(
        http.get(`${API}/v1/users/validate-referral/:code`, () =>
          HttpResponse.error()
        )
      );

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await user.type(screen.getByPlaceholderText(/HARLEM-JOHN/i), 'UNIS-LAUNCH-2024');

      await waitFor(
        () => expect(screen.getByText(/couldn.t check that code/i)).toBeInTheDocument(),
        { timeout: 2000 }
      );
      expect(screen.queryByText(/Welcome early adopter/i)).not.toBeInTheDocument();
      expect(nextBtn()).toBeDisabled();
    });

    it('shows "couldn’t check that code" when endpoint throws', async () => {
      server.use(
        http.get(`${API}/v1/users/validate-referral/:code`, () =>
          HttpResponse.error()
        )
      );

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await user.type(screen.getByPlaceholderText(/HARLEM-JOHN/i), 'SOMECODE');

      await waitFor(
        () => expect(screen.getByText(/couldn.t check that code/i)).toBeInTheDocument(),
        { timeout: 2000 }
      );
      expect(nextBtn()).toBeDisabled();
    });

    it('sends people from outside Harlem to the visitor sign-up', async () => {
      const onClose = vi.fn();
      renderWithProviders(<CreateAccountWizard show={true} onClose={onClose} />);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /not from harlem\? join as a visitor/i }));
      expect(onClose).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('/waitlist/join');
    });

    it('carries the referral code typed so far to the visitor sign-up', async () => {
      const onClose = vi.fn();
      renderWithProviders(<CreateAccountWizard show={true} onClose={onClose} />);
      const user = userEvent.setup();
      await user.type(screen.getByPlaceholderText(/HARLEM-JOHN/i), 'goodcode');
      await user.click(screen.getByRole('button', { name: /not from harlem\? join as a visitor/i }));
      expect(mockNavigate).toHaveBeenCalledWith('/waitlist/join?ref=GOODCODE');
    });
  });

  // ========================================================================
  // basicInfo step — username, email, password, DOB
  // ========================================================================
  describe('basicInfo step', () => {
    it('username validator strips disallowed characters', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      const usernameInput = screen.getByPlaceholderText(/yourname/i);
      await user.type(usernameInput, 'Bad User!@#');
      // lowercased + stripped of non [a-z0-9_]
      expect(usernameInput).toHaveValue('baduser');
    });

    it('calls /check-username and shows "available" confirmation', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await user.type(screen.getByPlaceholderText(/yourname/i), 'freshname');
      await waitFor(
        () => expect(screen.getByText('Yours')).toBeInTheDocument(),
        { timeout: 2000 }
      );
    });

    it('shows "taken" error when backend says unavailable', async () => {
      server.use(
        http.get(`${API}/v1/users/check-username`, () =>
          HttpResponse.json({ available: false })
        )
      );
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await user.type(screen.getByPlaceholderText(/yourname/i), 'takenname');
      await waitFor(
        () => expect(screen.getByText(/@takenname is taken/i)).toBeInTheDocument(),
        { timeout: 2000 }
      );
    });

    it('shows "email already registered" on unavailable email', async () => {
      server.use(
        http.get(`${API}/v1/users/check-email`, () =>
          HttpResponse.json({ available: false })
        )
      );
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await user.type(screen.getByPlaceholderText(/you@email/i), 'dupe@test.com');
      await waitFor(
        () => expect(screen.getByText(/already has a Unis account/i)).toBeInTheDocument(),
        { timeout: 2000 }
      );
    });

    it('rejects an invalid email format before hitting the backend', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await user.type(screen.getByPlaceholderText(/you@email/i), 'not-an-email');
      await waitFor(
        () => expect(screen.getByText(/enter a valid email/i)).toBeInTheDocument(),
        { timeout: 2000 }
      );
    });

    it('rejects passwords under 8 characters', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await user.type(screen.getByPlaceholderText(/At least 8 characters/i), 'short');
      expect(screen.getByText(/^At least 8 characters$/)).toBeInTheDocument();
    });

    it('shows "Strong password" when password meets all rules', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await user.type(screen.getByPlaceholderText(/At least 8 characters/i), 'Strong123');
      expect(screen.getByText(/^Strong$/)).toBeInTheDocument();
    });

    it('suggests adding character classes for a weak-but-long password', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await user.type(screen.getByPlaceholderText(/At least 8 characters/i), 'alllowercase');
      expect(screen.getByText(/Add upper and lower case letters and a number/i)).toBeInTheDocument();
    });

    it('has no confirm field; Show reveals the password and Hide masks it again', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      expect(screen.queryByPlaceholderText(/Re-enter password/i)).not.toBeInTheDocument();
      const pw = screen.getByPlaceholderText(/At least 8 characters/i);
      await user.type(pw, 'Strong123');
      expect(pw).toHaveAttribute('type', 'password');
      await user.click(screen.getByRole('button', { name: 'Show password' }));
      expect(pw).toHaveAttribute('type', 'text');
      await user.click(screen.getByRole('button', { name: 'Hide password' }));
      expect(pw).toHaveAttribute('type', 'password');
    });

    it('rejects users under 13', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await fillBirthday(user, new Date().getFullYear() - 10);
      expect(screen.getByText(/13 or older to join Unis/i)).toBeInTheDocument();
    });

    it('shows minor warning for ages 13-17', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await fillBirthday(user, new Date().getFullYear() - 15);
      expect(screen.getByText(/under 18, so explicit songs are hidden/i)).toBeInTheDocument();
    });

    it('says when the birthday is not a real date', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await fillBirthday(user, 1999, '2', '30');
      expect(screen.getByText(/isn.t a real date/i)).toBeInTheDocument();
    });
  });

  // ========================================================================
  // Location step — the address is checked on the server
  // (POST /v1/waitlist/home-area, US Census geocoder), then "Your Hood" asks
  // one honest question before moving on (HarlemCheckSheet).
  // ========================================================================
  describe('location step — address lookup and the Harlem check', () => {
    async function gotoLocation(user) {
      await advanceToBasicInfo(user);
      await fillBasicInfo(user);
      await waitFor(
        () => expect(nextBtn()).toBeEnabled(),
        { timeout: 3000 }
      );
      await user.click(nextBtn());
      await screen.findByText(/Where.s/i);
    }

    const homeArea = (reply) => server.use(
      http.post(`${API}/v1/waitlist/home-area`, () => reply())
    );

    async function lookUp(user, address) {
      await user.type(screen.getByPlaceholderText(/125th St/i), address);
      await user.click(screen.getByRole('button', { name: /^Find$/ }));
    }

    it.each([
      ['uptown-harlem', 'Uptown Harlem'],
      ['downtown-harlem', 'Downtown Harlem'],
    ])('a Harlem address resolves to its area (%s)', async (area, areaName) => {
      homeArea(() => HttpResponse.json({ found: true, inHarlem: true, area, areaName }));
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await gotoLocation(user);
      await lookUp(user, '125 W 125th St');
      expect(await screen.findByRole('img', { name: new RegExp(`${areaName} highlighted`) })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: new RegExp(`^${areaName}`) })).toHaveAttribute('aria-checked', 'true');
    });

    it('an address outside Harlem offers the visitor sign-up, and "Try again" dismisses it', async () => {
      homeArea(() => HttpResponse.json({ found: true, inHarlem: false }));
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await gotoLocation(user);
      await lookUp(user, 'Los Angeles');
      expect(await screen.findByText(/That address isn.t in Harlem/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Join from my city' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /I do live in Harlem/i }));
      expect(screen.queryByText(/That address isn.t in Harlem/i)).not.toBeInTheDocument();
    });

    it('says when the address can’t be found', async () => {
      homeArea(() => HttpResponse.json({ found: false }));
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await gotoLocation(user);
      await lookUp(user, 'asdfqwer');
      expect(await screen.findByText(/couldn.t find that address/i)).toBeInTheDocument();
    });

    it('falls back to choosing by hand when the lookup fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      homeArea(() => HttpResponse.json({}, { status: 503 }));
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await gotoLocation(user);
      await lookUp(user, '125 St');
      expect(await screen.findByText(/couldn.t check that address right now/i)).toBeInTheDocument();
    });

    it('Continue asks "Do you live in…?" and only goes on once it is ticked', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await gotoLocation(user);
      await user.click(screen.getByRole('radio', { name: /^Downtown Harlem/ }));
      await user.click(nextBtn());

      await screen.findByRole('heading', { name: /Do you live in Downtown Harlem/i });
      expect(screen.getByRole('button', { name: 'Tick the box to continue' })).toBeDisabled();
      await user.click(screen.getByRole('checkbox', { name: 'I live in Downtown Harlem' }));
      await user.click(within(screen.getByRole('dialog', { name: /Do you live in/i })).getByRole('button', { name: 'This is home' }));
      expect(await screen.findByText(/Listen or/i)).toBeInTheDocument();
    });

    it('"Change area" goes back to the area without moving on', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await gotoLocation(user);
      await user.click(screen.getByRole('radio', { name: /^Uptown Harlem/ }));
      await user.click(nextBtn());
      await user.click(await screen.findByRole('button', { name: 'Change area' }));
      expect(screen.queryByRole('heading', { name: /Do you live in/i })).not.toBeInTheDocument();
      expect(screen.getByText(/Where.s/i)).toBeInTheDocument();
    });

    it('"Not from Harlem?" leads to the visitor sign-up with the referral code', async () => {
      const onClose = vi.fn();
      renderWithProviders(<CreateAccountWizard show={true} onClose={onClose} />);
      const user = userEvent.setup();
      await gotoLocation(user);
      await user.click(screen.getByRole('radio', { name: /^Uptown Harlem/ }));
      await user.click(nextBtn());
      await user.click(await screen.findByRole('button', { name: /Not from Harlem/ }));
      await user.click(screen.getByRole('button', { name: 'Continue to visitor sign-up' }));
      expect(onClose).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('/waitlist/join?ref=GOODCODE');
    });
  });

  // ========================================================================
  // Role step + theme picker
  // ========================================================================
  describe('role step', () => {
    it('selecting Artist switches the path to 8 artist steps', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToRoleStep(user);

      await user.click(screen.getByRole('radio', { name: /^Artist/ }));
      expect(nextBtn()).toHaveTextContent('Continue as an artist');
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '8');
    });

    it('theme picker selects the swatch and repaints the sign-up', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToRoleStep(user);

      const purple = screen.getByRole('radio', { name: 'Purple' });
      await user.click(purple);
      expect(purple).toHaveAttribute('aria-checked', 'true');
      // The whole sign-up repaints in the color picked.
      expect(screen.getByRole('dialog')).toHaveAttribute('data-theme', 'purple');
    });
  });

  // ========================================================================
  // File validation — selection-time (Layer 1) across all upload zones
  // ========================================================================
  describe('file validation', () => {
    it('listener photo: shows error for oversized photo', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToRoleStep(user);

      await user.click(screen.getByRole('radio', { name: /^Listener/ }));
      await waitFor(() =>
        expect(nextBtn()).toBeEnabled()
      );
      await user.click(nextBtn());

      await screen.findByText(/Put a/i);
      const input = document.querySelector('input[type="file"]');
      fireEvent.change(input, { target: { files: [bigPhoto()] } });

      expect(screen.getByText(/please choose one under 5MB/i)).toBeInTheDocument();
    });

    it('listener photo: shows error for wrong MIME type', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToRoleStep(user);

      await user.click(screen.getByRole('radio', { name: /^Listener/ }));
      await waitFor(() =>
        expect(nextBtn()).toBeEnabled()
      );
      await user.click(nextBtn());

      await screen.findByText(/Put a/i);
      const input = document.querySelector('input[type="file"]');
      fireEvent.change(input, { target: { files: [badType()] } });

      expect(screen.getByText(/Unsupported file type/i)).toBeInTheDocument();
    });

    it('listener photo: accepts a valid photo and shows the preview', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToRoleStep(user);

      await user.click(screen.getByRole('radio', { name: /^Listener/ }));
      await waitFor(() =>
        expect(nextBtn()).toBeEnabled()
      );
      await user.click(nextBtn());

      await screen.findByText(/Put a/i);
      const input = document.querySelector('input[type="file"]');
      await user.upload(input, smallPhoto());

      expect(screen.queryByText(/please choose one under 5MB/i)).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByAltText('Your profile photo')).toBeInTheDocument());
    });

    it('audio: shows error for oversized audio file on the artist song step', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistSongStep(user);

      const fileInputs = document.querySelectorAll('input[type="file"]');
      // [0] = audio, [1] = artwork
      fireEvent.change(fileInputs[0], { target: { files: [bigAudio()] } });
      expect(screen.getByText(/please choose one under 50MB/i)).toBeInTheDocument();
    });

    it('artwork: shows error for wrong type on the artist song step', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistSongStep(user);

      const fileInputs = document.querySelectorAll('input[type="file"]');
      fireEvent.change(fileInputs[1], { target: { files: [badType()] } });
      expect(screen.getByText(/Unsupported file type/i)).toBeInTheDocument();
    });
  });

  // ========================================================================
  // Artist profile + song upload steps (render + canProceed)
  // ========================================================================
  describe('artist profile + song steps', () => {
    it('artistProfile gates Continue until a photo and genre are chosen (genre offers only Rap, Rock, Pop)', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistProfileStep(user);

      // Nothing chosen yet, and no duplicate genres
      expect(nextBtn()).toBeDisabled();
      expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Rap', 'Rock', 'Pop']);

      const photoInput = document.querySelector('input[type="file"]');
      fireEvent.change(photoInput, { target: { files: [smallPhoto()] } });
      await waitFor(() => expect(screen.getByAltText('Your artist photo')).toBeInTheDocument());

      // Photo only — still disabled (needs genre)
      expect(nextBtn()).toBeDisabled();

      await user.click(screen.getByRole('radio', { name: 'Rock' }));
      await waitFor(() =>
        expect(nextBtn()).toBeEnabled()
      );
    });

    it('songUpload gates Continue until title + audio + artwork + subgenre + mood are present', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistSongStep(user);

      expect(nextBtn()).toBeDisabled();

      await user.type(screen.getByPlaceholderText(/Track name/i), 'My Debut');
      const fileInputs = document.querySelectorAll('input[type="file"]');
      fireEvent.change(fileInputs[0], { target: { files: [smallAudio()] } });
      fireEvent.change(fileInputs[1], { target: { files: [smallArtwork()] } });

      // Title and files alone are no longer enough: a song needs a subgenre
      // and a mood before it can go up.
      const subgenre = await screen.findByLabelText(/^Subgenre/i);
      expect(nextBtn()).toBeDisabled();

      await user.selectOptions(subgenre, 'sg-indie');
      expect(nextBtn()).toBeDisabled();

      await user.click(screen.getByRole('button', { name: 'Hype' }));
      await waitFor(
        () => expect(nextBtn()).toBeEnabled(),
        { timeout: 2000 }
      );
    });

    it('songUpload only offers subgenres from the genre picked on the profile step', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistSongStep(user); // picks Rock

      const subgenre = await screen.findByLabelText(/^Subgenre/i);
      expect(within(subgenre).getByRole('option', { name: 'Indie rock' })).toBeInTheDocument();
      expect(within(subgenre).queryByRole('option', { name: 'Drill' })).not.toBeInTheDocument();
    });

    it('songUpload: Continue with the rights box unticked explains why, and stays on the step', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistSongStep(user);
      await fillSongDetails(user);

      await user.click(nextBtn());
      expect(await screen.findByRole('alert')).toHaveTextContent(/check the box to upload this song/i);
      expect(screen.getByText(/Drop your/i)).toBeInTheDocument();

      // Ticking the box clears the alert and lets the artist move on.
      await user.click(screen.getByRole('checkbox', { name: /all of this is true for this song/i }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await user.click(nextBtn());
      await screen.findByText(/Back an/i);
    });
  });

  // ========================================================================
  // Support-artist step
  // ========================================================================
  describe('support-artist step', () => {
    it('loads artists and lets you search by name', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerSupportStep(user);

      await waitFor(() => {
        expect(document.querySelectorAll('.caw-artist').length).toBe(2);
      }, { timeout: 3000 });

      await user.type(screen.getByPlaceholderText(/Search artists/i), 'Tony');
      await waitFor(() => {
        expect(document.querySelectorAll('.caw-artist').length).toBe(1);
      });
      expect(screen.getByText('Tony Fadd')).toBeInTheDocument();
    });

    it('filters by jurisdiction chip', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerSupportStep(user);

      await waitFor(() => {
        expect(document.querySelectorAll('.caw-artist').length).toBe(2);
      }, { timeout: 3000 });

      await user.click(screen.getByRole('button', { name: /^Downtown$/i }));
      await waitFor(() => {
        expect(document.querySelectorAll('.caw-artist').length).toBe(1);
      });
      expect(screen.getByText('SD Boomin')).toBeInTheDocument();
    });

    it('shows the empty state when no artists are returned', async () => {
      server.use(
        http.get(`${API}/v1/users/artists/active`, () => HttpResponse.json([]))
      );
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerSupportStep(user);

      await waitFor(
        () => expect(screen.getByText(/No artists match that/i)).toBeInTheDocument(),
        { timeout: 3000 }
      );
    });

    it('shows a load error when the artists endpoint fails', async () => {
      server.use(
        http.get(`${API}/v1/users/artists/active`, () => HttpResponse.error())
      );
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerSupportStep(user);

      await waitFor(
        () => expect(screen.getByText(/Could not load artists/i)).toBeInTheDocument(),
        { timeout: 3000 }
      );
    });

    it('toggles audio preview play state for an artist with a default song', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerSupportStep(user);

      await waitFor(() => {
        expect(document.querySelectorAll('.caw-artist').length).toBe(2);
      }, { timeout: 3000 });

      const firstCard = document.querySelector('.caw-artist');
      await user.click(firstCard.querySelector('.caw-artist__cover'));

      await waitFor(() => {
        expect(document.querySelector('.caw-artist.is-now')).toBeTruthy();
      }, { timeout: 3000 });
      // The "Now previewing" bar appears with a Choose button.
      expect(screen.getByRole('region', { name: 'Now previewing' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Choose' }));
      expect(nextBtn()).toHaveTextContent(/^Support /);
    });
  });

  // ========================================================================
  // Submit flow — order of operations (apiCall mocked at module level)
  // ========================================================================
  describe('submit flow — order of operations', () => {
    // Builds a module-level apiCall mock. `overrides` lets a test swap the
    // behavior of a phase (e.g. throw a 413). Validation/list endpoints fall
    // through to the real apiCall so MSW still serves them.
    async function withMockedApiCall(overrides = {}) {
      const axiosModule = await import('./components/axiosInstance');
      const originalApiCall = axiosModule.apiCall;
      const state = { callOrder: [], registerPayload: null, songParams: null };

      const mockApiCall = vi.fn(async (config) => {
        const url = config.url;
        const method = (config.method || 'get').toLowerCase();

        if (url.includes('/validate-referral') || url.includes('/check-username') ||
            url.includes('/check-email') || url.includes('/artists/active') ||
            url.includes('/default-song')) {
          return originalApiCall(config);
        }

        if (url.includes('/profile/photo') && method === 'patch') {
          state.callOrder.push('photo');
          if (overrides.photo) return overrides.photo(config);
          return { data: { photoUrl: '/uploads/avatars/returned-url.jpg' } };
        }
        if (url.includes('/users/register') && method === 'post') {
          state.callOrder.push('register');
          state.registerPayload = config.data;
          if (overrides.register) return overrides.register(config);
          return { data: { userId: 'new-id', role: config.data.role, signupToken: 'tok-123' } };
        }
        if (url.includes('/media/signup-song') && method === 'post') {
          state.callOrder.push('song');
          state.songParams = url;
          state.songData = JSON.parse(config.data.get('song'));
          if (overrides.song) return overrides.song(config);
          return { data: { songId: 'new-song' } };
        }
        return originalApiCall(config);
      });

      vi.spyOn(axiosModule, 'apiCall').mockImplementation(mockApiCall);
      return state;
    }

    it('LISTENER: photo uploaded BEFORE register, photoUrl in register payload', async () => {
      const state = await withMockedApiCall();

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerReview(user);

      await user.click(nextBtn());

      await waitFor(
        () => expect(state.callOrder).toEqual(['photo', 'register']),
        { timeout: 5000 }
      );
      expect(state.registerPayload.photoUrl).toBe('/uploads/avatars/returned-url.jpg');
      expect(state.registerPayload.role).toBe('listener');
      expect(state.registerPayload.username).toBe('testuser');
      expect(state.registerPayload.genreId).toBeNull();
    }, 30000);

    it('LISTENER: success screen shows the verification email', async () => {
      await withMockedApiCall();

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerReview(user);

      await user.click(nextBtn());

      await waitFor(
        () => expect(screen.getByRole('heading', { name: /Check your email/i })).toBeInTheDocument(),
        { timeout: 5000 }
      );
      expect(screen.getByText('new@test.com')).toBeInTheDocument();
      // No code in the answer (an older backend): no empty code card.
      expect(screen.queryByText('Your invite code')).not.toBeInTheDocument();
    }, 30000);

    it('LISTENER: finish screen shows their own invite code and shares the join link', async () => {
      await withMockedApiCall({
        register: () => ({ data: { userId: 'new-id', role: 'listener', referralCode: 'TESTUSER-X7K2Q' } }),
      });
      const share = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', { value: share, configurable: true });
      try {
        renderWithProviders(<CreateAccountWizard show={true} prelaunch onClose={() => {}} />);
        const user = userEvent.setup();
        await advanceToListenerReview(user);
        await user.click(nextBtn());

        expect(await screen.findByText('TESTUSER-X7K2Q', {}, { timeout: 5000 })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Share my invite' }));
        expect(share).toHaveBeenCalledWith(expect.objectContaining({
          url: expect.stringContaining('/join/TESTUSER-X7K2Q'),
        }));
      } finally {
        delete navigator.share;
      }
    }, 30000);

    it('ARTIST: full path runs photo -> register -> signup-song with the token', async () => {
      const state = await withMockedApiCall();

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistReview(user);

      await user.click(nextBtn());

      await waitFor(
        () => expect(state.callOrder).toEqual(['photo', 'register', 'song']),
        { timeout: 8000 }
      );
      expect(state.registerPayload.role).toBe('artist');
      expect(state.registerPayload.genreId).toBeTruthy();
      expect(state.songParams).toContain('signupToken=tok-123');
      // The debut song carries its discovery picks and the rights confirmation.
      expect(state.songData).toMatchObject({
        title: 'My Debut',
        primarySubgenreId: 'sg-indie',
        primaryMoodId: 'mood-hype',
        language: 'en',
        rightsConfirmed: true,
      });

      await waitFor(
        () => expect(screen.getByRole('heading', { name: /Check your email/i })).toBeInTheDocument(),
        { timeout: 5000 }
      );
      expect(screen.getByText(/debut track is attached/i)).toBeInTheDocument();
    }, 40000);

    it('ARTIST: missing signupToken yields partial success (account ok, song deferred)', async () => {
      await withMockedApiCall({
        register: () => ({ data: { userId: 'new-id', role: 'artist' } }), // no signupToken
      });

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistReview(user);

      await user.click(nextBtn());

      await waitFor(
        () => expect(screen.getByRole('heading', { name: /One thing to finish/i })).toBeInTheDocument(),
        { timeout: 8000 }
      );
      expect(screen.getByText(/couldn't prepare the song upload/i)).toBeInTheDocument();
    }, 40000);

    it('ARTIST: song upload 413 yields partial success with a size message', async () => {
      await withMockedApiCall({
        song: () => {
          const err = new Error('413');
          err.response = { status: 413, data: { message: 'Audio too large' } };
          throw err;
        },
      });

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistReview(user);

      await user.click(nextBtn());

      await waitFor(
        () => expect(screen.getByRole('heading', { name: /One thing to finish/i })).toBeInTheDocument(),
        { timeout: 8000 }
      );
      expect(screen.getByText(/audio file was too large/i)).toBeInTheDocument();
    }, 40000);

    it('handles photo upload 413 (too large) with a specific error message', async () => {
      await withMockedApiCall({
        photo: () => {
          const err = new Error('413');
          err.response = { status: 413, data: { message: 'File too large' } };
          throw err;
        },
      });

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerReview(user);

      await user.click(nextBtn());

      await waitFor(
        () => expect(screen.getAllByText(/too large/i).length).toBeGreaterThan(0),
        { timeout: 3000 }
      );
    }, 30000);

    it('handles photo upload 415 (unsupported type) with a format message', async () => {
      await withMockedApiCall({
        photo: () => {
          const err = new Error('415');
          err.response = { status: 415, data: { message: 'Unsupported Media Type' } };
          throw err;
        },
      });

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerReview(user);

      await user.click(nextBtn());

      await waitFor(
        () => expect(screen.getAllByText(/format isn't supported/i).length).toBeGreaterThan(0),
        { timeout: 3000 }
      );
    }, 30000);

    it('handles 409 duplicate account error', async () => {
      await withMockedApiCall({
        register: () => {
          const err = new Error('409');
          err.response = { status: 409, data: { message: 'Email already in use' } };
          throw err;
        },
      });

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerReview(user);

      await user.click(nextBtn());

      await waitFor(
        () => expect(screen.getAllByText(/account.*already exists/i).length).toBeGreaterThan(0),
        { timeout: 3000 }
      );
    }, 30000);

    it('handles a generic register failure with a server-error message', async () => {
      await withMockedApiCall({
        register: () => {
          const err = new Error('500');
          err.response = { status: 500, data: {} };
          throw err;
        },
      });

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerReview(user);

      await user.click(nextBtn());

      await waitFor(
        () => expect(screen.getAllByText(/server error/i).length).toBeGreaterThan(0),
        { timeout: 3000 }
      );
    }, 30000);
  });

  // ========================================================================
  // Flow helpers to reach each terminal step
  // ========================================================================
  async function advanceToListenerSupportStep(user) {
    await advanceToRoleStep(user);
    await user.click(screen.getByRole('radio', { name: /^Listener/ }));
    await waitFor(() =>
      expect(nextBtn()).toBeEnabled()
    );
    await user.click(nextBtn());

    // Listener profile: photo and bio on one step
    await screen.findByText(/Put a/i);
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [smallPhoto()] } });
    await user.type(
      screen.getByLabelText(/Your bio/i),
      'I love discovering new local talent in the community.'
    );
    await waitFor(() =>
      expect(nextBtn()).toBeEnabled()
    );
    await user.click(nextBtn());

    await screen.findByText(/Back an/i);
  }

  async function advanceToArtistProfileStep(user) {
    await advanceToRoleStep(user);
    await user.click(screen.getByRole('radio', { name: /^Artist/ }));
    await waitFor(() =>
      expect(nextBtn()).toBeEnabled()
    );
    await user.click(nextBtn());
    await screen.findByText(/Your artist/i);
  }

  async function advanceToArtistSongStep(user) {
    await advanceToArtistProfileStep(user);
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [smallPhoto()] } });
    await waitFor(() => expect(screen.getByAltText('Your artist photo')).toBeInTheDocument());
    await user.click(screen.getByRole('radio', { name: 'Rock' }));
    await waitFor(() =>
      expect(nextBtn()).toBeEnabled()
    );
    await user.click(nextBtn());
    await screen.findByText(/Drop your/i);
  }

  async function advanceToListenerReview(user) {
    await advanceToListenerSupportStep(user);
    await waitFor(
      () => { expect(document.querySelectorAll('.caw-artist').length).toBeGreaterThan(0); },
      { timeout: 3000 }
    );
    await user.click(document.querySelector('.caw-artist__pick'));
    await waitFor(
      () => expect(nextBtn()).toBeEnabled(),
      { timeout: 2000 }
    );
    await user.click(nextBtn());

    await screen.findByText(/Ready to/i);
    await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Service/i }));
    await waitFor(() =>
      expect(nextBtn()).toBeEnabled()
    );
  }

  // Everything the debut-song step needs before Continue enables: a title,
  // the audio and artwork files, a subgenre and a mood. (advanceToArtistSongStep
  // picks Rock, so the subgenre comes from the Rock list.)
  async function fillSongDetails(user) {
    await user.type(screen.getByPlaceholderText(/Track name/i), 'My Debut');
    const fileInputs = document.querySelectorAll('input[type="file"]');
    fireEvent.change(fileInputs[0], { target: { files: [smallAudio()] } });
    fireEvent.change(fileInputs[1], { target: { files: [smallArtwork()] } });
    await user.selectOptions(await screen.findByLabelText(/^Subgenre/i), 'sg-indie');
    await user.click(screen.getByRole('button', { name: 'Hype' }));
    await waitFor(
      () => expect(nextBtn()).toBeEnabled(),
      { timeout: 2000 }
    );
  }

  async function advanceToArtistReview(user) {
    await advanceToArtistSongStep(user);
    await fillSongDetails(user);
    // The rights box (Terms 3.6) must be ticked for the song to go up.
    await user.click(screen.getByRole('checkbox', { name: /all of this is true for this song/i }));
    await user.click(nextBtn());

    // Support artist
    await screen.findByText(/Back an/i);
    await waitFor(
      () => { expect(document.querySelectorAll('.caw-artist').length).toBeGreaterThan(0); },
      { timeout: 3000 }
    );
    await user.click(document.querySelector('.caw-artist__pick'));
    await waitFor(
      () => expect(nextBtn()).toBeEnabled(),
      { timeout: 2000 }
    );
    await user.click(nextBtn());

    // Review — tick BOTH boxes
    await screen.findByText(/Ready to/i);
    await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Service/i }));
    await user.click(screen.getByRole('checkbox', { name: /I agree to the Artist Upload Agreement/i }));
    await waitFor(() =>
      expect(nextBtn()).toBeEnabled()
    );
  }

  // ========================================================================
  // Additional branch coverage — validation edges, remove-file, audio
  // toggle/mini-player, and the remaining submit error branches.
  // ========================================================================
  describe('additional branch coverage', () => {
    it('username under 3 chars shows the minimum-length hint', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);
      await user.type(screen.getByPlaceholderText(/yourname/i), 'ab');
      await waitFor(
        () => expect(screen.getByText(/at least 3 characters/i)).toBeInTheDocument(),
        { timeout: 2000 }
      );
    });

    it('Continue on the account step waits for a valid birthday', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToBasicInfo(user);

      await user.type(screen.getByPlaceholderText(/yourname/i), 'testuser');
      await user.type(screen.getByPlaceholderText(/you@email/i), 'new@test.com');
      await user.type(screen.getByPlaceholderText(/At least 8 characters/i), 'Strong123');
      await waitFor(() => expect(screen.getByText('Yours')).toBeInTheDocument(), { timeout: 2000 });
      expect(nextBtn()).toBeDisabled();
      await fillBirthday(user, new Date().getFullYear() - 30);
      await waitFor(() => expect(nextBtn()).toBeEnabled(), { timeout: 2000 });
    });

    it('listener photo and bio are optional: the button reads Skip for now until one is added', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToRoleStep(user);
      await user.click(screen.getByRole('radio', { name: /^Listener/ }));
      await user.click(nextBtn());
      await screen.findByText(/Put a/i);
      expect(nextBtn()).toBeEnabled();
      expect(nextBtn()).toHaveTextContent('Skip for now');

      await user.type(screen.getByLabelText(/Your bio/i), 'Short');
      expect(nextBtn()).toBeEnabled();
      expect(nextBtn()).toHaveTextContent('Continue');

      await user.clear(screen.getByLabelText(/Your bio/i));
      await user.click(nextBtn());
      expect(await screen.findByText(/Back an/i)).toBeInTheDocument();
    });

    it('artist photo: rejects a wrong MIME type at selection', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistProfileStep(user);
      fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [badType()] } });
      expect(screen.getByText(/Unsupported file type/i)).toBeInTheDocument();
    });

    it('removing a selected listener photo clears the preview', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToRoleStep(user);
      await user.click(screen.getByRole('radio', { name: /^Listener/ }));
      await user.click(nextBtn());
      await screen.findByText(/Put a/i);

      fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [smallPhoto()] } });
      await waitFor(() => expect(screen.getByAltText('Your profile photo')).toBeInTheDocument());

      await user.click(screen.getByRole('button', { name: 'Remove photo' }));
      expect(screen.queryByAltText('Your profile photo')).not.toBeInTheDocument();
    });

    it('audio preview pauses when the same artist is clicked twice', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerSupportStep(user);
      await waitFor(() => { expect(document.querySelectorAll('.caw-artist').length).toBe(2); }, { timeout: 3000 });

      const card = document.querySelector('.caw-artist');
      await user.click(card.querySelector('.caw-artist__cover'));
      await waitFor(() => expect(card.querySelector('.caw-eq')).toBeTruthy(), { timeout: 3000 });

      // Second click on the same artist pauses
      await user.click(card.querySelector('.caw-artist__cover'));
      await waitFor(() => expect(card.querySelector('.caw-eq')).toBeFalsy(), { timeout: 3000 });
    });

    it('the "Now previewing" bar pauses the preview', async () => {
      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerSupportStep(user);
      await waitFor(() => { expect(document.querySelectorAll('.caw-artist').length).toBe(2); }, { timeout: 3000 });

      await user.click(document.querySelector('.caw-artist .caw-artist__cover'));
      await screen.findByRole('region', { name: 'Now previewing' });
      await user.click(screen.getByRole('button', { name: 'Pause preview' }));
      expect(screen.getByRole('button', { name: 'Play preview' })).toBeInTheDocument();
    });

    it('submit: photo timeout (ECONNABORTED) shows the timed-out message', async () => {
      const axiosModule = await import('./components/axiosInstance');
      const originalApiCall = axiosModule.apiCall;
      vi.spyOn(axiosModule, 'apiCall').mockImplementation(async (config) => {
        const url = config.url;
        const method = (config.method || 'get').toLowerCase();
        if (url.includes('/profile/photo') && method === 'patch') {
          const err = new Error('timeout');
          err.code = 'ECONNABORTED';
          err.response = undefined;
          throw err;
        }
        return originalApiCall(config);
      });

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToListenerReview(user);
      await user.click(nextBtn());

      await waitFor(
        () => expect(screen.getAllByText(/timed out/i).length).toBeGreaterThan(0),
        { timeout: 3000 }
      );
    }, 30000);

    it('submit: generic song failure shows a server-error detail', async () => {
      const axiosModule = await import('./components/axiosInstance');
      const originalApiCall = axiosModule.apiCall;
      vi.spyOn(axiosModule, 'apiCall').mockImplementation(async (config) => {
        const url = config.url;
        const method = (config.method || 'get').toLowerCase();
        if (url.includes('/validate-referral') || url.includes('/check-username') ||
            url.includes('/check-email') || url.includes('/artists/active') ||
            url.includes('/default-song')) {
          return originalApiCall(config);
        }
        if (url.includes('/profile/photo') && method === 'patch') {
          return { data: { photoUrl: '/uploads/x.jpg' } };
        }
        if (url.includes('/users/register') && method === 'post') {
          return { data: { userId: 'id', role: 'artist', signupToken: 'tok' } };
        }
        if (url.includes('/media/signup-song') && method === 'post') {
          const err = new Error('boom');
          err.response = { status: 500, data: {} };
          throw err;
        }
        return originalApiCall(config);
      });

      renderWithProviders(<CreateAccountWizard show={true} onClose={() => {}} />);
      const user = userEvent.setup();
      await advanceToArtistReview(user);
      await user.click(nextBtn());

      await waitFor(
        () => expect(screen.getByText(/a server error occurred/i)).toBeInTheDocument(),
        { timeout: 5000 }
      );
    }, 40000);
  });

  // ========================================================================
  // Known gap documentation
  // ========================================================================
  describe('known gaps', () => {
    it.todo('[GAP] song upload does not collect downloadPolicy / downloadPrice yet');
  });
});
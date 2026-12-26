// src/pages/Login.test.jsx
//
// Tests for the login page (Dec 2026 redesign, canvas "Unis login redesign").
// Before launch this form is only reachable at the secret backstage path;
// signing in THERE is what grants the backstage pass.
//
// Covers:
//   • the form: labelled fields, autocomplete, Show/Hide, busy state, what is
//     sent to login()
//   • success → home; every failure says what to do next: wrong password
//     (keeps the email, clears the password), too many tries, anything else
//   • an unverified email: "Check your inbox" with Resend (this used to show
//     nothing at all)
//   • backstage pass: granted only when signing in on the backstage path
//   • staff accounts: the two-factor step, completing and cancelling it
//   • waitlisted and held accounts: the panel, progress, copy code, back
//   • "Sign up free" (and ?signup=1), "Forgot password?", guest browsing
//
// useAuth, apiCall, the wizards and the two-factor panel are stubbed.

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./Login.scss', () => ({}));

const { auth, navigateSpy, feedback, backstage, api } = vi.hoisted(() => ({
  auth: { login: vi.fn(), completeLogin: vi.fn() },
  navigateSpy: vi.fn(),
  feedback: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  backstage: { isBackstagePath: vi.fn(() => false), grantBackstagePass: vi.fn() },
  api: { apiCall: vi.fn() },
}));

vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../context/FeedbackContext', async (importOriginal) => ({
  ...(await importOriginal()),
  useFeedback: () => feedback,
}));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigateSpy,
}));
vi.mock('../prelaunch/prelaunchConfig', () => backstage);
vi.mock('../components/axiosInstance', () => api);

vi.mock('../createAccountWizard', () => ({
  default: ({ show, onClose, onSuccess }) => (show ? (
    <div data-testid="signup-wizard">
      <button onClick={onSuccess}>wizard-success</button>
      <button onClick={onClose}>wizard-close</button>
    </div>
  ) : null),
}));
vi.mock('../forgotPasswordWizard', () => ({
  default: ({ show, onClose }) => (show ? (
    <div data-testid="forgot-wizard"><button onClick={onClose}>forgot-close</button></div>
  ) : null),
}));
vi.mock('../components/AdminTwoFactor', () => ({
  default: ({ mfa, onComplete, onCancel }) => (
    <div data-testid="two-factor" data-setup={String(!!mfa.setupRequired)} data-token={mfa.mfaToken}>
      <button onClick={() => onComplete('session-token')}>2fa-complete</button>
      <button onClick={onCancel}>2fa-cancel</button>
    </div>
  ),
}));

import Login from './Login';

const WAITLIST = {
  waitlist: true,
  username: 'maya',
  metroRegion: 'Atlanta',
  stateName: 'Georgia',
  referralCode: 'MAYA-7Q2',
  regionSignupCount: 250,
  regionThreshold: 1000,
};

function renderLogin(path = '/login') {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={[path]}><Login /></MemoryRouter>);
  return { user };
}

const emailBox = () => screen.getByLabelText('Email');
const passwordBox = () => screen.getByLabelText('Password');
const loginButton = () => screen.getByRole('button', { name: /^log in$|logging in/i });
const alertBox = () => screen.findByRole('alert');

async function signIn(user, email = 'charles@example.com', password = 'hunter22') {
  await user.type(emailBox(), email);
  await user.type(passwordBox(), password);
  await user.click(loginButton());
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.login.mockResolvedValue({ success: true, userId: 'user-1' });
  auth.completeLogin.mockResolvedValue({ success: true });
  backstage.isBackstagePath.mockReturnValue(false);
  api.apiCall.mockResolvedValue({ data: {} });
});

afterEach(() => {
  vi.useRealTimers();
});

// ===========================================================================
describe('Login — the form', () => {
  it('has labelled email and password fields that browsers and password managers can fill', () => {
    renderLogin();
    expect(emailBox()).toBeRequired();
    expect(emailBox()).toHaveAttribute('type', 'email');
    expect(emailBox()).toHaveAttribute('autocomplete', 'email');
    expect(passwordBox()).toBeRequired();
    expect(passwordBox()).toHaveAttribute('type', 'password');
    expect(passwordBox()).toHaveAttribute('autocomplete', 'current-password');
  });

  it('offers the other ways forward: Forgot password?, Sign up free, Browse as a guest', () => {
    renderLogin();
    expect(screen.getByRole('button', { name: 'Forgot password?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign up free' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Browse as a guest' })).toBeInTheDocument();
  });

  it('Show and Hide reveal the password', async () => {
    const { user } = renderLogin();
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordBox()).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordBox()).toHaveAttribute('type', 'password');
  });

  it('sends the email (trimmed) and password to login()', async () => {
    const { user } = renderLogin();
    await signIn(user, '  charles@example.com ');
    expect(auth.login).toHaveBeenCalledWith({ email: 'charles@example.com', password: 'hunter22' });
  });

  it('does not submit with an empty field', async () => {
    const { user } = renderLogin();
    await user.type(emailBox(), 'charles@example.com');
    await user.click(loginButton());
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('locks the form and says "Logging in…" while signing in', async () => {
    let finish;
    auth.login.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { user } = renderLogin();
    await signIn(user);

    expect(loginButton()).toHaveTextContent('Logging in…');
    expect(loginButton()).toBeDisabled();
    expect(emailBox()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sign up free' })).toBeDisabled();

    await act(async () => { finish({ success: false, error: 'Invalid email or password' }); });
    expect(loginButton()).toBeEnabled();
  });

  it('shows the Unis wordmark and the footer links', () => {
    renderLogin();
    expect(screen.getAllByRole('img', { name: 'Unis' }).length).toBeGreaterThan(0);
    expect(screen.getByText('© 2026 Unis Music Corporation')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms');
  });
});

// ===========================================================================
describe('Login — success and failure', () => {
  it('goes home after a successful sign-in', async () => {
    const { user } = renderLogin();
    await signIn(user);
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('/'));
  });

  it('a wrong password says so, keeps the email and clears the password', async () => {
    auth.login.mockResolvedValue({ success: false, error: 'Invalid email or password' });
    const { user } = renderLogin();
    await signIn(user);
    const alert = await alertBox();
    expect(alert).toHaveTextContent('That email and password don’t match. Try again, or reset your password.');
    expect(emailBox()).toHaveValue('charles@example.com');
    expect(passwordBox()).toHaveValue('');
    expect(passwordBox()).toHaveAttribute('aria-invalid', 'true');
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('"reset your password" in the message opens the reset wizard', async () => {
    auth.login.mockResolvedValue({ success: false, error: 'Invalid email or password' });
    const { user } = renderLogin();
    await signIn(user);
    await user.click(within(await alertBox()).getByRole('button', { name: 'reset your password' }));
    expect(screen.getByTestId('forgot-wizard')).toBeInTheDocument();
  });

  it('too many tries: shows how long to wait, with the reset link', async () => {
    auth.login.mockResolvedValue({ success: false, error: 'Too many attempts. Try again in 15 minutes.' });
    const { user } = renderLogin();
    await signIn(user);
    const alert = await alertBox();
    expect(alert).toHaveTextContent('Too many attempts. Try again in 15 minutes. You can also reset your password.');
    expect(alert).toHaveClass('lg-alert--wait');
  });

  it('any other failure shows its reason, or a plain fallback', async () => {
    auth.login.mockResolvedValueOnce({ success: false, error: 'Server is down' });
    const { user } = renderLogin();
    await signIn(user);
    expect(await alertBox()).toHaveTextContent('Server is down');

    auth.login.mockResolvedValueOnce({ success: false });
    await user.type(passwordBox(), 'x');
    await user.click(loginButton());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Please try again.'));
  });

  it('a new attempt clears the old error', async () => {
    auth.login.mockResolvedValueOnce({ success: false, error: 'Invalid email or password' });
    const { user } = renderLogin();
    await signIn(user);
    await alertBox();

    await user.type(passwordBox(), 'right-one');
    await user.click(loginButton());
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('/'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

// ===========================================================================
describe('Login — email not verified', () => {
  beforeEach(() => {
    auth.login.mockResolvedValue({ success: false, error: 'x', data: { unverified: true, email: 'charles@example.com' } });
  });

  it('says to check the inbox, in place of the form, with no error and no redirect', async () => {
    const { user } = renderLogin();
    await signIn(user);
    expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeInTheDocument();
    expect(screen.getByText('charles@example.com')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('Resend the email sends the link again and says so', async () => {
    const { user } = renderLogin();
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Resend the email' }));
    expect(api.apiCall).toHaveBeenCalledWith({
      url: '/auth/resend-verification', method: 'post', data: { email: 'charles@example.com' },
    });
    expect(await screen.findByText('Sent. It can take a minute, so check spam too.')).toBeInTheDocument();
    expect(feedback.success).toHaveBeenCalledWith('Verification email sent');
  });

  it('says so when the resend fails', async () => {
    api.apiCall.mockRejectedValue(new Error('down'));
    const { user } = renderLogin();
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Resend the email' }));
    expect(await screen.findByText('Couldn’t resend right now. Try again shortly.')).toBeInTheDocument();
    expect(feedback.error).toHaveBeenCalled();
  });

  it('"Use a different email" returns to the form with the password cleared', async () => {
    const { user } = renderLogin();
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Use a different email' }));
    expect(emailBox()).toHaveValue('charles@example.com');
    expect(passwordBox()).toHaveValue('');
  });
});

// ===========================================================================
describe('Login — backstage pass', () => {
  it('signing in on the backstage page grants the pass to that account', async () => {
    backstage.isBackstagePath.mockReturnValue(true);
    const { user } = renderLogin();
    await signIn(user);
    await waitFor(() => expect(backstage.grantBackstagePass).toHaveBeenCalledWith('user-1'));
    expect(navigateSpy).toHaveBeenCalledWith('/');
  });

  it('signing in anywhere else grants no pass', async () => {
    const { user } = renderLogin();
    await signIn(user);
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('/'));
    expect(backstage.grantBackstagePass).not.toHaveBeenCalled();
  });

  it('a failed sign-in on the backstage page grants no pass', async () => {
    backstage.isBackstagePath.mockReturnValue(true);
    auth.login.mockResolvedValue({ success: false, error: 'Invalid email or password' });
    const { user } = renderLogin();
    await signIn(user);
    await alertBox();
    expect(backstage.grantBackstagePass).not.toHaveBeenCalled();
  });
});

// ===========================================================================
describe('Login — staff two-factor', () => {
  beforeEach(() => {
    auth.login.mockResolvedValue({ success: false, mfa: { setupRequired: false, mfaToken: 'mfa-abc' } });
  });

  it('shows the two-factor step in place of the form', async () => {
    const { user } = renderLogin();
    await signIn(user);
    const panel = await screen.findByTestId('two-factor');
    expect(panel).toHaveAttribute('data-token', 'mfa-abc');
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('passes on whether the authenticator still has to be set up', async () => {
    auth.login.mockResolvedValue({ success: false, mfa: { setupRequired: true, mfaToken: 'mfa-abc' } });
    const { user } = renderLogin();
    await signIn(user);
    expect(await screen.findByTestId('two-factor')).toHaveAttribute('data-setup', 'true');
  });

  it('finishing the step completes the sign-in and goes home', async () => {
    const { user } = renderLogin();
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: '2fa-complete' }));
    await waitFor(() => expect(auth.completeLogin).toHaveBeenCalledWith('session-token'));
    expect(navigateSpy).toHaveBeenCalledWith('/');
  });

  it('if completing fails, the form comes back with the reason', async () => {
    auth.completeLogin.mockResolvedValue({ success: false, error: 'Code expired' });
    const { user } = renderLogin();
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: '2fa-complete' }));

    expect(await alertBox()).toHaveTextContent('Code expired');
    expect(screen.queryByTestId('two-factor')).not.toBeInTheDocument();
    expect(emailBox()).toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('cancelling returns to the form with the password cleared', async () => {
    const { user } = renderLogin();
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: '2fa-cancel' }));

    expect(screen.queryByTestId('two-factor')).not.toBeInTheDocument();
    expect(passwordBox()).toHaveValue('');
    expect(emailBox()).toHaveValue('charles@example.com');
  });
});

// ===========================================================================
describe('Login — waitlisted accounts', () => {
  beforeEach(() => {
    auth.login.mockResolvedValue({ success: false, error: 'Waitlisted', data: WAITLIST });
  });

  it('shows the waitlist panel instead of an error', async () => {
    const { user } = renderLogin();
    await signIn(user);
    expect(await screen.findByRole('heading', { name: 'You’re on the waitlist, maya' })).toBeInTheDocument();
    expect(screen.getByText('Atlanta')).toBeInTheDocument();
    expect(screen.getByText('Georgia')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('a held visitor is told their spot is held', async () => {
    auth.login.mockResolvedValue({ success: false, data: { ...WAITLIST, held: true } });
    const { user } = renderLogin();
    await signIn(user);
    expect(await screen.findByRole('heading', { name: 'You’re on the list, Atlanta' })).toBeInTheDocument();
  });

  it('shows their referral code and how close the region is to opening', async () => {
    const { user } = renderLogin();
    await signIn(user);
    expect(await screen.findByText('MAYA-7Q2')).toBeInTheDocument();
    expect(screen.getByText('250 of 1,000 sign-ups')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Sign-ups in your area' })).toHaveAttribute('aria-valuenow', '25');
  });

  it('gives no count while the region is under 100', async () => {
    auth.login.mockResolvedValue({ success: false, data: { ...WAITLIST, regionSignupCount: null } });
    const { user } = renderLogin();
    await signIn(user);
    expect(await screen.findByText('Under 100 sign-ups so far. It can open at 1,000.')).toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('never shows more than 100%', async () => {
    auth.login.mockResolvedValue({ success: false, data: { ...WAITLIST, regionSignupCount: 1500 } });
    const { user } = renderLogin();
    await signIn(user);
    expect(await screen.findByText('100%')).toBeInTheDocument();
  });

  it('copies the referral code and confirms for two seconds', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const { user } = renderLogin();
    await signIn(user);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(await screen.findByRole('button', { name: 'Copy your code' }));

    expect(writeText).toHaveBeenCalledWith('MAYA-7Q2');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(feedback.success).toHaveBeenCalledWith('Code copied');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copy your code' })).toBeInTheDocument(), { timeout: 3000 });
  });

  it('shows the code to copy by hand when the clipboard refuses', async () => {
    const { user } = renderLogin();
    await signIn(user);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true,
    });
    await user.click(await screen.findByRole('button', { name: 'Copy your code' }));
    await waitFor(() => expect(feedback.info).toHaveBeenCalledWith('Copy your code: MAYA-7Q2'));
  });

  it('Back to log in returns to the form', async () => {
    const { user } = renderLogin();
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Back to log in' }));
    expect(emailBox()).toBeInTheDocument();
    expect(screen.queryByText('MAYA-7Q2')).not.toBeInTheDocument();
  });
});

// ===========================================================================
describe('Login — other ways forward', () => {
  it('Sign up free opens the sign-up wizard', async () => {
    const { user } = renderLogin();
    expect(screen.queryByTestId('signup-wizard')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign up free' }));
    expect(screen.getByTestId('signup-wizard')).toBeInTheDocument();
  });

  it('?signup=1 opens the wizard straight away (poster and QR links)', () => {
    renderLogin('/login?signup=1');
    expect(screen.getByTestId('signup-wizard')).toBeInTheDocument();
  });

  it('finishing sign-up goes to the feed', async () => {
    const { user } = renderLogin('/login?signup=1');
    await user.click(screen.getByRole('button', { name: 'wizard-success' }));
    expect(navigateSpy).toHaveBeenCalledWith('/feed');
    expect(screen.queryByTestId('signup-wizard')).not.toBeInTheDocument();
  });

  it('closing the wizard stays on the login page', async () => {
    const { user } = renderLogin('/login?signup=1');
    await user.click(screen.getByRole('button', { name: 'wizard-close' }));
    expect(screen.queryByTestId('signup-wizard')).not.toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('Forgot password? opens and closes the reset wizard', async () => {
    const { user } = renderLogin();
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByTestId('forgot-wizard')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'forgot-close' }));
    expect(screen.queryByTestId('forgot-wizard')).not.toBeInTheDocument();
  });

  it('Browse as a guest goes home without signing in', async () => {
    const { user } = renderLogin();
    await user.click(screen.getByRole('button', { name: 'Browse as a guest' }));
    expect(navigateSpy).toHaveBeenCalledWith('/');
    expect(auth.login).not.toHaveBeenCalled();
  });
});

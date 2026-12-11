// src/prelaunch/FindMyCode.test.jsx
//
// "Find your invite code" on the Coming soon page: someone who signed up and
// lost their code gets it back.
//
// Covers:
//   • nothing shows until it's opened
//   • email + password → the code, big, with a scannable code, Share and Copy
//   • a wrong password shows the server's own words; empty fields never call it
//   • the password is forgotten once the code shows, and when the sheet closes
//   • "Email me my code" → the same "check your inbox" answer
//   • Escape, X and Done close it

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('./FindMyCode.scss', () => ({}));

const { post, feedback } = vi.hoisted(() => ({
  post: vi.fn(),
  feedback: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
}));
vi.mock('../components/axiosInstance', () => ({ default: { post } }));
vi.mock('../context/FeedbackContext', async (importOriginal) => ({
  ...(await importOriginal()),
  useFeedback: () => feedback,
}));

import FindMyCode from './FindMyCode';
import { joinLink } from '../utils/referralLink';

function setup(open = true) {
  const user = userEvent.setup();
  const onClose = vi.fn();
  const utils = render(<FindMyCode open={open} onClose={onClose} />);
  return { user, onClose, ...utils };
}

async function signIn(user, email = 'kay@example.com', password = 'hunter22!') {
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Show my code' }));
}

const badRequest = (message) => Object.assign(new Error(message), {
  response: { status: 400, data: { error: message, message } },
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('FindMyCode — opening', () => {
  it('shows nothing until it is opened', () => {
    setup(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens on the email-and-password step', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Find your code' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  });
});

describe('FindMyCode — email and password', () => {
  it('shows the code on the spot, with a scannable code and the join link', async () => {
    post.mockResolvedValueOnce({ data: { username: 'kaybeats', referralCode: 'KAYB24' } });
    const { user } = setup();
    await signIn(user);

    expect(post).toHaveBeenCalledWith('/auth/my-invite-code', { email: 'kay@example.com', password: 'hunter22!' });
    expect(screen.getByRole('heading', { name: 'Here’s your code, @kaybeats.' })).toBeInTheDocument();
    expect(screen.getByText('KAYB24')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /scannable code/i })).toBeInTheDocument();
    expect(screen.getByText(/join at .*\/join\/KAYB24/)).toBeInTheDocument();
  });

  it('Copy link copies the join link and says so', async () => {
    post.mockResolvedValueOnce({ data: { username: 'kaybeats', referralCode: 'KAYB24' } });
    const { user } = setup();
    await signIn(user);
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(screen.getByRole('button', { name: 'Copy link' }));

    expect(write).toHaveBeenCalledWith(joinLink('KAYB24'));
    expect(feedback.success).toHaveBeenCalledWith('Invite link copied');
  });

  it('Share my invite opens the phone’s share sheet with the link', async () => {
    post.mockResolvedValueOnce({ data: { username: 'kaybeats', referralCode: 'KAYB24' } });
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    const { user } = setup();
    await signIn(user);
    await user.click(screen.getByRole('button', { name: 'Share my invite' }));

    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: joinLink('KAYB24') }));
    delete navigator.share;
  });

  it('a wrong password shows the server’s own words, and stays on the form', async () => {
    post.mockRejectedValueOnce(badRequest('That email and password don’t match.'));
    const { user } = setup();
    await signIn(user);

    expect(screen.getByRole('alert')).toHaveTextContent('That email and password don’t match.');
    expect(screen.getByRole('button', { name: 'Show my code' })).toBeInTheDocument();
  });

  it('empty fields never reach the server', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Show my code' }));
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the email and password you signed up with.');
  });

  it('forgets the password once the code shows', async () => {
    post.mockResolvedValueOnce({ data: { username: 'kaybeats', referralCode: 'KAYB24' } });
    const { user, rerender } = setup();
    await signIn(user);
    rerender(<FindMyCode open={false} onClose={vi.fn()} />);
    rerender(<FindMyCode open onClose={vi.fn()} />);
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });
});

describe('FindMyCode — email me my code', () => {
  it('sends it to the email typed, and gives the same answer either way', async () => {
    post.mockResolvedValueOnce({ data: { message: 'If that email has a Unis account, your code is on its way.' } });
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Forgot your password? Email me my code' }));
    await user.type(screen.getByLabelText('Email'), 'kay@example.com');
    await user.click(screen.getByRole('button', { name: 'Email my code' }));

    expect(post).toHaveBeenCalledWith('/auth/email-my-invite-code', { email: 'kay@example.com' });
    expect(screen.getByRole('heading', { name: 'Check your inbox' })).toBeInTheDocument();
  });

  it('keeps the email typed on the first step', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('Email'), 'kay@example.com');
    await user.click(screen.getByRole('button', { name: 'Forgot your password? Email me my code' }));
    expect(screen.getByLabelText('Email')).toHaveValue('kay@example.com');
  });

  it('Back returns to the email-and-password step', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Forgot your password? Email me my code' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Show my code' })).toBeInTheDocument();
  });
});

describe('FindMyCode — closing', () => {
  it('Escape closes it', async () => {
    const { user, onClose } = setup();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('the X closes it', async () => {
    const { user, onClose } = setup();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('Done closes it after the code shows', async () => {
    post.mockResolvedValueOnce({ data: { username: 'kaybeats', referralCode: 'KAYB24' } });
    const { user, onClose } = setup();
    await signIn(user);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });
});

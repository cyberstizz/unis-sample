// src/prelaunch/ExplainerVideo.test.jsx
//
// The "What is Unis?" button and its pop-up player on the Coming soon page.
//
// Covers:
//   • the button says what it is, and opens a labelled dialog with the video
//   • the video starts playing when it opens (the tap allows sound)
//   • X, Escape and a tap outside close it, and the video stops
//   • when the video ends: the end card, Sign up (closes it and opens
//     sign-up), Watch again (back to the start, playing)

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('./ExplainerVideo.scss', () => ({}));
vi.mock('../components/UnisWordmark', () => ({ default: () => <span data-testid="wordmark" /> }));

import ExplainerVideo from './ExplainerVideo';

const SRC = 'https://media.unismusic.com/what-is-unis.mp4';
const POSTER = 'https://media.unismusic.com/what-is-unis.jpg';

let play;
let pause;

beforeEach(() => {
  play = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  pause = vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function setup(props = {}) {
  const user = userEvent.setup();
  const onSignup = vi.fn();
  render(<ExplainerVideo src={SRC} poster={POSTER} onSignup={onSignup} {...props} />);
  return { user, onSignup };
}

const openButton = () => screen.getByRole('button', { name: /watch what is unis/i });

describe('ExplainerVideo — the button', () => {
  it('says what it is, and nothing is open yet', () => {
    setup();
    expect(openButton()).toHaveTextContent('What is Unis?');
    expect(openButton()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the video in a dialog and starts playing', async () => {
    const { user } = setup();
    await user.click(openButton());

    const dialog = screen.getByRole('dialog', { name: /what is unis/i });
    const video = dialog.querySelector('video');
    expect(video).toHaveAttribute('src', SRC);
    expect(video).toHaveAttribute('poster', POSTER);
    expect(video).toHaveAttribute('playsinline');
    expect(play).toHaveBeenCalled();
  });

  it('works without a cover image', async () => {
    const { user } = setup({ poster: null });
    await user.click(openButton());
    expect(screen.getByRole('dialog').querySelector('video')).not.toHaveAttribute('poster');
  });
});

describe('ExplainerVideo — closing', () => {
  it('the X closes it and stops the video', async () => {
    const { user } = setup();
    await user.click(openButton());
    await user.click(screen.getByRole('button', { name: 'Close video' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pause).toHaveBeenCalled();
  });

  it('Escape closes it', async () => {
    const { user } = setup();
    await user.click(openButton());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a tap outside the video closes it; a tap on it does not', async () => {
    const { user } = setup();
    await user.click(openButton());
    await user.click(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('dialog').parentElement);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('ExplainerVideo — when it ends', () => {
  async function watchToTheEnd() {
    const ctx = setup();
    await ctx.user.click(openButton());
    fireEvent.ended(screen.getByRole('dialog').querySelector('video'));
    return ctx;
  }

  it('shows the end card with Sign up, Watch again and where to get a code', async () => {
    await watchToTheEnd();
    const end = screen.getByTestId('ev-end');
    expect(end).toHaveTextContent('No code? Ask anyone on Unis, or look for a Unis poster in a Harlem shop.');
    expect(screen.getByRole('button', { name: 'Sign up' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Watch again' })).toBeInTheDocument();
  });

  it('Sign up closes the video and opens sign-up', async () => {
    const { user, onSignup } = await watchToTheEnd();
    await user.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onSignup).toHaveBeenCalledTimes(1);
  });

  it('Watch again hides the end card and plays from the start', async () => {
    const { user } = await watchToTheEnd();
    play.mockClear();
    await user.click(screen.getByRole('button', { name: 'Watch again' }));
    expect(screen.queryByTestId('ev-end')).not.toBeInTheDocument();
    expect(play).toHaveBeenCalled();
  });

  it('opening it again starts without the end card', async () => {
    const { user } = await watchToTheEnd();
    await user.click(screen.getByRole('button', { name: 'Close video' }));
    await user.click(openButton());
    expect(screen.queryByTestId('ev-end')).not.toBeInTheDocument();
  });
});

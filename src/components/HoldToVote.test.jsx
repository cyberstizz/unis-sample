// src/components/HoldToVote.test.jsx — press and hold to vote.
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import HoldToVote from './HoldToVote';

const setup = (props = {}) => {
  const onConfirm = vi.fn();
  render(<HoldToVote label="Hold to vote" name="Nova Reign" onConfirm={onConfirm} hintId="hint" {...props} />);
  return { onConfirm, btn: () => screen.getByRole('button') };
};

const advance = (ms) => act(() => { vi.advanceTimersByTime(ms); });

describe('HoldToVote', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is labelled for what it does', () => {
    const { btn } = setup();
    expect(btn()).toHaveAccessibleName('Press and hold to vote for Nova Reign');
    expect(btn()).toHaveTextContent('Hold to vote');
  });

  it('votes after a one-second hold', () => {
    const { onConfirm, btn } = setup();
    fireEvent.pointerDown(btn(), { pointerType: 'touch', button: 0 });
    advance(500);
    expect(btn()).toHaveTextContent('Keep holding…');
    expect(onConfirm).not.toHaveBeenCalled();
    advance(600);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('letting go early cancels', () => {
    const { onConfirm, btn } = setup();
    fireEvent.pointerDown(btn(), { pointerType: 'mouse', button: 0 });
    advance(600);
    fireEvent.pointerUp(btn());
    advance(1000);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(btn()).toHaveTextContent('Hold to vote');
  });

  it('a plain tap does nothing', () => {
    const { onConfirm, btn } = setup();
    fireEvent.pointerDown(btn(), { pointerType: 'mouse', button: 0 });
    fireEvent.pointerUp(btn());
    fireEvent.click(btn(), { detail: 1 });
    advance(1500);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('holding Space votes too', () => {
    const { onConfirm, btn } = setup();
    fireEvent.keyDown(btn(), { key: ' ' });
    advance(1100);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('a screen reader taps once to arm and again to confirm', () => {
    const { onConfirm, btn } = setup();
    fireEvent.click(btn(), { detail: 0 });
    expect(btn()).toHaveAccessibleName('Tap again to vote for Nova Reign');
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(btn(), { detail: 0 });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('the arm runs out after a few seconds', () => {
    const { onConfirm, btn } = setup();
    fireEvent.click(btn(), { detail: 0 });
    advance(4100);
    expect(btn()).toHaveAccessibleName('Press and hold to vote for Nova Reign');
    fireEvent.click(btn(), { detail: 0 });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('does nothing while disabled, and says when it is sending', () => {
    const { onConfirm, btn } = setup({ disabled: true });
    fireEvent.pointerDown(btn(), { pointerType: 'touch', button: 0 });
    advance(1200);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('shows the sending state', () => {
    setup({ busy: true });
    expect(screen.getByRole('button')).toHaveTextContent('Sending your vote…');
  });
});

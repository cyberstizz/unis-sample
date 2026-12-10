// <UnisWordmark /> — the remastered logo drawn inline.
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

let authState;
vi.mock('../context/AuthContext', () => ({ useAuth: () => authState }));

import UnisWordmark from './UnisWordmark';

beforeEach(() => {
  authState = { user: { userId: 'u1' }, isGuest: false, theme: 'red' };
});

describe('UnisWordmark', () => {
  it('draws the logo in the signed-in user\'s theme', () => {
    render(<UnisWordmark height={20} />);
    const logo = screen.getByRole('img', { name: 'Unis' });
    expect(logo.dataset.themeLogo).toBe('red');
    expect(logo.querySelector('svg')).not.toBeNull();
  });

  it('draws blue for a guest, whatever theme was left over', () => {
    authState = { user: null, isGuest: true, theme: 'orange' };
    render(<UnisWordmark height={20} />);
    expect(screen.getByRole('img', { name: 'Unis' }).dataset.themeLogo).toBe('blue');
  });

  it('draws blue for an unknown theme', () => {
    authState.theme = 'puce';
    render(<UnisWordmark height={20} />);
    expect(screen.getByRole('img', { name: 'Unis' }).dataset.themeLogo).toBe('blue');
  });

  it('lets a caller force a theme', () => {
    render(<UnisWordmark height={20} theme="green" />);
    expect(screen.getByRole('img', { name: 'Unis' }).dataset.themeLogo).toBe('green');
  });

  it.each([[15, '15', '69'], [20, '20', '91'], [40, 'master', '181.073']])(
    'at %ipx uses the %s cut', (height, cut, width) => {
      render(<UnisWordmark height={height} />);
      const logo = screen.getByRole('img', { name: 'Unis' });
      expect(logo.dataset.cut).toBe(cut);
      expect(logo.querySelector('svg').getAttribute('height')).toBe(String(height));
      expect(logo.querySelector('svg').getAttribute('width')).toBe(width);
    });

  it('gives two logos on one page different internal ids', () => {
    const { container } = render(<><UnisWordmark height={20} /><UnisWordmark height={20} /></>);
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('can be decorative, hidden from screen readers', () => {
    const { container } = render(<UnisWordmark height={20} decorative />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('.unis-wordmark').getAttribute('aria-hidden')).toBe('true');
  });

  it('works outside the auth provider (blue)', () => {
    authState = undefined;
    render(<UnisWordmark height={15} />);
    expect(screen.getByRole('img', { name: 'Unis' }).dataset.themeLogo).toBe('blue');
  });
});

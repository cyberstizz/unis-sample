// src/header.test.jsx
//
// Unit tests for Header (Dec 2026 redesign). Covers:
// - Logo: theme-driven wordmark, breathe animation gating via sessionStorage
// - No profile picture anywhere in the header
// - Phones and tablets: a pill with two buttons, the menu mark (opens the
//   sidebar drawer, with a dot when something is new) and the logo (home)
// - Messages on the right with its unread count (99+ cap); Sign in for guests
// - Computers: logo goes home, back and forward, search in the middle

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// ---------------------------------------------------------------------------
// Mocks (declared before the component import)
// ---------------------------------------------------------------------------

const mockNavigate = vi.fn();
const mockLocation = { pathname: '/' };

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation,
}));

const mockUseAuth = vi.fn();
vi.mock('./context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

// Search sits in the header on computers (Dec 2026); a stand-in keeps the
// real one (and its requests) out of these tests.
vi.mock('./components/SearchBar', () => ({
  default: () => <div data-testid="SearchBar" />,
}));

vi.mock('./utils/buildUrl', () => ({
  buildUrl: (path) => (path ? `https://cdn.test${path}` : null),
}));

vi.mock('./header.scss', () => ({}));

// Unread Messages count (shared hook); each test sets the number.
const mockInbox = { value: 0 };
vi.mock('./hooks/useUnreadMessages', () => ({
  default: (signedIn) => (signedIn ? mockInbox.value : 0),
}));

import Header from './header';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const loggedInUser = {
  id: 'u1',
  username: 'alice',
  photoUrl: null,
};

const setAuth = (overrides = {}) => {
  mockUseAuth.mockReturnValue({
    user: null,
    isGuest: true,
    logout: vi.fn(),
    theme: 'blue',
    ...overrides,
  });
};

// The header asks matchMedia whether it's on a computer (≥1025px).
const realMatchMedia = window.matchMedia;
const setDesktop = (on) => {
  window.matchMedia = (query) => ({
    matches: on && query.includes('min-width: 1025px'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
};

const renderHeader = (authOverrides = {}, pathname = '/') => {
  mockLocation.pathname = pathname;
  setAuth(authOverrides);
  return { user: userEvent.setup(), ...render(<Header />) };
};

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('Header', () => {

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    mockInbox.value = 0;
    window.scrollTo = vi.fn();
    setDesktop(false);
  });

  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  // =========================================================================
  // Logo
  // =========================================================================
  describe('logo', () => {
    // Themed logos belong to a signed-in user. A guest always gets the blue
    // mark, so the header never shows the last user's theme after they log out.
    const signedIn = { user: loggedInUser, isGuest: false };

    // ★ Dec 2026: the header draws the remastered wordmark (UnisWordmark)
    // inline; the theme it's drawn in shows on data-theme-logo.
    const logo = () => screen.getByRole('img', { name: 'UNIS' });
    const drawnThemes = () => [...logo().querySelectorAll('.unis-wordmark')].map((el) => el.dataset.themeLogo);

    it('renders the blue logo by default', () => {
      renderHeader({ ...signedIn, theme: 'blue' });
      expect(logo().dataset.themeLogo).toBe('blue');
      expect(drawnThemes()).toEqual(['blue', 'blue']);
    });

    it.each(['orange', 'red', 'green', 'purple', 'yellow', 'dianna'])(
      'renders the %s logo for a signed-in user', (theme) => {
        renderHeader({ ...signedIn, theme });
        expect(logo().dataset.themeLogo).toBe(theme);
        expect(drawnThemes()).toEqual([theme, theme]);
      });

    it('draws the 20px cut for computers and the 15px cut for phones', () => {
      renderHeader({ ...signedIn, theme: 'red' });
      const cuts = [...logo().querySelectorAll('.unis-wordmark')].map((el) => el.dataset.cut);
      expect(cuts).toEqual(['20', '15']);
      expect(logo().querySelectorAll('svg')).toHaveLength(2);
    });

    it('falls back to the blue logo when theme is unknown', () => {
      renderHeader({ ...signedIn, theme: 'puce' });
      expect(logo().dataset.themeLogo).toBe('blue');
      expect(drawnThemes()).toEqual(['blue', 'blue']);
    });

    it.each(['orange', 'red', 'dianna'])(
      'a guest sees the blue logo even when a %s theme is left over', (theme) => {
        renderHeader({ user: null, isGuest: true, theme });
        expect(logo().dataset.themeLogo).toBe('blue');
        expect(drawnThemes()).toEqual(['blue', 'blue']);
      });

    it('on computers, navigates to / when the logo is clicked from a non-home page', async () => {
      setDesktop(true);
      const { user } = renderHeader({}, '/song/abc');
      await user.click(screen.getByLabelText(/go to unis home/i));
      expect(mockNavigate).toHaveBeenCalledWith('/');
    });

    it.each([true, false])('already on /, the logo goes back to the top instead of navigating (computer: %s)', async (desktop) => {
      setDesktop(desktop);
      const { user } = renderHeader({}, '/');
      await user.click(screen.getByLabelText(/go to unis home/i));
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    });
  });

  // =========================================================================
  // Breathe animation (sessionStorage gated)
  // =========================================================================
  describe('breathe animation', () => {
    it('applies logo-breathe on first render of the session', () => {
      renderHeader();
      expect(screen.getByRole('img', { name: 'UNIS' }).className).toMatch(/logo-breathe/);
    });

    it('sets sessionStorage flag after first render', () => {
      renderHeader();
      expect(sessionStorage.getItem('unis-logo-breathed')).toBe('true');
    });

    it('does NOT apply logo-breathe if the flag is already set', () => {
      sessionStorage.setItem('unis-logo-breathed', 'true');
      renderHeader();
      expect(screen.getByRole('img', { name: 'UNIS' }).className).not.toMatch(/logo-breathe/);
    });

    it('does not throw when sessionStorage is unavailable', () => {
      const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('SecurityError: storage disabled');
      });
      expect(() => renderHeader()).not.toThrow();
      spy.mockRestore();
    });
  });

  // =========================================================================
  // Dec 2026 redesign: no picture; logo pill on phones; search on computers
  // =========================================================================
  describe('no profile picture', () => {
    it.each([true, false])('never shows your picture (computer: %s)', (desktop) => {
      setDesktop(desktop);
      renderHeader({ user: { ...loggedInUser, photoUrl: '/me.jpg' }, isGuest: false });
      expect(document.querySelector('.header-me')).toBeNull();
      expect(screen.queryByRole('img', { name: /alice/i })).toBeNull();
      expect(document.querySelector('img[src*="me.jpg"]')).toBeNull();
    });

    it('has no account menu in the header any more', () => {
      setDesktop(true);
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(screen.queryByRole('button', { name: /account menu/i })).toBeNull();
      expect(screen.queryByText(/log out/i)).toBeNull();
    });
  });

  describe('phones and tablets: the logo pill', () => {
    it('the menu mark opens the menu, and doesn’t go anywhere', async () => {
      const spy = vi.fn();
      window.addEventListener('unis:toggle-sidebar', spy);
      const { user } = renderHeader({ user: loggedInUser, isGuest: false }, '/song/abc');
      await user.click(screen.getByRole('button', { name: /open menu/i }));
      expect(spy).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
      window.removeEventListener('unis:toggle-sidebar', spy);
    });

    it('the logo goes home, and doesn’t open the menu', async () => {
      const spy = vi.fn();
      window.addEventListener('unis:toggle-sidebar', spy);
      const { user } = renderHeader({ user: loggedInUser, isGuest: false }, '/song/abc');
      await user.click(screen.getByRole('button', { name: /go to unis home/i }));
      expect(mockNavigate).toHaveBeenCalledWith('/');
      expect(spy).not.toHaveBeenCalled();
      window.removeEventListener('unis:toggle-sidebar', spy);
    });

    it('holds two buttons in one pill: the menu mark, then the logo', () => {
      renderHeader({ user: loggedInUser, isGuest: false });
      const pill = document.querySelector('.header-logo--pill');
      const [menu, logo, ...rest] = within(pill).getAllByRole('button');
      expect(rest).toHaveLength(0);
      expect(menu).toHaveAccessibleName('Open menu');
      expect(menu.querySelector('.header-menu-mark')).not.toBeNull();
      expect(within(menu).queryByRole('img')).toBeNull();
      expect(within(logo).getByRole('img', { name: 'UNIS' })).toBeInTheDocument();
    });

    it('shows no search bar or back and forward on phones', () => {
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(screen.queryByTestId('SearchBar')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    });

    it('signed-out visitors get the pill too', async () => {
      const spy = vi.fn();
      window.addEventListener('unis:toggle-sidebar', spy);
      const { user } = renderHeader();
      await user.click(screen.getByRole('button', { name: /open menu/i }));
      expect(spy).toHaveBeenCalledTimes(1);
      window.removeEventListener('unis:toggle-sidebar', spy);
    });
  });

  describe('Messages', () => {
    it('signed in: Messages opens /messages', async () => {
      const { user } = renderHeader({ user: loggedInUser, isGuest: false });
      await user.click(screen.getByRole('button', { name: /^messages$/i }));
      expect(mockNavigate).toHaveBeenCalledWith('/messages');
    });

    it('shows the unread count on Messages and a dot on the pill', () => {
      mockInbox.value = 3;
      renderHeader({ user: loggedInUser, isGuest: false });
      const btn = screen.getByRole('button', { name: /messages, 3 unread/i });
      expect(btn).toHaveTextContent('3');
      expect(screen.getByRole('button', { name: /open menu, something new inside/i })).toBeInTheDocument();
      expect(document.querySelector('.header-menu-dot')).not.toBeNull();
    });

    it('caps a big count at 99+', () => {
      mockInbox.value = 140;
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(screen.getByRole('button', { name: /messages, 140 unread/i })).toHaveTextContent('99+');
    });

    it('no count and no dot when nothing is new', () => {
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(document.querySelector('.header-count')).toBeNull();
      expect(document.querySelector('.header-menu-dot')).toBeNull();
    });

    it('signed-out visitors get Sign in instead of Messages', () => {
      renderHeader();
      expect(screen.queryByRole('button', { name: /^messages/i })).toBeNull();
      expect(screen.getByRole('button', { name: /sign in to unis/i })).toHaveTextContent('Sign in');
    });

    it('Sign in goes to /login', async () => {
      const { user } = renderHeader();
      await user.click(screen.getByRole('button', { name: /sign in to unis/i }));
      expect(mockNavigate).toHaveBeenCalledWith('/login');
    });
  });

  describe('computers: back, forward and search', () => {
    beforeEach(() => setDesktop(true));

    it('shows the search bar in the middle', () => {
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(screen.getByTestId('SearchBar')).toBeInTheDocument();
    });

    it('back and forward move through history', async () => {
      const { user } = renderHeader({ user: loggedInUser, isGuest: false });
      await user.click(screen.getByRole('button', { name: 'Back' }));
      expect(mockNavigate).toHaveBeenLastCalledWith(-1);
      await user.click(screen.getByRole('button', { name: 'Forward' }));
      expect(mockNavigate).toHaveBeenLastCalledWith(1);
    });

    it('the logo is a plain home link, not a menu', () => {
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(screen.queryByRole('button', { name: /open menu/i })).toBeNull();
      expect(screen.getByRole('button', { name: /go to unis home/i })).toBeInTheDocument();
    });

    it('keeps Messages on the right', () => {
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(screen.getByRole('button', { name: /^messages/i })).toBeInTheDocument();
    });
  });
});

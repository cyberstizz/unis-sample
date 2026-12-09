// src/Header.test.jsx
//
// Unit tests for Header. Covers:
// - Logo: theme-driven asset, click → home, breathe animation gating via sessionStorage
// - One header everywhere (Dec 2026): no search, no nav icons, no Messages
//   (search is in the sidebar and the bottom bar; the rest is in the sidebar)
// - Your picture: opens the drawer on phones, the account menu on computers
//   (avatar fallback, Profile / Dashboard, Log out, outside-click close)
// - Guest actions: Sign In routes to /login; the menu button opens the drawer

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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

// The header no longer has a search bar; if it ever imports one again,
// this stand-in makes the "no search" test fail.
vi.mock('./components/SearchBar', () => ({
  default: () => <div data-testid="SearchBar" />,
}));

vi.mock('./utils/buildUrl', () => ({
  buildUrl: (path) => (path ? `https://cdn.test${path}` : null),
}));

// Stub asset imports — Vitest needs these resolved
vi.mock('./assets/unisLogoThree.svg', () => ({ default: '/logo-blue.svg' }));
vi.mock('./assets/logo-orange.png',   () => ({ default: '/logo-orange.png' }));
vi.mock('./assets/logo-red.png',      () => ({ default: '/logo-red.png' }));
vi.mock('./assets/logo-green.png',    () => ({ default: '/logo-green.png' }));
vi.mock('./assets/logo-purple.png',   () => ({ default: '/logo-purple.png' }));
vi.mock('./assets/logo-gold.png',     () => ({ default: '/logo-gold.png' }));
vi.mock('./assets/logo-dianna.png',   () => ({ default: '/logo-dianna.png' }));
vi.mock('./header.scss', () => ({}));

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

    it('renders the blue logo by default', () => {
      renderHeader({ ...signedIn, theme: 'blue' });
      expect(screen.getByAltText('UNIS').getAttribute('src')).toBe('/logo-blue.svg');
    });

    it.each([
      ['orange', '/logo-orange.png'],
      ['red',    '/logo-red.png'],
      ['green',  '/logo-green.png'],
      ['purple', '/logo-purple.png'],
      ['yellow', '/logo-gold.png'],
      ['dianna', '/logo-dianna.png'],
    ])('renders the %s logo for a signed-in user (%s)', (theme, expectedSrc) => {
      renderHeader({ ...signedIn, theme });
      expect(screen.getByAltText('UNIS').getAttribute('src')).toBe(expectedSrc);
    });

    it('falls back to the blue logo when theme is unknown', () => {
      renderHeader({ ...signedIn, theme: 'puce' });
      expect(screen.getByAltText('UNIS').getAttribute('src')).toBe('/logo-blue.svg');
    });

    it.each(['orange', 'red', 'dianna'])(
      'a guest sees the blue logo even when a %s theme is left over', (theme) => {
        renderHeader({ user: null, isGuest: true, theme });
        expect(screen.getByAltText('UNIS').getAttribute('src')).toBe('/logo-blue.svg');
      });

    it('navigates to / when the logo is clicked from a non-home page', async () => {
      const { user } = renderHeader({}, '/song/abc');
      await user.click(screen.getByLabelText(/go to unis home/i));
      expect(mockNavigate).toHaveBeenCalledWith('/');
    });

    it('does NOT navigate when the logo is clicked while already on /', async () => {
      const { user } = renderHeader({}, '/');
      await user.click(screen.getByLabelText(/go to unis home/i));
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // Breathe animation (sessionStorage gated)
  // =========================================================================
  describe('breathe animation', () => {
    it('applies logo-breathe on first render of the session', () => {
      renderHeader();
      expect(screen.getByAltText('UNIS').className).toMatch(/logo-breathe/);
    });

    it('sets sessionStorage flag after first render', () => {
      renderHeader();
      expect(sessionStorage.getItem('unis-logo-breathed')).toBe('true');
    });

    it('does NOT apply logo-breathe if the flag is already set', () => {
      sessionStorage.setItem('unis-logo-breathed', 'true');
      renderHeader();
      expect(screen.getByAltText('UNIS').className).not.toMatch(/logo-breathe/);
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
  // One header everywhere (Dec 2026)
  // =========================================================================
  describe('one header on every screen', () => {
    it.each([true, false])('has no search bar, nav icons or Messages (computer: %s)', (desktop) => {
      setDesktop(desktop);
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(screen.queryByTestId('SearchBar')).toBeNull();
      ['Vote', 'Awards', 'Find', 'Earnings'].forEach((name) => {
        expect(screen.queryByRole('button', { name })).toBeNull();
      });
      expect(screen.queryByRole('button', { name: /messages/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /^search$/i })).toBeNull();
    });

    it('shows only your picture and the logo to a signed-in user', () => {
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label')))
        .toEqual(['Open menu', 'Go to Unis home']);
    });
  });

  // =========================================================================
  // Your picture — phones and tablets
  // =========================================================================
  describe('your picture on phones and tablets', () => {
    it('opens the sidebar drawer', async () => {
      const onToggle = vi.fn();
      window.addEventListener('unis:toggle-sidebar', onToggle);
      const { user } = renderHeader({ user: loggedInUser, isGuest: false });
      await user.click(screen.getByRole('button', { name: 'Open menu' }));
      expect(onToggle).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/log out/i)).toBeNull();
      window.removeEventListener('unis:toggle-sidebar', onToggle);
    });

    it('shows the username initial, or "U" without one', () => {
      const { unmount } = renderHeader({ user: { ...loggedInUser, username: 'alice' }, isGuest: false });
      expect(document.querySelector('.header-me__initial')).toHaveTextContent('A');
      unmount();
      renderHeader({ user: { ...loggedInUser, username: null }, isGuest: false });
      expect(document.querySelector('.header-me__initial')).toHaveTextContent('U');
    });

    it('shows the photo when there is one', () => {
      renderHeader({ user: { ...loggedInUser, photoUrl: '/photo.jpg' }, isGuest: false });
      const img = document.querySelector('.header-me img');
      expect(img.getAttribute('src')).toBe('https://cdn.test/photo.jpg');
    });
  });

  // =========================================================================
  // Your picture — computers: the account menu
  // =========================================================================
  describe('account menu on computers', () => {
    beforeEach(() => setDesktop(true));

    it('labels the picture as the account menu and keeps it closed at first', () => {
      renderHeader({ user: loggedInUser, isGuest: false });
      const me = screen.getByRole('button', { name: 'Account menu' });
      expect(me).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(/log out/i)).toBeNull();
    });

    it('opens under the picture with your name, Profile and Log out', async () => {
      const onToggle = vi.fn();
      window.addEventListener('unis:toggle-sidebar', onToggle);
      const { user } = renderHeader({ user: loggedInUser, isGuest: false });
      await user.click(screen.getByRole('button', { name: 'Account menu' }));
      expect(screen.getByText('alice')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Profile' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /log out/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAttribute('aria-expanded', 'true');
      expect(onToggle).not.toHaveBeenCalled();
      window.removeEventListener('unis:toggle-sidebar', onToggle);
    });

    it('Profile goes to /profile and closes the menu', async () => {
      const { user } = renderHeader({ user: loggedInUser, isGuest: false });
      await user.click(screen.getByRole('button', { name: 'Account menu' }));
      await user.click(screen.getByRole('button', { name: 'Profile' }));
      expect(mockNavigate).toHaveBeenCalledWith('/profile');
      await waitFor(() => expect(screen.queryByRole('button', { name: /log out/i })).toBeNull());
    });

    it('artists get Dashboard, to /artistDashboard', async () => {
      const { user } = renderHeader({ user: { ...loggedInUser, role: 'artist' }, isGuest: false });
      await user.click(screen.getByRole('button', { name: 'Account menu' }));
      await user.click(screen.getByRole('button', { name: 'Dashboard' }));
      expect(mockNavigate).toHaveBeenCalledWith('/artistDashboard');
    });

    it('Log out logs out', async () => {
      const logout = vi.fn();
      const { user } = renderHeader({ user: loggedInUser, isGuest: false, logout });
      await user.click(screen.getByRole('button', { name: 'Account menu' }));
      await user.click(screen.getByRole('button', { name: /log out/i }));
      expect(logout).toHaveBeenCalled();
    });

    // Dec 2026: the header sits in the page column, which the sidebar
    // covers, so the menu is drawn outside it, over everything.
    it('opens outside the header, in the top layer, under your picture', async () => {
      const { user } = renderHeader({ user: loggedInUser, isGuest: false });
      await user.click(screen.getByRole('button', { name: 'Account menu' }));
      const menu = screen.getByRole('button', { name: /log out/i }).closest('.user-dropdown');
      expect(menu).not.toBeNull();
      expect(menu.closest('.app-header')).toBeNull();
      expect(menu.style.top).toMatch(/px$/);
      expect(menu.style.left).toMatch(/px$/);
    });

    it('stays open while you use it', async () => {
      const logout = vi.fn();
      const { user } = renderHeader({ user: loggedInUser, isGuest: false, logout });
      await user.click(screen.getByRole('button', { name: 'Account menu' }));
      await user.click(screen.getByText('alice'));
      expect(screen.getByRole('button', { name: /log out/i })).toBeInTheDocument();
    });

    it('closes on Escape and puts focus back on your picture', async () => {
      const { user } = renderHeader({ user: loggedInUser, isGuest: false });
      await user.click(screen.getByRole('button', { name: 'Account menu' }));
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByText(/log out/i)).toBeNull());
      expect(screen.getByRole('button', { name: 'Account menu' })).toHaveFocus();
    });

    it('closes when you click outside it', async () => {
      const { user } = renderHeader({ user: loggedInUser, isGuest: false });
      await user.click(screen.getByRole('button', { name: 'Account menu' }));
      expect(screen.getByText(/log out/i)).toBeInTheDocument();
      await user.click(document.body);
      await waitFor(() => expect(screen.queryByText(/log out/i)).toBeNull());
    });

    it('does not show the guest Sign In button', () => {
      renderHeader({ user: loggedInUser, isGuest: false });
      expect(screen.queryByRole('button', { name: /sign in/i })).toBeNull();
    });
  });

  // =========================================================================
  // Guest actions
  // =========================================================================
  describe('guest actions', () => {
    it('renders a single Sign In button (sign-up starts from the login page)', () => {
      renderHeader({ user: null, isGuest: true });
      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /sign up/i })).not.toBeInTheDocument();
    });

    it('does not render your picture', () => {
      renderHeader({ user: null, isGuest: true });
      expect(screen.queryByRole('button', { name: /open menu|account menu/i })).toBeNull();
    });

    it('the menu button opens the sidebar drawer', async () => {
      const onToggle = vi.fn();
      window.addEventListener('unis:toggle-sidebar', onToggle);
      const { user } = renderHeader({ user: null, isGuest: true });
      await user.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
      expect(onToggle).toHaveBeenCalledTimes(1);
      window.removeEventListener('unis:toggle-sidebar', onToggle);
    });

    it('navigates to /login when Sign In is clicked', async () => {
      const { user } = renderHeader({ user: null, isGuest: true });
      await user.click(screen.getByRole('button', { name: /sign in/i }));
      expect(mockNavigate).toHaveBeenCalledWith('/login');
    });

  });
});
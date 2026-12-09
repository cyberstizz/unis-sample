// src/components/BottomBar.test.jsx
//
// The bottom bar on phones and tablets. Covers the Search tab's card
// (Dec 2026): Search opens the centred search overlay, Community goes to
// Discover, and the card and overlay close the ways people expect. Plus
// the tabs that still navigate straight away.

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockNavigate = vi.fn();
const mockLocation = { pathname: '/', search: '' };
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation,
}));

const mockUseAuth = vi.fn();
vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

const mockTriggerGate = vi.fn();
vi.mock('../AuthGateSheet', () => ({
  default: () => null,
  useAuthGate: () => ({ triggerGate: mockTriggerGate, gateProps: { open: false } }),
}));

// The real SearchBar fetches; a stand-in shows what the overlay passes it.
vi.mock('./SearchBar', () => ({
  default: ({ placeholder, onMobileSelect }) => (
    <div data-testid="SearchBar" data-placeholder={placeholder}>
      <button type="button" onClick={onMobileSelect}>pick a result</button>
    </div>
  ),
}));

vi.mock('./bottomBar.scss', () => ({}));
vi.mock('./searchOverlay.scss', () => ({}));

import BottomBar from './BottomBar';

// The bar only shows at ≤1024px.
const realMatchMedia = window.matchMedia;
const setSmallScreen = (small) => {
  window.matchMedia = (query) => ({
    matches: small && query.includes('max-width: 1024px'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
};

const renderBar = ({ isGuest = false, pathname = '/' } = {}) => {
  mockLocation.pathname = pathname;
  mockLocation.search = '';
  mockUseAuth.mockReturnValue({ isGuest });
  return { user: userEvent.setup(), ...render(<BottomBar />) };
};

const searchTab = () => screen.getByRole('button', { name: 'Search' });

describe('BottomBar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setSmallScreen(true);
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  it('renders nothing on computers', () => {
    setSmallScreen(false);
    const { container } = renderBar();
    expect(container.querySelector('.unis-bar')).toBeNull();
  });

  it('Home, Feed and Library still go straight to their pages', async () => {
    const { user } = renderBar({ pathname: '/feed' });
    await user.click(screen.getByRole('button', { name: 'Home' }));
    await user.click(screen.getByRole('button', { name: 'Library' }));
    expect(mockNavigate).toHaveBeenCalledWith('/');
    expect(mockNavigate).toHaveBeenCalledWith('/playlists');
  });

  it('gates Vote for guests', async () => {
    const { user } = renderBar({ isGuest: true });
    await user.click(screen.getByRole('button', { name: 'Vote' }));
    expect(mockTriggerGate).toHaveBeenCalledWith('vote');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  describe('the Search tab', () => {
    it('opens a card with Search and Community instead of navigating', async () => {
      const { user } = renderBar();
      expect(searchTab()).toHaveAttribute('aria-expanded', 'false');
      await user.click(searchTab());
      expect(searchTab()).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('group', { name: 'Search or Community' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Search Songs, artists, places, lyrics$/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Community People and playlists near you$/ })).toBeInTheDocument();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('closes the card from the tab again, the backdrop, and Escape', async () => {
      const { user, container } = renderBar();
      const card = () => screen.queryByRole('group', { name: 'Search or Community' });

      await user.click(searchTab());
      await user.click(searchTab());
      expect(card()).toBeNull();

      await user.click(searchTab());
      await user.click(container.querySelector('.unis-bar-pop__scrim'));
      expect(card()).toBeNull();

      await user.click(searchTab());
      await user.keyboard('{Escape}');
      expect(card()).toBeNull();
    });

    it('Search opens the centred search, which offers lyric search', async () => {
      const { user } = renderBar();
      await user.click(searchTab());
      await user.click(screen.getByRole('button', { name: /^Search Songs/ }));
      expect(screen.getByRole('dialog', { name: 'Search' })).toBeInTheDocument();
      expect(screen.getByTestId('SearchBar')).toHaveAttribute('data-placeholder', 'Search songs, artists, lyrics');
      expect(screen.queryByRole('group', { name: 'Search or Community' })).toBeNull();
    });

    it('the search closes from Cancel, the backdrop, Escape and picking a result', async () => {
      const { user } = renderBar();
      const openSearch = async () => {
        await user.click(searchTab());
        await user.click(screen.getByRole('button', { name: /^Search Songs/ }));
      };
      const dialog = () => screen.queryByRole('dialog', { name: 'Search' });

      await openSearch();
      await user.click(screen.getByRole('button', { name: 'Close search' }));
      expect(dialog()).toBeNull();

      await openSearch();
      await user.click(dialog());
      expect(dialog()).toBeNull();

      await openSearch();
      await user.keyboard('{Escape}');
      expect(dialog()).toBeNull();

      await openSearch();
      await user.click(screen.getByRole('button', { name: 'pick a result' }));
      expect(dialog()).toBeNull();
    });

    it('the search closes when the page changes (Enter goes to Discover)', async () => {
      const { user, rerender } = renderBar();
      await user.click(searchTab());
      await user.click(screen.getByRole('button', { name: /^Search Songs/ }));
      expect(screen.getByRole('dialog', { name: 'Search' })).toBeInTheDocument();

      mockLocation.pathname = '/discover';
      mockLocation.search = '?q=uptown';
      act(() => { rerender(<BottomBar />); });
      expect(screen.queryByRole('dialog', { name: 'Search' })).toBeNull();
    });

    it('Community goes to Discover', async () => {
      const { user } = renderBar();
      await user.click(searchTab());
      await user.click(screen.getByRole('button', { name: /^Community/ }));
      expect(mockNavigate).toHaveBeenCalledWith('/discover');
      expect(screen.queryByRole('group', { name: 'Search or Community' })).toBeNull();
    });

    it('Community on Discover scrolls back to the top instead', async () => {
      const { user } = renderBar({ pathname: '/discover' });
      await user.click(searchTab());
      await user.click(screen.getByRole('button', { name: /^Community/ }));
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(window.scrollTo).toHaveBeenCalled();
    });

    it.each(['/discover', '/browse', '/search'])('is lit on %s', (pathname) => {
      renderBar({ pathname });
      expect(searchTab()).toHaveClass('is-on');
      expect(searchTab()).toHaveAttribute('aria-current', 'page');
    });
  });
});

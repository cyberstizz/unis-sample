// src/MessagePage.test.jsx
//
// Tests for MessagePage — the inbox (/messages).
//
// Covers (Dec 2026 craft pass: messagesInbox.scss, InboxParts.jsx):
//   • loading skeleton, the inbox request, and a failed load
//   • first visit: "Say hi to the artists around you" — this week's top
//     artists in the user's area as posters, each with a Message button
//   • requests as the first row, the Requests view with Accept / Decline on
//     each row, and the Filtered folder inside it
//   • the counts: unread on the Unread filter, waiting on the requests row
//   • filter chips: All · Unread · Artists · Supporters
//   • a conversation row: name, area (only when it isn't yours), preview
//     wording (text, "You:", support, shared song, typing, none yet), time,
//     unread count, seen marker
//   • pinned chats: pin / unpin from right-click or long-press, the limit of
//     three, and pinned chats staying on top
//   • the circles: New music, who's active, then people from your area
//   • opening a conversation: the thread gets it, the unread count clears and
//     the app is told to recount unread messages
//   • one search: your chats (name, what was said, area), then everyone else
//   • New message → pick a person → an existing chat opens, or a draft starts;
//     someone whose thread sits in Requests opens there
//   • arriving with a compose target (from a profile's Message button)
//   • live updates from the socket: a new message moves its row to the top and
//     counts as unread unless that thread is open; typing; presence; and a
//     debounced inbox reload
//
// MessageThread, the two sheets and the socket hook are stubbed — the thread
// has its own suite. The page is rendered at desktop width.

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import * as axiosModule from './components/axiosInstance';
import { INTERVAL_IDS } from './utils/idMappings';

vi.mock('./messages.scss', () => ({}));
vi.mock('./messagesInbox.scss', () => ({}));
vi.mock('./layout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}));

const { authState, feedback, socket, navigateSpy, prefetchThread } = vi.hoisted(() => ({
  authState: { user: { userId: 'me', username: 'charles' } },
  feedback: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  socket: { onMessage: null, handlers: {}, sendTyping: vi.fn() },
  navigateSpy: vi.fn(),
  prefetchThread: vi.fn(),
}));

vi.mock('./context/AuthContext', () => ({ useAuth: () => authState }));
vi.mock('./context/FeedbackContext', async (importOriginal) => ({
  ...(await importOriginal()),
  useFeedback: () => feedback,
}));
vi.mock('./useMessagingSocket', () => ({
  useMessagingSocket: (onMessage, handlers) => {
    socket.onMessage = onMessage;
    socket.handlers = handlers;
    return { connected: true, sendTyping: socket.sendTyping };
  },
}));
vi.mock('./utils/dmFeedback', () => ({ haptic: vi.fn(), playSound: vi.fn(), primeSound: vi.fn() }));
vi.mock('./utils/dmThreads', async (importOriginal) => ({
  ...(await importOriginal()),
  prefetchThread,
}));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigateSpy,
}));

// The thread is stubbed to show which conversation it was given and to let a
// test fire the callbacks the inbox listens to.
vi.mock('./MessageThread', () => ({
  default: (props) => (
    <div data-testid="thread" data-conversation={props.conversation.id} data-draft={String(!!props.conversation._draft)}>
      <span data-testid="thread-name">{props.conversation.otherUsername || ''}</span>
      <span data-testid="thread-typing">{String(props.otherTyping)}</span>
      <span data-testid="thread-online">{String(props.otherOnline)}</span>
      <span data-testid="thread-incoming">{props.incomingMessage?.id || ''}</span>
      <span data-testid="thread-pinned">{String(props.pinned)}</span>
      {props.onTogglePin && <button onClick={props.onTogglePin}>thread-pin</button>}
      <button onClick={props.onBack}>thread-back</button>
      <button onClick={props.onAccepted}>thread-accepted</button>
      <button onClick={props.onRequestGone}>thread-request-gone</button>
      <button onClick={() => props.onActivity({ conversationId: props.conversation.id, body: 'sent from thread', createdAt: new Date().toISOString() })}>
        thread-activity
      </button>
    </div>
  ),
}));
vi.mock('./MessagePickerSheet', () => ({
  default: ({ open, onPick, onClose, excludeUserId }) => (open ? (
    <div data-testid="picker" data-exclude={excludeUserId}>
      <button onClick={() => onPick({ id: 'u-maya', name: 'Maya', artworkUrl: null })}>pick-maya</button>
      <button onClick={() => onPick({ id: 'u-stranger', name: 'Stranger', artworkUrl: null })}>pick-stranger</button>
      <button onClick={() => onPick({ id: 'u-new', name: 'Newcomer', artworkUrl: 'https://cdn.test/new.jpg' })}>pick-new</button>
      <button onClick={onClose}>picker-close</button>
    </div>
  ) : null),
}));
vi.mock('./MessageSettingsSheet', () => ({
  default: ({ open, onClose, onChanged }) => (open ? (
    <div data-testid="settings">
      <button onClick={onChanged}>settings-changed</button>
      <button onClick={onClose}>settings-close</button>
    </div>
  ) : null),
}));

import { PlayerContext } from './context/playercontext';
import MessagePage from './MessagePage';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString();

const conv = (overrides) => ({
  id: 'c-x',
  otherUserId: 'u-x',
  otherUsername: 'Someone',
  otherPhotoUrl: null,
  lane: 'chats',
  lastMessagePreview: 'hey',
  lastMessageMine: false,
  lastMessageAt: minutesAgo(5),
  lastMessageSeen: false,
  unreadCount: 0,
  otherOnline: false,
  ...overrides,
});

const INBOX = [
  conv({ id: 'c-maya', otherUserId: 'u-maya', otherUsername: 'Maya', lastMessagePreview: 'see you at the show', unreadCount: 2, otherOnline: true }),
  conv({ id: 'c-tony', otherUserId: 'u-tony', otherUsername: 'Tony Fadd', lastMessagePreview: 'new single friday', lastMessageMine: true, lastMessageAt: minutesAgo(120), lastMessageSeen: true }),
  conv({ id: 'c-req', otherUserId: 'u-stranger', otherUsername: 'Stranger', lane: 'requests', lastMessagePreview: 'love your music' }),
  conv({ id: 'c-spam', otherUserId: 'u-spam', otherUsername: 'Promo Bot', lane: 'filtered', lastMessagePreview: 'buy plays now' }),
];

let apiSpy;
let inbox;
let standings;
let nearby;  // people from the user's area, for the circles
let found;   // people the search finds on Unis
let alerts;  // release alerts behind the New music circle
const requestPlay = vi.fn();

const inboxCalls = () => apiSpy.mock.calls.filter(([c]) => c.url === '/v1/conversations');

function renderPage({ state } = {}) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[{ pathname: '/messages', state }]}>
      <PlayerContext.Provider value={{ requestPlay, currentMedia: null, isPlaying: false, togglePlayPause: vi.fn() }}>
        <MessagePage />
      </PlayerContext.Provider>
    </MemoryRouter>
  );
  return { user };
}

const skeleton = () => document.querySelector('.udm-row-skel');

async function renderLoaded(options) {
  const utils = renderPage(options);
  await waitFor(() => expect(inboxCalls()).toHaveLength(1));
  await waitFor(() => expect(skeleton()).toBeNull());
  return utils;
}

const rowNames = () => Array.from(document.querySelectorAll('.udm-conv .udm-conv__name')).map((el) => el.textContent);
// A row is a box; the button that opens the chat covers it (the song tag's
// play button and Accept / Decline sit on top).
const rowOf = (name) => Array.from(document.querySelectorAll('.udm-conv'))
  .find((row) => row.querySelector('.udm-conv__name').textContent === name);
const openButton = (name) => rowOf(name).querySelector('.udm-conv__open');
const requestCard = () => screen.queryByRole('button', { name: /^message requests/i });
const openRequests = (user) => user.click(requestCard());
const listTitle = () => document.querySelector('.udm-list__title').textContent;
const headerButton = (name) => within(document.querySelector('.udm-list__head')).getByRole('button', { name });
const searchBox = () => screen.getByRole('searchbox', { name: /^Search people and messages/ });

beforeEach(() => {
  vi.clearAllMocks();
  // Desktop width, full motion. (Set here because restoreAllMocks wipes the
  // shared matchMedia stub between tests.)
  window.matchMedia = (query) => ({
    matches: false, media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
  authState.user = { userId: 'me', username: 'charles' };
  inbox = INBOX;
  standings = { state: 'LIVE', entries: [] };
  nearby = [];
  found = [];
  alerts = { inApp: true, unseen: 0, preview: [] };
  apiSpy = vi.spyOn(axiosModule, 'apiCall').mockImplementation(async ({ url, method = 'get', data }) => {
    if (url === '/v1/conversations') return { data: inbox };
    if (url.startsWith('/v1/awards/standings?')) return { data: standings };
    if (url === '/v1/messages/nearby?limit=12') return { data: nearby };
    if (url.startsWith('/v1/search?')) return { data: { results: found } };
    if (url === '/v1/release-alerts/summary') return { data: alerts };
    if (url.startsWith('/v1/media/new?')) return { data: [] };
    if (method === 'post' && /^\/v1\/conversations\/[^/]+\/(accept|decline)$/.test(url)) return { data: {} };
    if (method === 'put' && /^\/v1\/conversations\/[^/]+\/pin$/.test(url)) {
      return { data: data.pinned ? { pinnedAt: '2026-11-20T08:00:00Z' } : {} };
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ===========================================================================
describe('MessagePage — loading the inbox', () => {
  it('shows a skeleton, then asks for the conversations without the cache', async () => {
    renderPage();
    expect(skeleton()).not.toBeNull();
    await waitFor(() => expect(skeleton()).toBeNull());
    expect(apiSpy).toHaveBeenCalledWith({ url: '/v1/conversations', useCache: false });
  });

  it('tells the user when the inbox cannot be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    apiSpy.mockRejectedValue(new Error('down'));
    await renderLoaded();
    expect(feedback.error).toHaveBeenCalledWith(
      "Couldn't refresh your messages. Check your connection.", { id: 'dm-inbox' });
  });

  it('tells the rest of the app to recount unread messages once loaded', async () => {
    const heard = vi.fn();
    window.addEventListener('unis:messages-updated', heard);
    await renderLoaded();
    expect(heard).toHaveBeenCalled();
    window.removeEventListener('unis:messages-updated', heard);
  });

  it('a first visit offers both ways to start: New message and Find artists near you', async () => {
    inbox = [];
    const { user } = await renderLoaded();
    expect(within(document.querySelector('.udm-list')).getByText('Your chats will show up here.')).toBeInTheDocument();
    const artists = screen.getByRole('region', { name: 'Say hi to the artists around you' });

    // The buttons replace the loading posters once the page knows there are no artists.
    await user.click(await within(artists).findByRole('button', { name: 'Find artists near you' }));
    expect(navigateSpy).toHaveBeenCalledWith('/findpage');
    await user.click(within(artists).getByRole('button', { name: 'New message' }));
    expect(screen.getByTestId('picker')).toBeInTheDocument();
  });

  it('with no chats, the search bar finds anyone on Unis', async () => {
    inbox = [];
    found = [{ id: 'u-new', name: 'Newcomer', subtitle: 'Harlem', artworkUrl: null }];
    const { user } = await renderLoaded();
    expect(searchBox()).toHaveAttribute('placeholder', 'Search anyone on Unis');
    await user.type(searchBox(), 'newc');
    await user.click(await screen.findByRole('button', { name: 'Message Newcomer' }));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'draft-u-new');
  });
});

// ===========================================================================
describe('MessagePage — artists around you', () => {
  const HOME = { jurisdictionId: 'jur-harlem', name: 'Harlem' };
  const artist = (id, rank, name) => ({ targetId: id, rank, name, artworkUrl: null });

  beforeEach(() => {
    authState.user = { userId: 'me', username: 'charles', jurisdiction: HOME };
    standings = {
      state: 'LIVE',
      entries: [artist('a-1', 1, 'Tony Fadd'), artist('me', 2, 'charles'), artist('a-3', 3, 'Maya Beats')],
    };
  });

  const posters = () => screen.findByRole('region', { name: 'Say hi to the artists around you' });
  const names = (region) => Array.from(region.querySelectorAll('.udm-poster__name-text')).map((el) => el.textContent);
  const standingsCalls = () => apiSpy.mock.calls.filter(([c]) => c.url.startsWith('/v1/awards/standings'));

  it('asks for this week\'s top artists in the user\'s area', async () => {
    inbox = [];
    await renderLoaded();
    await waitFor(() => expect(standingsCalls()).toHaveLength(1));
    expect(standingsCalls()[0][0]).toEqual({
      method: 'get',
      url: `/v1/awards/standings?type=artist&jurisdictionId=jur-harlem&intervalId=${INTERVAL_IDS.weekly}&limit=8`,
    });
  });

  it('lists them with their rank — never the user themselves — and each can be messaged', async () => {
    inbox = [];
    const { user } = await renderLoaded();
    const artists = await posters();
    await waitFor(() => expect(names(artists)).toEqual(['Tony Fadd', 'Maya Beats']));
    expect(artists).toHaveTextContent('Top in Harlem this week');
    expect(Array.from(artists.querySelectorAll('.udm-poster__rank')).map((el) => el.textContent)).toEqual(['1', '3']);
    expect(within(artists).queryByText('charles')).not.toBeInTheDocument();

    await user.click(within(artists).getByRole('button', { name: 'Message Maya Beats' }));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'draft-a-3');
    expect(screen.getByTestId('thread-name')).toHaveTextContent('Maya Beats');
  });

  it('says "last week" when the week has not started yet', async () => {
    inbox = [];
    standings.state = 'PREVIOUS_FINAL';
    await renderLoaded();
    const artists = await posters();
    await waitFor(() => expect(artists).toHaveTextContent('Top in Harlem last week'));
  });

  it('the top three are posters, the next two are rows', async () => {
    inbox = [];
    standings.entries = [1, 2, 3, 4, 5, 6].map((n) => artist(`a-${n}`, n, `Artist ${n}`));
    await renderLoaded();
    const artists = await posters();
    await waitFor(() => expect(names(artists)).toEqual(['Artist 1', 'Artist 2', 'Artist 3']));
    expect(Array.from(artists.querySelectorAll('.udm-artists__name')).map((el) => el.textContent)).toEqual(['Artist 4', 'Artist 5']);
  });

  it('the desktop pane shows them even when the user has chats, and opens a chat they already have', async () => {
    standings.entries = [artist('u-tony', 1, 'Tony Fadd'), artist('a-3', 2, 'Maya Beats')];
    const { user } = await renderLoaded();
    const pane = document.querySelector('.udm-main');
    await waitFor(() => expect(pane.querySelectorAll('.udm-poster__foot')).toHaveLength(2));
    expect(within(pane).getByRole('button', { name: 'Message Maya Beats' })).toBeInTheDocument();

    await user.click(within(pane).getByRole('button', { name: 'Open chat with Tony Fadd' }));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-tony');
  });

  it('falls back to the two ways to start when the list cannot be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    inbox = [];
    const original = apiSpy.getMockImplementation();
    apiSpy.mockImplementation((config) => (config.url.startsWith('/v1/awards/standings')
      ? Promise.reject(new Error('down')) : original(config)));
    await renderLoaded();

    await waitFor(() => expect(standingsCalls()).toHaveLength(1));
    const artists = await posters();
    expect(await within(artists).findByRole('button', { name: 'Find artists near you' })).toBeInTheDocument();
    expect(within(artists).getByRole('button', { name: 'New message' })).toBeInTheDocument();
    expect(artists.querySelector('.udm-poster')).toBeNull();
  });

  it('does not ask when the user has no home area', async () => {
    authState.user = { userId: 'me', username: 'charles' };
    inbox = [];
    await renderLoaded();
    expect(standingsCalls()).toHaveLength(0);
  });
});

// ===========================================================================
describe('MessagePage — requests', () => {
  it('the inbox shows chats only — requests and filtered threads stay out', async () => {
    await renderLoaded();
    expect(listTitle()).toBe('Messages');
    expect(rowNames()).toEqual(['Maya', 'Tony Fadd']);
  });

  it('treats a conversation with no lane as a chat', async () => {
    inbox = [conv({ id: 'c-old', otherUsername: 'Old Thread', lane: undefined })];
    await renderLoaded();
    expect(rowNames()).toEqual(['Old Thread']);
  });

  it('waiting requests show as the first row, with who and how many', async () => {
    await renderLoaded();
    const card = requestCard();
    expect(card.querySelector('.udm-linkrow__sub')).toHaveTextContent(/^Stranger$/);
    expect(card.querySelector('.udm-linkrow__count')).toHaveTextContent('1 waiting');
  });

  it.each([
    [2, 'Stranger and Person 1'],
    [3, 'Stranger, Person 1 and 1 other'],
    [4, 'Stranger, Person 1 and 2 others'],
  ])('with %i requests the row says "%s"', async (count, line) => {
    inbox = [INBOX[0], ...Array.from({ length: count }, (_, i) => conv({
      id: `c-r${i}`, otherUserId: `u-r${i}`, otherUsername: i === 0 ? 'Stranger' : `Person ${i}`, lane: 'requests',
    }))];
    await renderLoaded();
    expect(requestCard().querySelector('.udm-linkrow__sub').textContent).toBe(line);
    expect(requestCard().querySelector('.udm-linkrow__count')).toHaveTextContent(`${count} waiting`);
  });

  it('there is no requests row when nobody is waiting', async () => {
    inbox = [INBOX[0], INBOX[1]];
    await renderLoaded();
    expect(requestCard()).not.toBeInTheDocument();
  });

  it('the row opens Requests, with a note that the sender can\'t see they were read', async () => {
    const { user } = await renderLoaded();
    await openRequests(user);
    expect(screen.getByRole('heading', { level: 1, name: 'Requests' })).toBeInTheDocument();
    expect(rowNames()).toEqual(['Stranger']);
    expect(screen.getByText('People you don’t follow yet. They won’t know you’ve seen this until you accept.')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('Back returns to the inbox', async () => {
    const { user } = await renderLoaded();
    await openRequests(user);
    await user.click(screen.getByRole('button', { name: 'Back to messages' }));
    expect(listTitle()).toBe('Messages');
    expect(rowNames()).toEqual(['Maya', 'Tony Fadd']);
  });

  it('filtered requests sit in their own folder, with a count', async () => {
    const { user } = await renderLoaded();
    await openRequests(user);
    const folder = screen.getByRole('button', { name: /filtered requests/i });
    expect(folder.querySelector('.udm-linkrow__count')).toHaveTextContent('1');

    await user.click(folder);
    expect(screen.getByRole('heading', { level: 1, name: 'Filtered requests' })).toBeInTheDocument();
    expect(rowNames()).toEqual(['Promo Bot']);

    await user.click(screen.getByRole('button', { name: 'Back to requests' }));
    expect(rowNames()).toEqual(['Stranger']);
  });

  it('explains an empty Filtered folder', async () => {
    inbox = [INBOX[0], INBOX[2]];
    const { user } = await renderLoaded();
    await openRequests(user);
    await user.click(screen.getByRole('button', { name: /filtered requests/i }));
    expect(screen.getByRole('heading', { name: 'Nothing filtered' })).toBeInTheDocument();
    expect(screen.getByText('Bulk and low-quality requests would show up here.')).toBeInTheDocument();
  });

  it('Back steps out one level at a time, and coming back starts at Requests', async () => {
    const { user } = await renderLoaded();
    await openRequests(user);
    await user.click(screen.getByRole('button', { name: /filtered requests/i }));
    await user.click(screen.getByRole('button', { name: 'Back to requests' }));
    await user.click(screen.getByRole('button', { name: 'Back to messages' }));
    expect(rowNames()).toEqual(['Maya', 'Tony Fadd']);
    await openRequests(user);
    expect(rowNames()).toEqual(['Stranger']);
  });

  it('a request is not pinnable', async () => {
    const { user } = await renderLoaded();
    await openRequests(user);
    fireEvent.contextMenu(rowOf('Stranger'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(openButton('Stranger'));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-req');
  });

  describe('Accept and Decline on the row', () => {
    const rowButtons = () => within(rowOf('Stranger'));

    it('Accept accepts, confirms and reloads the inbox', async () => {
      const { user } = await renderLoaded();
      await openRequests(user);
      inbox = INBOX.map((c) => (c.id === 'c-req' ? { ...c, lane: 'chats' } : c));
      await user.click(rowButtons().getByRole('button', { name: 'Accept Stranger' }));

      await waitFor(() => expect(feedback.success).toHaveBeenCalledWith('You can now message Stranger'));
      expect(apiSpy).toHaveBeenCalledWith({ method: 'post', url: '/v1/conversations/c-req/accept' });
      expect(inboxCalls()).toHaveLength(2);
      expect(screen.getByRole('heading', { name: 'No requests' })).toBeInTheDocument();
    });

    it('Decline declines and the empty Requests view explains itself', async () => {
      const { user } = await renderLoaded();
      await openRequests(user);
      inbox = INBOX.filter((c) => c.id !== 'c-req');
      await user.click(rowButtons().getByRole('button', { name: 'Decline Stranger' }));

      await waitFor(() => expect(feedback.success).toHaveBeenCalledWith('Request from Stranger declined'));
      expect(apiSpy).toHaveBeenCalledWith({ method: 'post', url: '/v1/conversations/c-req/decline' });
      expect(screen.getByRole('heading', { name: 'No requests' })).toBeInTheDocument();
      expect(screen.getByText('Messages from people you don’t know yet wait here. They never notify you.')).toBeInTheDocument();
    });

    it('both buttons lock and say what is happening while it works', async () => {
      const original = apiSpy.getMockImplementation();
      let finish;
      apiSpy.mockImplementation((config) => (/\/accept$/.test(config.url)
        ? new Promise((resolve) => { finish = () => resolve({ data: {} }); }) : original(config)));
      const { user } = await renderLoaded();
      await openRequests(user);
      await user.click(rowButtons().getByRole('button', { name: 'Accept Stranger' }));

      expect(rowButtons().getByText('Accepting…')).toBeDisabled();
      expect(rowButtons().getByRole('button', { name: 'Decline Stranger' })).toBeDisabled();
      await act(async () => { finish(); });
    });

    it.each([
      ['Accept', 'accept', 'Couldn’t accept this request. Try again.'],
      ['Decline', 'decline', 'Couldn’t decline this request. Try again.'],
    ])('a failed %s says so and leaves the request in place', async (label, action, message) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const original = apiSpy.getMockImplementation();
      apiSpy.mockImplementation((config) => (config.url.endsWith(`/${action}`)
        ? Promise.reject(new Error('down')) : original(config)));
      const { user } = await renderLoaded();
      await openRequests(user);
      await user.click(rowButtons().getByRole('button', { name: `${label} Stranger` }));

      await waitFor(() => expect(feedback.error).toHaveBeenCalledWith(message));
      expect(rowNames()).toEqual(['Stranger']);
      expect(rowButtons().getByRole('button', { name: `${label} Stranger` })).toBeEnabled();
    });
  });
});

// ===========================================================================
describe('MessagePage — the counts', () => {
  const unread = () => screen.getByRole('tab', { name: /^Unread/ }).textContent;

  it('counts unread chats on the Unread filter, and waiting requests on their row', async () => {
    await renderLoaded();
    expect(unread()).toBe('Unread1');
    expect(requestCard().querySelector('.udm-linkrow__count')).toHaveTextContent('1 waiting');
  });

  it('shows no number with nothing unread', async () => {
    inbox = [
      conv({ id: 'c-1', otherUsername: 'A' }),
      conv({ id: 'c-2', otherUsername: 'B', lane: 'requests' }),
      conv({ id: 'c-3', otherUsername: 'C', lane: 'requests' }),
    ];
    await renderLoaded();
    expect(unread()).toBe('Unread');
    expect(requestCard().querySelector('.udm-linkrow__count')).toHaveTextContent('2 waiting');
  });

  it('unread requests do not count as unread — requests never notify', async () => {
    inbox = [
      conv({ id: 'c-1', otherUsername: 'A' }),
      conv({ id: 'c-2', otherUsername: 'B', lane: 'requests', unreadCount: 3 }),
    ];
    await renderLoaded();
    expect(unread()).toBe('Unread');
  });
});

// ===========================================================================
describe('MessagePage — conversation rows', () => {
  it('shows the last message, with "You:" for one the user sent', async () => {
    await renderLoaded();
    expect(rowOf('Maya').querySelector('.udm-conv__preview')).toHaveTextContent(/^see you at the show$/);
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__preview')).toHaveTextContent('You: new single friday');
  });

  it.each([
    [{ lastMessagePreview: 'Sent support', lastMessageMine: false }, 'Sent you support'],
    [{ lastMessagePreview: 'Sent support', lastMessageMine: true }, 'You sent support'],
    [{ lastMessagePreview: 'Shared a track', lastMessageMine: false }, /^Shared a song$/],
    [{ lastMessagePreview: 'Shared a track', lastMessageMine: true }, 'You: Shared a song'],
    [{ lastMessagePreview: '' }, 'No messages yet'],
  ])('words the preview for %j', async (fields, expected) => {
    inbox = [conv({ id: 'c-1', otherUsername: 'Maya', ...fields })];
    await renderLoaded();
    expect(rowOf('Maya').querySelector('.udm-conv__preview')).toHaveTextContent(expected);
  });

  it('a shared song shows by name and plays from the row, without opening the chat', async () => {
    inbox = [conv({
      id: 'c-1', otherUsername: 'Maya', lastMessagePreview: 'Shared a track',
      lastSongId: 's-1', lastSongTitle: 'Night Shift', lastSongArtworkUrl: 'https://cdn.test/ns.jpg',
    })];
    const original = apiSpy.getMockImplementation();
    apiSpy.mockImplementation((config) => (config.url === '/v1/media/song/s-1'
      ? Promise.resolve({ data: { songId: 's-1', title: 'Night Shift', fileUrl: 'https://cdn.test/ns.mp3', artist: { userId: 'u-a', username: 'Tony Fadd' } } })
      : original(config)));
    const { user } = await renderLoaded();
    expect(rowOf('Maya').querySelector('.udm-conv__preview')).toHaveTextContent('Night Shift');
    await user.click(within(rowOf('Maya')).getByRole('button', { name: 'Play Night Shift' }));
    await waitFor(() => expect(requestPlay).toHaveBeenCalledWith(expect.objectContaining({
      songId: 's-1', fileUrl: 'https://cdn.test/ns.mp3', artistName: 'Tony Fadd',
    })));
    expect(screen.queryByTestId('thread')).not.toBeInTheDocument();
  });

  it('shows a person’s area only when it isn’t the user’s own', async () => {
    authState.user = { userId: 'me', username: 'charles', jurisdiction: { jurisdictionId: 'jur-harlem', name: 'Harlem' } };
    inbox = [
      conv({ id: 'c-1', otherUsername: 'Maya', otherJurisdictionName: 'Harlem' }),
      conv({ id: 'c-2', otherUsername: 'Tony', otherJurisdictionName: 'Queens' }),
    ];
    await renderLoaded();
    expect(rowOf('Maya').querySelector('.udm-conv__place')).toBeNull();
    expect(rowOf('Tony').querySelector('.udm-conv__place')).toHaveTextContent('Queens');
  });

  it('shows how long ago the last message was', async () => {
    await renderLoaded();
    expect(rowOf('Maya').querySelector('.udm-conv__time')).toHaveTextContent('5m');
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__time')).toHaveTextContent('2h');
  });

  it('shows an unread badge, and a seen marker when the other person has read it', async () => {
    await renderLoaded();
    expect(rowOf('Maya').querySelector('.udm-count')).toHaveTextContent('2');
    expect(rowOf('Tony Fadd').querySelector('.udm-count')).toBeNull();
    expect(within(rowOf('Tony Fadd')).getByText('Seen')).toBeInTheDocument();
  });

  it('describes the row for screen readers', async () => {
    await renderLoaded();
    expect(openButton('Maya')).toHaveAccessibleName('Maya, active now, 2 unread');
    expect(openButton('Tony Fadd')).toHaveAccessibleName('Tony Fadd');
  });

  it('falls back to "Unknown" when the name is missing from the response', async () => {
    inbox = [conv({ id: 'c-1', otherUsername: undefined })];
    await renderLoaded();
    expect(rowNames()).toEqual(['Unknown']);
    expect(rowOf('Unknown').querySelector('.udm-avatar')).toHaveTextContent('?');
  });

  // The server sends null when the other account is gone. It used to take the
  // whole inbox down ("Cannot read properties of null (reading 'trim')").
  it('a conversation whose account is gone shows "Unknown", and the rest of the inbox stays up', async () => {
    inbox = [
      conv({ id: 'c-1', otherUsername: null, lastMessagePreview: 'still here' }),
      conv({ id: 'c-2', otherUsername: 'Maya' }),
      conv({ id: 'c-3', otherUsername: null, lane: 'requests' }),
    ];
    const { user } = await renderLoaded();
    expect(rowNames().sort()).toEqual(['Maya', 'Unknown']);
    expect(rowOf('Unknown').querySelector('.udm-avatar')).toHaveTextContent('?');
    expect(requestCard()).toHaveTextContent('Someone');
    await user.click(openButton('Unknown'));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-1');
  });
});

// ===========================================================================
describe('MessagePage — the circles', () => {
  const HOME = { jurisdictionId: 'jur-harlem', name: 'Harlem' };
  const circles = () => screen.getByRole('region', { name: /^New music and people in / });
  const circleNames = () => within(circles()).getAllByRole('button').map((b) => b.getAttribute('aria-label'));

  it('shows who is active, and opens their chat', async () => {
    const { user } = await renderLoaded();
    expect(circleNames()).toEqual(['Maya, active now. Open chat']);
    await user.click(within(circles()).getByRole('button', { name: 'Maya, active now. Open chat' }));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-maya');
  });

  it('then people from the user’s area, each opening their profile', async () => {
    authState.user = { userId: 'me', username: 'charles', jurisdiction: HOME };
    nearby = [{ userId: 'n-1', name: 'Lenox Kid', role: 'artist' }, { userId: 'n-2', name: 'Dee Dee', role: 'listener' }];
    const { user } = await renderLoaded();
    await within(circles()).findByRole('button', { name: /^Lenox Kid/ });
    expect(circles()).toHaveAccessibleName('New music and people in Harlem');
    expect(circleNames()).toEqual([
      'Maya, active now. Open chat', 'Lenox Kid, from Harlem. View profile', 'Dee Dee, from Harlem. View profile',
    ]);
    await user.click(within(circles()).getByRole('button', { name: /^Lenox Kid/ }));
    expect(navigateSpy).toHaveBeenLastCalledWith('/artist/n-1');
    await user.click(within(circles()).getByRole('button', { name: /^Dee Dee/ }));
    expect(navigateSpy).toHaveBeenLastCalledWith('/user/n-2');
  });

  it('never shows someone twice: people the user already has a chat or request with are left out', async () => {
    authState.user = { userId: 'me', username: 'charles', jurisdiction: HOME };
    nearby = [{ userId: 'u-tony', name: 'Tony Fadd', role: 'artist' }, { userId: 'u-stranger', name: 'Stranger' }, { userId: 'n-1', name: 'Lenox Kid' }];
    await renderLoaded();
    await within(circles()).findByRole('button', { name: /^Lenox Kid/ });
    expect(circleNames()).toEqual(['Maya, active now. Open chat', 'Lenox Kid, from Harlem. View profile']);
  });

  it('New music comes first when there is some, with how many are new', async () => {
    alerts = { inApp: true, unseen: 2, preview: [{ alertId: 'al-1', coverUrl: 'https://cdn.test/a.jpg' }] };
    await renderLoaded();
    await within(circles()).findByRole('button', { name: 'New music, 2 new' });
    expect(circleNames()).toEqual(['New music, 2 new', 'Maya, active now. Open chat']);
  });
});

// ===========================================================================
describe('MessagePage — opening a conversation', () => {
  it('opens the thread for that conversation', async () => {
    const { user } = await renderLoaded();
    expect(screen.queryByTestId('thread')).not.toBeInTheDocument();
    await user.click(openButton('Tony Fadd'));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-tony');
    expect(screen.getByTestId('thread-name')).toHaveTextContent('Tony Fadd');
  });

  it('clears the row’s unread count and the filter’s straight away', async () => {
    const { user } = await renderLoaded();
    await user.click(openButton('Maya'));
    expect(rowOf('Maya').querySelector('.udm-count')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Unread' })).toHaveTextContent(/^Unread$/);
  });

  it('tells the app to recount unread when a thread is opened', async () => {
    const { user } = await renderLoaded();
    const heard = vi.fn();
    window.addEventListener('unis:messages-updated', heard);
    await user.click(openButton('Maya'));
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener('unis:messages-updated', heard);
  });

  it('starts loading the thread the moment the row is pressed', async () => {
    await renderLoaded();
    fireEvent.pointerDown(openButton('Tony Fadd'));
    expect(prefetchThread).toHaveBeenCalledWith('me', 'c-tony');
  });

  it('passes whether the other person is online', async () => {
    const { user } = await renderLoaded();
    await user.click(openButton('Maya'));
    expect(screen.getByTestId('thread-online')).toHaveTextContent('true');
    await user.click(openButton('Tony Fadd'));
    expect(screen.getByTestId('thread-online')).toHaveTextContent('false');
  });

  it('the thread\'s back button closes it', async () => {
    const { user } = await renderLoaded();
    await user.click(openButton('Maya'));
    await user.click(screen.getByRole('button', { name: 'thread-back' }));
    expect(screen.queryByTestId('thread')).not.toBeInTheDocument();
  });
});

// ===========================================================================
describe('MessagePage — search', () => {
  it('filters by name, ignoring case', async () => {
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'TONY');
    expect(rowNames()).toEqual(['Tony Fadd']);
  });

  it('filters by what was said', async () => {
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'show');
    expect(rowNames()).toEqual(['Maya']);
  });

  it('filters by the person\'s area', async () => {
    inbox = [conv({ id: 'c-1', otherUsername: 'Maya', otherJurisdictionName: 'Uptown Harlem' }), conv({ id: 'c-2', otherUsername: 'Tony' })];
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'uptown');
    expect(rowNames()).toEqual(['Maya']);
  });

  it('says when nothing matches', async () => {
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'zzz');
    expect(await screen.findByText('No matches for “zzz”.')).toBeInTheDocument();
    expect(rowNames()).toEqual([]);
  });

  it('your chats come first, then everyone else on Unis', async () => {
    found = [
      { id: 'u-tony', name: 'Tony Fadd' },                         // already a chat
      { id: 'me', name: 'charles' },                               // never the user
      { id: 'u-tonya', name: 'Tonya', subtitle: 'Uptown Harlem' },
    ];
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'ton');
    expect(await screen.findByRole('heading', { name: 'People on Unis' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your chats' })).toBeInTheDocument();
    expect(rowNames()).toEqual(['Tony Fadd']);
    expect(screen.queryByRole('button', { name: 'Message Tony Fadd' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Message charles' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Message Tonya' }));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'draft-u-tonya');
    expect(searchBox()).toHaveValue('');
  });

  it('waits for a pause in typing, and for two letters, before looking people up', async () => {
    const { user } = await renderLoaded();
    const lookups = () => apiSpy.mock.calls.map(([c]) => c.url).filter((u) => u.startsWith('/v1/search?'));
    await user.type(searchBox(), 't');
    await new Promise((r) => setTimeout(r, 300));
    expect(lookups()).toEqual([]);
    await user.type(searchBox(), 'ony');
    await waitFor(() => expect(lookups()).toEqual(['/v1/search?q=tony&type=user&limit=12']));
  });

  it('still shows matching chats when looking people up fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const original = apiSpy.getMockImplementation();
    apiSpy.mockImplementation((config) => (config.url.startsWith('/v1/search?')
      ? Promise.reject(new Error('down')) : original(config)));
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'tony');
    expect(await screen.findByText('Searching for people isn’t working right now.')).toBeInTheDocument();
    expect(rowNames()).toEqual(['Tony Fadd']);
  });

  it('looks through every chat, whatever filter is on', async () => {
    const { user } = await renderLoaded();
    await user.click(screen.getByRole('tab', { name: /^Unread/ }));
    expect(rowNames()).toEqual(['Maya']);
    await user.type(searchBox(), 'tony');
    expect(rowNames()).toEqual(['Tony Fadd']);
  });

  it('puts the circles, filters and requests row away while searching', async () => {
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'maya');
    expect(requestCard()).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^New music/ })).not.toBeInTheDocument();
  });

  it('finds someone waiting in Requests by name, and opens their message', async () => {
    found = [{ id: 'u-stranger', name: 'Stranger' }]; // already a conversation: not offered twice
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'stran');
    expect(screen.getByRole('heading', { name: 'Requests' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your chats' })).not.toBeInTheDocument();
    expect(rowNames()).toEqual(['Stranger']);
    await waitFor(() => expect(apiSpy.mock.calls.some(([c]) => c.url.startsWith('/v1/search?q=stran&'))).toBe(true));
    expect(screen.queryByText(/^No matches/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Message Stranger' })).not.toBeInTheDocument();
    expect(within(rowOf('Stranger')).getByRole('button', { name: 'Accept Stranger' })).toBeInTheDocument();

    await user.click(openButton('Stranger'));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-req');
  });

  it('chats come before requests, and Filtered is searched too', async () => {
    inbox = [
      conv({ id: 'c-1', otherUsername: 'Sam Chat' }),
      conv({ id: 'c-2', otherUsername: 'Sam Request', lane: 'requests' }),
      conv({ id: 'c-3', otherUsername: 'Sam Filtered', lane: 'filtered' }),
      conv({ id: 'c-4', otherUsername: 'Other Request', lane: 'requests', lastMessagePreview: 'hi from sam' }),
    ];
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'sam');
    expect(rowNames()).toEqual(['Sam Chat', 'Sam Request', 'Sam Filtered']);
    expect(Array.from(document.querySelectorAll('.udm-list__group')).map((h) => h.textContent)).toEqual(['Your chats', 'Requests']);
  });

  it('Escape and the clear button clear the search', async () => {
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'tony');
    await user.keyboard('{Escape}');
    expect(searchBox()).toHaveValue('');
    expect(rowNames()).toEqual(['Maya', 'Tony Fadd']);

    await user.type(searchBox(), 'tony');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(searchBox()).toHaveValue('');
    expect(rowNames()).toEqual(['Maya', 'Tony Fadd']);
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
  });

  // The search box isn't on the Requests view, so what's typed in it must not
  // hide anyone there. Way in: search, then "Message" on an artist poster
  // whose thread is a request.
  it('what is typed in the search never hides anyone in Requests', async () => {
    authState.user = { userId: 'me', username: 'charles', jurisdiction: { jurisdictionId: 'jur-harlem', name: 'Harlem' } };
    standings = { state: 'LIVE', entries: [{ targetId: 'u-stranger', rank: 1, name: 'Stranger' }] };
    const { user } = await renderLoaded();
    await user.type(searchBox(), 'tony');
    await user.click(await screen.findByRole('button', { name: 'Message Stranger' }));
    expect(listTitle()).toBe('Requests');
    expect(rowNames()).toEqual(['Stranger']);
    expect(screen.queryByText('Nothing here right now.')).not.toBeInTheDocument();
  });
});

// ===========================================================================
describe('MessagePage — filter chips', () => {
  const CHIPS = [
    conv({ id: 'c-1', otherUserId: 'u-1', otherUsername: 'Artist Unread', otherRole: 'artist', unreadCount: 2 }),
    conv({ id: 'c-2', otherUserId: 'u-2', otherUsername: 'Fan Supporter', otherSupportsMe: true }),
    conv({ id: 'c-3', otherUserId: 'u-3', otherUsername: 'Plain Listener', unreadCount: 1 }),
  ];
  const chip = (name) => within(screen.getByRole('tablist', { name: 'Filter conversations' })).getByRole('tab', { name });

  beforeEach(() => { inbox = CHIPS; });

  it('starts on All, with the unread count on Unread', async () => {
    await renderLoaded();
    expect(chip('All')).toHaveAttribute('aria-selected', 'true');
    expect(chip(/^Unread/)).toHaveTextContent('Unread2');
    expect(rowNames()).toEqual(['Artist Unread', 'Fan Supporter', 'Plain Listener']);
  });

  it.each([
    [/^Unread/, ['Artist Unread', 'Plain Listener']],
    ['Artists', ['Artist Unread']],
    ['Supporters', ['Fan Supporter']],
  ])('%s shows only those chats', async (name, names) => {
    const { user } = await renderLoaded();
    await user.click(chip(name));
    expect(chip(name)).toHaveAttribute('aria-selected', 'true');
    expect(rowNames()).toEqual(names);
  });

  it('the Unread count stays while Unread is chosen', async () => {
    const { user } = await renderLoaded();
    await user.click(chip(/^Unread/));
    expect(chip(/^Unread/)).toHaveTextContent(/^Unread2$/);
  });

  it('a chip with nothing in it says so', async () => {
    inbox = [CHIPS[2]];
    const { user } = await renderLoaded();
    await user.click(chip('Artists'));
    expect(screen.getByText('Nothing here right now.')).toBeInTheDocument();
  });

  it('there are no chips before the user has any chats', async () => {
    inbox = [];
    await renderLoaded();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });
});

// ===========================================================================
describe('MessagePage — pinned chats', () => {
  const PINS = [
    conv({ id: 'c-1', otherUserId: 'u-1', otherUsername: 'First' }),
    conv({ id: 'c-2', otherUserId: 'u-2', otherUsername: 'Second' }),
    conv({ id: 'c-3', otherUserId: 'u-3', otherUsername: 'Third', pinnedAt: '2026-11-19T10:00:00Z' }),
    conv({ id: 'c-4', otherUserId: 'u-4', otherUsername: 'Fourth', pinnedAt: '2026-11-18T10:00:00Z' }),
  ];
  const pinCalls = () => apiSpy.mock.calls.map(([c]) => c).filter((c) => c.method === 'put');

  beforeEach(() => { inbox = PINS; });

  it('pinned chats sit on top, in the order they were pinned, marked as pinned', async () => {
    await renderLoaded();
    expect(rowNames()).toEqual(['Fourth', 'Third', 'First', 'Second']);
    expect(rowOf('Fourth')).toHaveClass('pinned');
    expect(openButton('Fourth')).toHaveAccessibleName('Fourth, pinned');
    expect(rowOf('Fourth').querySelector('.udm-pin')).not.toBeNull();
    expect(rowOf('First')).not.toHaveClass('pinned');
  });

  it('right-click offers Pin chat; pinning moves the chat up and is saved', async () => {
    const { user } = await renderLoaded();
    fireEvent.contextMenu(rowOf('Second'), { clientX: 40, clientY: 60 });
    const menu = screen.getByRole('menu', { name: 'Options for Second' });
    await user.click(within(menu).getByRole('menuitem', { name: 'Pin chat' }));

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(rowNames()).toEqual(['Fourth', 'Third', 'Second', 'First']);
    await waitFor(() => expect(feedback.success).toHaveBeenCalledWith('Pinned Second', { id: 'dm-pin' }));
    expect(pinCalls()).toEqual([{ method: 'put', url: '/v1/conversations/c-2/pin', data: { pinned: true } }]);
  });

  it('a pinned chat offers Unpin chat', async () => {
    const { user } = await renderLoaded();
    fireEvent.contextMenu(rowOf('Third'));
    await user.click(screen.getByRole('menuitem', { name: 'Unpin chat' }));

    await waitFor(() => expect(feedback.success).toHaveBeenCalledWith('Unpinned Third', { id: 'dm-pin' }));
    expect(pinCalls()).toEqual([{ method: 'put', url: '/v1/conversations/c-3/pin', data: { pinned: false } }]);
    expect(rowNames()).toEqual(['Fourth', 'First', 'Second', 'Third']);
  });

  it('a pin that fails is undone, with the reason', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const original = apiSpy.getMockImplementation();
    apiSpy.mockImplementation((config) => (config.method === 'put'
      ? Promise.reject({ response: { status: 400, data: { error: 'You can pin up to 3 chats.' } } }) : original(config)));
    const { user } = await renderLoaded();
    fireEvent.contextMenu(rowOf('Second'));
    await user.click(screen.getByRole('menuitem', { name: 'Pin chat' }));

    await waitFor(() => expect(feedback.error).toHaveBeenCalledWith('You can pin up to 3 chats.', { id: 'dm-pin' }));
    expect(rowNames()).toEqual(['Fourth', 'Third', 'First', 'Second']);
  });

  it('no more than three: a fourth pin is refused before asking the server', async () => {
    inbox = PINS.map((c) => ({ ...c, pinnedAt: c.id === 'c-2' ? null : (c.pinnedAt || '2026-11-17T10:00:00Z') }));
    const { user } = await renderLoaded();
    fireEvent.contextMenu(rowOf('Second'));
    await user.click(screen.getByRole('menuitem', { name: 'Pin chat' }));

    expect(feedback.info).toHaveBeenCalledWith('You can pin up to 3 chats. Unpin one first.', { id: 'dm-pin' });
    expect(pinCalls()).toEqual([]);
  });

  // jsdom's pointer events drop pointerType and clientX, so set them by hand.
  const touch = (el, type, x, y) => {
    const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
    Object.defineProperty(e, 'pointerType', { value: 'touch' });
    act(() => { el.dispatchEvent(e); });
  };

  it('a long press on a phone opens the same menu, without also opening the chat', async () => {
    await renderLoaded();
    vi.useFakeTimers();
    const row = openButton('First');
    touch(row, 'pointerdown', 20, 20);
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.getByRole('menu', { name: 'Options for First' })).toBeInTheDocument();

    fireEvent.click(row);
    expect(screen.queryByTestId('thread')).not.toBeInTheDocument();
  });

  it('moving the finger cancels the long press', async () => {
    await renderLoaded();
    vi.useFakeTimers();
    const row = openButton('First');
    touch(row, 'pointerdown', 20, 20);
    touch(row, 'pointermove', 20, 60);
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('Escape or a press outside closes the menu', async () => {
    await renderLoaded();
    fireEvent.contextMenu(rowOf('First'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.contextMenu(rowOf('First'));
    fireEvent.pointerDown(document.querySelector('.udm-pinlayer'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('the open thread can pin its own chat', async () => {
    const { user } = await renderLoaded();
    await user.click(openButton('First'));
    expect(screen.getByTestId('thread-pinned')).toHaveTextContent('false');
    await user.click(screen.getByRole('button', { name: 'thread-pin' }));
    await waitFor(() => expect(pinCalls()).toEqual([{ method: 'put', url: '/v1/conversations/c-1/pin', data: { pinned: true } }]));
    expect(screen.getByTestId('thread-pinned')).toHaveTextContent('true');
  });
});

// ===========================================================================
describe('MessagePage — new message', () => {
  const openPicker = (user) => user.click(headerButton('New message'));

  it('opens the people picker, never offering the user themselves', async () => {
    const { user } = await renderLoaded();
    await openPicker(user);
    expect(screen.getByTestId('picker')).toHaveAttribute('data-exclude', 'me');
  });

  it('picking someone you already chat with opens that conversation', async () => {
    const { user } = await renderLoaded();
    await openPicker(user);
    await user.click(screen.getByRole('button', { name: 'pick-maya' }));

    expect(screen.queryByTestId('picker')).not.toBeInTheDocument();
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-maya');
    expect(screen.getByTestId('thread')).toHaveAttribute('data-draft', 'false');
  });

  it('picking someone new starts a draft — nothing is created until a message is sent', async () => {
    const { user } = await renderLoaded();
    await openPicker(user);
    await user.click(screen.getByRole('button', { name: 'pick-new' }));

    const thread = screen.getByTestId('thread');
    expect(thread).toHaveAttribute('data-conversation', 'draft-u-new');
    expect(thread).toHaveAttribute('data-draft', 'true');
    expect(screen.getByTestId('thread-name')).toHaveTextContent('Newcomer');
    expect(screen.getByTestId('thread-online')).toHaveTextContent('false');
    expect(rowNames()).toEqual(['Maya', 'Tony Fadd']); // no new row yet
    expect(inboxCalls()).toHaveLength(1);
  });

  it('picking someone whose thread is a request opens it in Requests', async () => {
    const { user } = await renderLoaded();
    await openPicker(user);
    await user.click(screen.getByRole('button', { name: 'pick-stranger' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Requests' })).toBeInTheDocument();
    expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-req');
  });

  it('once the draft\'s first message creates the conversation, the thread switches to it', async () => {
    const { user } = await renderLoaded();
    await openPicker(user);
    await user.click(screen.getByRole('button', { name: 'pick-new' }));

    inbox = [conv({ id: 'c-new', otherUserId: 'u-new', otherUsername: 'Newcomer', lastMessagePreview: 'hi', lastMessageMine: true }), ...INBOX];
    await user.click(screen.getByRole('button', { name: 'thread-activity' }));

    await waitFor(() => expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-new'));
    expect(screen.getByTestId('thread')).toHaveAttribute('data-draft', 'false');
    expect(rowNames()[0]).toBe('Newcomer');
  });
});

// ===========================================================================
describe('MessagePage — arriving from a profile\'s Message button', () => {
  it('opens the existing conversation with that person', async () => {
    await renderLoaded({ state: { compose: { userId: 'u-tony', username: 'Tony Fadd' } } });
    await waitFor(() => expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-tony'));
  });

  it('starts a draft with someone new, keeping their name', async () => {
    await renderLoaded({ state: { compose: { userId: 'u-new', username: 'Newcomer', photoUrl: null } } });
    await waitFor(() => expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'draft-u-new'));
    expect(screen.getByTestId('thread-name')).toHaveTextContent('Newcomer');
  });

  it('clears the compose target from history so a refresh does not reopen it', async () => {
    await renderLoaded({ state: { compose: { userId: 'u-tony' } } });
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('/messages', { replace: true, state: {} }));
  });

  it('still accepts the older openWith form', async () => {
    await renderLoaded({ state: { openWith: 'u-maya' } });
    await waitFor(() => expect(screen.getByTestId('thread')).toHaveAttribute('data-conversation', 'c-maya'));
  });
});

// ===========================================================================
describe('MessagePage — live updates', () => {
  const incoming = (overrides = {}) => ({
    id: 'm-9', conversationId: 'c-tony', senderId: 'u-tony', body: 'you there?', createdAt: new Date().toISOString(),
    ...overrides,
  });

  it('a new message moves its conversation to the top and counts as unread', async () => {
    await renderLoaded();
    act(() => { socket.onMessage(incoming()); });

    expect(rowNames()).toEqual(['Tony Fadd', 'Maya']);
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__preview')).toHaveTextContent(/^you there\?$/);
    expect(rowOf('Tony Fadd').querySelector('.udm-count')).toHaveTextContent('1');
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__time')).toHaveTextContent('now');
  });

  it('does not count as unread when that thread is open', async () => {
    const { user } = await renderLoaded();
    await user.click(openButton('Tony Fadd'));
    act(() => { socket.onMessage(incoming()); });

    expect(rowOf('Tony Fadd').querySelector('.udm-count')).toBeNull();
    expect(screen.getByTestId('thread-incoming')).toHaveTextContent('m-9');
  });

  it('the user\'s own message from another device is not unread', async () => {
    await renderLoaded();
    act(() => { socket.onMessage(incoming({ senderId: 'me', body: 'sent from my phone' })); });
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__preview')).toHaveTextContent('You: sent from my phone');
    expect(rowOf('Tony Fadd').querySelector('.udm-count')).toBeNull();
  });

  it('a media-only message previews as support or a shared song', async () => {
    await renderLoaded();
    act(() => { socket.onMessage(incoming({ body: '', supportPaymentId: 7 })); });
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__preview')).toHaveTextContent('Sent you support');
  });

  it('reloads the inbox once after a burst of messages', async () => {
    await renderLoaded();
    vi.useFakeTimers();
    act(() => {
      socket.onMessage(incoming({ id: 'm-1' }));
      socket.onMessage(incoming({ id: 'm-2' }));
      socket.onMessage(incoming({ id: 'm-3' }));
    });
    expect(inboxCalls()).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(inboxCalls()).toHaveLength(2);
  });

  it('shows "typing" on the row and in the open thread, and clears it when the message lands', async () => {
    const { user } = await renderLoaded();
    await user.click(openButton('Tony Fadd'));
    act(() => { socket.handlers.onTyping({ conversationId: 'c-tony', typing: true }); });

    expect(rowOf('Tony Fadd').querySelector('.udm-conv__preview--typing')).not.toBeNull();
    expect(screen.getByTestId('thread-typing')).toHaveTextContent('true');

    act(() => { socket.onMessage(incoming()); });
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__preview--typing')).toBeNull();
    expect(screen.getByTestId('thread-typing')).toHaveTextContent('false');
  });

  it('a "typing" with no follow-up expires on its own', async () => {
    await renderLoaded();
    vi.useFakeTimers();
    act(() => { socket.handlers.onTyping({ conversationId: 'c-tony', typing: true }); });
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__preview--typing')).not.toBeNull();

    act(() => { vi.advanceTimersByTime(6000); });
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__preview--typing')).toBeNull();
  });

  it('presence updates who is active now', async () => {
    await renderLoaded();
    act(() => { socket.handlers.onPresence({ userId: 'u-tony', online: true }); });
    expect(screen.getByRole('button', { name: 'Tony Fadd, active now. Open chat' })).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Maya, active now. Open chat' })).toBeInTheDocument();
    act(() => { socket.handlers.onPresence({ userId: 'u-maya', online: false }); });
    expect(screen.queryByRole('button', { name: 'Maya, active now. Open chat' })).not.toBeInTheDocument();
  });

  it('a conversation change elsewhere reloads the inbox', async () => {
    await renderLoaded();
    vi.useFakeTimers();
    act(() => { socket.handlers.onConversation({}); });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(inboxCalls()).toHaveLength(2);
  });
});

// ===========================================================================
describe('MessagePage — the thread reporting back', () => {
  it('a message sent in the thread updates its row at once', async () => {
    const { user } = await renderLoaded();
    await user.click(openButton('Tony Fadd'));
    await user.click(screen.getByRole('button', { name: 'thread-activity' }));

    expect(rowNames()[0]).toBe('Tony Fadd');
    expect(rowOf('Tony Fadd').querySelector('.udm-conv__preview')).toHaveTextContent('You: sent from thread');
  });

  it('accepting a request in the thread returns to the inbox and reloads', async () => {
    const { user } = await renderLoaded();
    await openRequests(user);
    await user.click(openButton('Stranger'));
    inbox = INBOX.map((c) => (c.id === 'c-req' ? { ...c, lane: 'chats' } : c));
    await user.click(screen.getByRole('button', { name: 'thread-accepted' }));

    expect(listTitle()).toBe('Messages');
    await waitFor(() => expect(rowNames()).toContain('Stranger'));
    expect(inboxCalls()).toHaveLength(2);
  });

  it('declining a request in the thread closes it and reloads', async () => {
    const { user } = await renderLoaded();
    await openRequests(user);
    await user.click(openButton('Stranger'));
    inbox = INBOX.filter((c) => c.id !== 'c-req');
    await user.click(screen.getByRole('button', { name: 'thread-request-gone' }));

    expect(screen.queryByTestId('thread')).not.toBeInTheDocument();
    await waitFor(() => expect(inboxCalls()).toHaveLength(2));
  });
});

// ===========================================================================
describe('MessagePage — settings', () => {
  it('opens the message settings and reloads the inbox when they change', async () => {
    const { user } = await renderLoaded();
    await user.click(headerButton('Message settings'));
    expect(screen.getByTestId('settings')).toBeInTheDocument();

    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole('button', { name: 'settings-changed' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(inboxCalls()).toHaveLength(2);
  });
});

// src/MessagePage.jsx
// Inbox — ★ Dec 2026 craft pass (signed-off mockup "Unis messages inbox"):
//   • no box: the inbox fills the page, header to player (messagesInbox.scss)
//   • title, message settings (faders) and new message (bubble + plus)
//   • one search for people and messages: your chats first, then everyone else
//   • the circles are always there: New music, who's active, then random
//     people from your area (GET /v1/messages/nearby). Pieces: InboxParts.jsx
//   • one row style for everything; requests are the first row, not a card
//   • a shared song shows as a playable tag in its cover's colours
//   • a person's area shows only when it isn't yours
//   • first visit, and the right side on computers: this week's top artists
//     as posters (GET /v1/awards/standings)
// Earlier passes (Oct 2026 premium pass, still true):
//   • rows, tabs and buttons all answer a press; rows start loading their
//     thread the moment a finger lands (utils/dmThreads)
//   • Chats | Requests highlight slides between tabs; skeleton rows while
//     loading; "now · 2m · 5m" stay live
//   • new messages update the row instantly, then the server confirms
//   • PHONE: an open thread takes the whole screen — it slides in over the
//     inbox, the player bar tucks away (a now-playing chip lives in the
//     thread header), the composer rides on top of the keyboard, and the
//     browser's back button / swipe-back / Android back close the thread
//     instead of leaving Messages
// One socket connection lives here and feeds the open thread.
import React, {
  useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef,
} from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiCall } from './components/axiosInstance';
import { useFeedback } from './context/FeedbackContext';
import { useAuth } from './context/AuthContext';
import { useMessagingSocket } from './useMessagingSocket';
import { prefetchThread, parseServerTime, previewFor } from './utils/dmThreads';
import { INTERVAL_IDS } from './utils/idMappings';
import { haptic } from './utils/dmFeedback';
import Layout from './layout';
import MessageThread from './MessageThread';
import MessagePickerSheet from './MessagePickerSheet';
import MessageSettingsSheet from './MessageSettingsSheet';
import {
  ArrowBackIcon, FadersIcon, NewChatIcon, SearchIcon, CloseIcon, FilterIcon,
  MessagesIcon, NoteIcon, SupportIcon, FindIcon, ChevronDownIcon,
} from './icons/UnisIcons';
import './messages.scss';
import './messagesInbox.scss';
import TeamInviteCards from './TeamInviteCards'; // ★ artist team invites
import { NewReleasesView } from './NewReleases'; // ★ release alerts
import { Avatar, VerifiedCheck, PeopleStrip, SongTag, ArtistPosters } from './InboxParts';

const PHONE_QUERY = '(max-width: 820px)';
const TYPING_TTL_MS = 6000;      // a typing "on" with no follow-up expires after this
const REFRESH_DEBOUNCE_MS = 400; // bursts of socket events → one inbox reload
const CLOSE_MS = 340;            // matches the .udm-stage slide in messages.scss
const TICK_MS = 30000;           // relative times refresh this often
const SEARCH_MS = 250;           // pause in typing before looking up people

const IS_IOS = typeof navigator !== 'undefined'
  && (/iP(hone|ad|od)/.test(navigator.userAgent || '')
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

const reducedMotion = () =>
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The backend writes these previews for media-only messages (MessagingService.buildPreview). */
const PREVIEW_SUPPORT = 'Sent support';
const PREVIEW_TRACK = 'Shared a track';

function relativeTime(iso, now) {
  if (!iso) return '';
  const then = parseServerTime(iso);
  const diff = Math.max(0, (now - then.getTime()) / 1000);
  if (diff < 60) return 'now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  if (diff < 604800) return then.toLocaleDateString([], { weekday: 'short' });
  return then.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function pingUnread() {
  window.dispatchEvent(new Event('unis:messages-updated'));
}

function useMediaQuery(query) {
  const read = () => typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, [query]);
  return matches;
}

function useNow(ms) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

// Pinned chats: up to 3, private to you (PUT /v1/conversations/{id}/pin).
const PIN_LIMIT = 3;
const LONG_PRESS_MS = 480;
const MOVE_TOLERANCE = 10;

const PinGlyph = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="udm-pin">
    <path d="M9.5 3.5h5l-.8 6.2 3.3 3.3H7l3.3-3.3z" fill="currentColor" fillOpacity="0.25" />
    <path d="M12 13v7.5" />
  </svg>
);

const pinTime = (c) => {
  const t = parseServerTime(c.pinnedAt).getTime();
  return Number.isNaN(t) ? 0 : t;
};

const Dots = () => (
  <span className="udm-dots" aria-hidden="true"><span /><span /><span /></span>
);

const Preview = ({ conv, typing }) => {
  if (typing) {
    return <span className="udm-conv__preview udm-conv__preview--typing">typing <Dots /></span>;
  }
  const text = conv.lastMessagePreview;
  const you = conv.lastMessageMine ? 'You: ' : '';
  if (text === PREVIEW_SUPPORT) {
    return (
      <span className="udm-conv__preview udm-conv__preview--money">
        <SupportIcon size={15} tone="on" />
        {conv.lastMessageMine ? 'You sent support' : 'Sent you support'}
      </span>
    );
  }
  if (text === PREVIEW_TRACK) {
    return (
      <span className="udm-conv__preview udm-conv__preview--song">
        {conv.lastSongId && conv.lastSongTitle ? (
          <>
            {you && <span className="udm-conv__you">You:</span>}
            <SongTag songId={conv.lastSongId} title={conv.lastSongTitle} artworkUrl={conv.lastSongArtworkUrl} />
          </>
        ) : (
          <>
            <NoteIcon size={15} tone="on" />
            {you}Shared a song
          </>
        )}
      </span>
    );
  }
  return (
    <span className="udm-conv__preview">
      <span className="udm-conv__preview-text">{text ? `${you}${text}` : 'No messages yet'}</span>
    </span>
  );
};

const RowSkeleton = () => (
  <div aria-hidden="true">
    {[58, 72, 46, 64, 52, 68].map((w) => (
      <div key={w} className="udm-row-skel">
        <span className="udm-skel udm-skel--circle" />
        <span className="udm-skel-row__lines">
          <span className="udm-skel udm-skel--line" style={{ width: `${w}%` }} />
          <span className="udm-skel udm-skel--line udm-skel--faint" style={{ width: `${w + 18}%` }} />
        </span>
      </div>
    ))}
  </div>
);

/** "Marcus Bell", "Marcus Bell and Ayana Reed", "Marcus Bell, Ayana Reed and 3 others" */
function namesLine(list) {
  const names = list.map((c) => c.otherUsername || 'Someone');
  if (names.length < 3) return names.join(' and ');
  const others = names.length - 2;
  return `${names[0]}, ${names[1]} and ${others} other${others === 1 ? '' : 's'}`;
}

export default function MessagesPage() {
  const { user } = useAuth();
  const me = user?.userId;
  const location = useLocation();
  const navigate = useNavigate();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const now = useNow(TICK_MS);
  const feedback = useFeedback();

  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [closing, setClosing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('chats');           // view: chats | requests
  // ★ Release alerts: the New releases list replaces the inbox while open
  //   (/messages?view=releases opens it, e.g. from the daily email).
  //   false | 'alerts' (artists you follow) | 'area' (newest from your area)
  const [releasesOpen, setReleasesOpen] = useState(
    () => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'releases' ? 'alerts' : false)
  );
  const [showFiltered, setShowFiltered] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [chip, setChip] = useState('all');           // ★ all | unread | artists | supporters
  const [requestBusy, setRequestBusy] = useState({}); // ★ conversationId → 'accept' | 'decline'
  // ★ This week's top artists in the user's area (first visit + desktop pane).
  const [suggestions, setSuggestions] = useState({ status: 'idle', items: [], live: true });
  // ★ Random people from the user's area for the circles; null while loading.
  const [nearby, setNearby] = useState(null);
  // ★ Search also finds people you haven't messaged: { q, status, items }.
  const [people, setPeople] = useState({ q: '', status: 'idle', items: [] });

  // Live events the open thread consumes.
  const [incoming, setIncoming] = useState(null);
  const [liveReaction, setLiveReaction] = useState(null);
  const [liveRead, setLiveRead] = useState(null);
  const [typingMap, setTypingMap] = useState({});    // conversationId → true
  const [presence, setPresence] = useState({});      // userId → online (overrides the last fetch)

  const udmRef = useRef(null);
  const stageRef = useRef(null);
  // Where the phone thread screen is attached — found after the first render,
  // once the page is in the document (see the comment by createPortal below).
  const [stageHost, setStageHost] = useState(null);
  const typingTimers = useRef({});
  const refreshTimer = useRef(null);
  const closeTimer = useRef(null);
  const composeHandled = useRef(false);

  // Refs so callbacks always see the latest values.
  const conversationsRef = useRef(conversations);
  const loadingRef = useRef(loading);
  const selectedIdRef = useRef(selectedId);
  const isPhoneRef = useRef(isPhone);
  const pathRef = useRef(location.pathname);
  conversationsRef.current = conversations;
  loadingRef.current = loading;
  selectedIdRef.current = selectedId;
  isPhoneRef.current = isPhone;
  pathRef.current = location.pathname;

  // History: on phones, opening a thread adds a history entry whose state
  // names the thread ({ udmThread: conversationId | "to:<userId>" }), so
  // back / swipe-back / Android back close it. entryRef = the thread the
  // current entry stands for.
  const entryRef = useRef(null);
  const restoreRef = useRef(null);
  const closeByButton = useRef(false);

  // Hand-off from a profile / dashboard "Message" button.
  // compose = { userId, username?, photoUrl? }. Legacy openWith still supported.
  const compose = useMemo(
    () => location.state?.compose
      || (location.state?.openWith ? { userId: location.state.openWith } : null),
    [location.state],
  );

  const loadConversations = useCallback(async () => {
    try {
      // No lane → every row you can see, each tagged with its lane.
      const res = await apiCall({ url: '/v1/conversations', useCache: false });
      setConversations(res.data || []);
      setPresence({});
      return res.data || [];
    } catch (err) {
      console.error('[Messages] inbox load failed:', err?.message || err);
      // Keeping the rows already on screen is right, but in silence it looked
      // like nothing had changed — a refresh that quietly failed.
      feedback.error("Couldn't refresh your messages. Check your connection.", { id: 'dm-inbox' });
      return conversationsRef.current;
    } finally {
      setLoading(false);
      pingUnread();
    }
  }, [feedback]);

  const scheduleRefresh = useCallback(() => {
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(loadConversations, REFRESH_DEBOUNCE_MS);
  }, [loadConversations]);

  useEffect(() => { loadConversations(); }, [loadConversations]);

  useEffect(() => () => {
    clearTimeout(refreshTimer.current);
    clearTimeout(closeTimer.current);
    Object.values(typingTimers.current).forEach(clearTimeout);
  }, []);

  // iPhone only shows :active press states when the page listens for touches.
  useEffect(() => {
    const noop = () => {};
    document.addEventListener('touchstart', noop, { passive: true });
    return () => document.removeEventListener('touchstart', noop);
  }, []);

  /** Reflect a message in its inbox row right away; the next refresh confirms. */
  const patchRow = useCallback((msg, { mine, open }) => {
    setConversations((prev) => {
      const i = prev.findIndex((c) => c.id === msg.conversationId);
      if (i < 0) return prev;
      const c = prev[i];
      const next = {
        ...c,
        lastMessagePreview: previewFor(msg) || c.lastMessagePreview,
        lastMessageMine: mine,
        lastMessageAt: msg.createdAt || c.lastMessageAt,
        lastMessageSeen: false,
        // The live message only has the song's id; its title and cover come
        // with the refresh that follows.
        lastSongId: null,
        lastSongTitle: null,
        lastSongArtworkUrl: null,
        unreadCount: mine || open ? 0 : (c.unreadCount || 0) + 1,
      };
      return [next, ...prev.slice(0, i), ...prev.slice(i + 1)];
    });
  }, []);

  // ── Opening and closing threads ───────────────────────────────────────────
  const pushThreadEntry = useCallback((key) => {
    if (!isPhoneRef.current || !key) return;
    const replace = !!entryRef.current;
    entryRef.current = key;
    navigate(pathRef.current, { replace, state: { udmThread: key } });
  }, [navigate]);

  const openExisting = useCallback((conv, { push = true } = {}) => {
    clearTimeout(closeTimer.current);
    setClosing(false);
    setDraft(null);
    setSelectedId(conv.id);
    setConversations((prev) => prev.map((c) => (c.id === conv.id ? { ...c, unreadCount: 0 } : c)));
    pingUnread();
    if (push) pushThreadEntry(conv.id);
  }, [pushThreadEntry]);

  // Open a person's thread: their existing conversation, or a draft that the
  // first message turns into a real one.
  const openWithUser = useCallback(({ userId, username, photoUrl }, { push = true } = {}) => {
    const existing = conversationsRef.current.find((c) => c.otherUserId === userId);
    if (existing) {
      if (existing.lane && existing.lane !== 'chats') {
        setTab('requests');
        setShowFiltered(existing.lane === 'filtered');
      }
      openExisting(existing, { push });
      return;
    }
    clearTimeout(closeTimer.current);
    setClosing(false);
    setSelectedId(null);
    setTab('chats');
    setDraft({
      id: `draft-${userId}`,
      otherUserId: userId,
      otherUsername: username || null,
      otherPhotoUrl: photoUrl || null,
      _draft: true,
      lane: 'chats',
      lastMessageAt: null,
      lastMessagePreview: '',
      unreadCount: 0,
    });
    if (push) pushThreadEntry(`to:${userId}`);
  }, [openExisting, pushThreadEntry]);

  const finishClose = useCallback(() => {
    setSelectedId(null);
    setDraft(null);
    setClosing(false);
  }, []);

  const closeThread = useCallback(({ animate = true } = {}) => {
    clearTimeout(closeTimer.current);
    if (!isPhoneRef.current || !animate || reducedMotion()) { finishClose(); return; }
    setClosing(true);
    closeTimer.current = setTimeout(finishClose, CLOSE_MS);
  }, [finishClose]);

  // The thread's back button (and Delete / Block): on phones, step back
  // through history so the browser and the screen agree.
  const requestClose = useCallback(() => {
    haptic('tap');
    if (isPhoneRef.current && entryRef.current) {
      closeByButton.current = true;
      navigate(-1);
    } else {
      closeThread({ animate: true });
    }
  }, [navigate, closeThread]);

  const tryRestore = useCallback(() => {
    const wanted = restoreRef.current;
    if (!wanted || loadingRef.current) return;
    restoreRef.current = null;
    if (wanted.startsWith('to:')) {
      openWithUser({ userId: wanted.slice(3) }, { push: false });
      return;
    }
    const c = conversationsRef.current.find((x) => x.id === wanted);
    if (!c) { entryRef.current = null; return; }
    if (c.lane && c.lane !== 'chats') {
      setTab('requests');
      setShowFiltered(c.lane === 'filtered');
    }
    openExisting(c, { push: false });
  }, [openExisting, openWithUser]);

  useEffect(() => { if (!loading) tryRestore(); }, [loading, tryRestore]);

  // Back / forward through thread entries.
  useEffect(() => {
    const wanted = location.state?.udmThread || null;
    if (wanted && wanted === entryRef.current) return;
    if (!wanted) {
      if (!entryRef.current) return;
      entryRef.current = null;
      // iPhone's swipe-back already animated the page away; don't slide twice.
      const animate = closeByButton.current || !IS_IOS;
      closeByButton.current = false;
      closeThread({ animate });
      return;
    }
    // An entry for a thread that isn't open (back from a profile, forward): reopen it.
    entryRef.current = wanted;
    restoreRef.current = wanted;
    tryRestore();
    // Only history moves should run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  useEffect(() => {
    if (!compose || loading || composeHandled.current) return;
    composeHandled.current = true;
    navigate(location.pathname, { replace: true, state: {} });
    openWithUser(compose);
  }, [compose, loading, openWithUser, navigate, location.pathname]);

  // Once a draft's real conversation exists (after the first message), swap to it.
  useEffect(() => {
    if (!draft) return;
    const real = conversations.find((c) => c.otherUserId === draft.otherUserId);
    if (!real) return;
    setSelectedId(real.id);
    setDraft(null);
    if (entryRef.current === `to:${draft.otherUserId}`) {
      entryRef.current = real.id;
      navigate(pathRef.current, { replace: true, state: { udmThread: real.id } });
    }
  }, [conversations, draft, navigate]);

  // ── Socket ────────────────────────────────────────────────────────────────
  const setTyping = useCallback((conversationId, on) => {
    clearTimeout(typingTimers.current[conversationId]);
    setTypingMap((m) => {
      if (!!m[conversationId] === on) return m;
      const next = { ...m };
      if (on) next[conversationId] = true; else delete next[conversationId];
      return next;
    });
    if (on) {
      typingTimers.current[conversationId] = setTimeout(() => setTyping(conversationId, false), TYPING_TTL_MS);
    }
  }, []);

  const onSocketMessage = useCallback((message) => {
    setIncoming(message);
    const mine = message.senderId === me;
    if (!mine) setTyping(message.conversationId, false);
    patchRow(message, { mine, open: message.conversationId === selectedIdRef.current });
    scheduleRefresh();
  }, [me, setTyping, patchRow, scheduleRefresh]);

  const { sendTyping } = useMessagingSocket(onSocketMessage, {
    onTyping: (e) => setTyping(e.conversationId, !!e.typing),
    onPresence: (e) => setPresence((p) => ({ ...p, [e.userId]: !!e.online })),
    onReaction: (e) => setLiveReaction({ ...e, _at: Date.now() }),
    onRead: (e) => { setLiveRead({ ...e, _at: Date.now() }); scheduleRefresh(); },
    onConversation: () => scheduleRefresh(),
  });

  // ── Derived ───────────────────────────────────────────────────────────────
  const isOnline = useCallback(
    (c) => (c.otherUserId in presence ? presence[c.otherUserId] : !!c.otherOnline),
    [presence],
  );

  const chats = useMemo(() => conversations.filter((c) => (c.lane || 'chats') === 'chats'), [conversations]);
  const requests = useMemo(() => conversations.filter((c) => c.lane === 'requests'), [conversations]);
  const filtered = useMemo(() => conversations.filter((c) => c.lane === 'filtered'), [conversations]);
  const activeNow = useMemo(() => chats.filter(isOnline).slice(0, 12), [chats, isOnline]);
  const unreadThreads = chats.filter((c) => c.unreadCount > 0).length;

  const laneRows = tab === 'requests' ? (showFiltered ? filtered : requests) : chats;
  const CHIP_TEST = {
    all: () => true,
    unread: (c) => c.unreadCount > 0,
    artists: (c) => c.otherRole === 'artist',
    supporters: (c) => !!c.otherSupportsMe,
  };
  const visible = useMemo(() => {
    // The search box is only on the inbox, so it never narrows Requests.
    const q = tab === 'chats' ? filter.trim().toLowerCase() : '';
    const test = tab === 'chats' ? (CHIP_TEST[chip] || CHIP_TEST.all) : CHIP_TEST.all;
    // Searching looks through every chat, whatever filter is on.
    const rows = laneRows.filter((c) => (q || test(c)) && (!q
      || (c.otherUsername || '').toLowerCase().includes(q)
      || (c.lastMessagePreview || '').toLowerCase().includes(q)
      || (c.otherJurisdictionName || '').toLowerCase().includes(q)));
    if (tab !== 'chats') return rows;
    // Pinned chats stay on top, in the order they were pinned.
    const pinned = rows.filter((c) => c.pinnedAt).sort((a, b) => pinTime(a) - pinTime(b));
    return pinned.length ? [...pinned, ...rows.filter((c) => !c.pinnedAt)] : rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laneRows, filter, chip, tab]);

  const realSelected = useMemo(
    () => conversations.find((c) => c.id === selectedId) || null,
    [conversations, selectedId],
  );
  const selected = realSelected || draft;
  const stageOpen = !!selected && !closing;

  // ★ Artists around you — loaded only when it will be seen: a first visit
  // (no chats yet) or the empty right-hand pane on desktop.
  const homeJurisdictionId = user?.jurisdiction?.jurisdictionId || null;
  const homeName = user?.jurisdiction?.name || 'your area';
  const wantSuggestions = !loading && (chats.length === 0 || !isPhone);
  // The area whose artists were asked for. A ref, not `status`: depending on
  // status made this effect cancel its own request, and the list stayed on
  // "loading" whenever the answer took longer than one redraw.
  const suggestedFor = useRef(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!wantSuggestions) return;
    const key = homeJurisdictionId || 'none';
    if (suggestedFor.current === key) return;
    suggestedFor.current = key;
    if (!homeJurisdictionId || !INTERVAL_IDS.weekly) {
      setSuggestions({ status: 'none', items: [], live: true });
      return;
    }
    setSuggestions({ status: 'loading', items: [], live: true });
    const current = () => mounted.current && suggestedFor.current === key;
    apiCall({
      method: 'get',
      url: `/v1/awards/standings?type=artist&jurisdictionId=${homeJurisdictionId}&intervalId=${INTERVAL_IDS.weekly}&limit=8`,
    })
      .then((res) => {
        if (!current()) return;
        const items = (res.data?.entries || [])
          .filter((e) => e.targetId && String(e.targetId) !== String(me))
          .slice(0, 5)
          .map((e) => ({
            id: e.targetId,
            name: e.name || e.artistName || 'Artist',
            photoUrl: e.artworkUrl || null,
            rank: e.rank,
          }));
        setSuggestions({ status: items.length ? 'ready' : 'none', items, live: res.data?.state === 'LIVE' });
      })
      .catch((err) => {
        if (!current()) return;
        console.error('[Messages] artist suggestions failed:', err?.response?.status, err?.message);
        setSuggestions({ status: 'none', items: [], live: true });
      });
  }, [wantSuggestions, homeJurisdictionId, me]);

  // ★ People from your area for the circles — a new pick each visit.
  useEffect(() => {
    if (!homeJurisdictionId) { setNearby([]); return undefined; }
    let alive = true;
    apiCall({ method: 'get', url: '/v1/messages/nearby?limit=12', useCache: false })
      .then((res) => { if (alive) setNearby(Array.isArray(res.data) ? res.data : []); })
      .catch((err) => {
        console.error('[Messages] people in your area failed (circles hidden):', err?.response?.status, err?.message);
        if (alive) setNearby([]);
      });
    return () => { alive = false; };
  }, [homeJurisdictionId]);

  // Nobody twice: people you already chat with, or who are on a poster on the
  // same screen, stay out of the circles.
  const strangers = useMemo(() => {
    if (!nearby) return nearby;
    const known = new Set(conversations.map((c) => String(c.otherUserId)));
    if (chats.length === 0 || !isPhone) suggestions.items.forEach((a) => known.add(String(a.id)));
    return nearby.filter((p) => !known.has(String(p.userId)));
  }, [nearby, conversations, chats.length, isPhone, suggestions.items]);

  // ★ Search: people beyond your chats.
  const query = filter.trim();
  useEffect(() => {
    if (query.length < 2) { setPeople({ q: '', status: 'idle', items: [] }); return undefined; }
    let alive = true;
    setPeople((p) => ({ ...p, status: 'loading' }));
    const timer = setTimeout(() => {
      apiCall({ method: 'get', url: `/v1/search?q=${encodeURIComponent(query)}&type=user&limit=12`, useCache: false })
        .then((res) => { if (alive) setPeople({ q: query, status: 'done', items: res.data?.results || [] }); })
        .catch((err) => {
          console.error('[Messages] people search failed:', err?.message || err);
          if (alive) setPeople({ q: query, status: 'error', items: [] });
        });
    }, SEARCH_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [query]);
  const newPeople = people.items.filter((p) => String(p.id) !== String(me)
    && !conversations.some((c) => String(c.otherUserId) === String(p.id)));

  useLayoutEffect(() => {
    const el = udmRef.current;
    setStageHost(el?.closest('.app-wrapper') || document.getElementById('root') || document.body);
  }, []);

  // PHONE: the open thread owns the screen — tuck the player bar away and
  // stop the page behind it from scrolling.
  useEffect(() => {
    if (!isPhone) return undefined;
    document.body.classList.toggle('udm-immersive', stageOpen);
    return () => document.body.classList.remove('udm-immersive');
  }, [isPhone, stageOpen]);

  // PHONE: size the stage to the part of the screen the keyboard leaves, so
  // the composer sits right on top of it (iPhone doesn't resize the page).
  useEffect(() => {
    const el = stageRef.current;
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!isPhone || !el || !vv) return undefined;
    const apply = () => {
      el.style.setProperty('--udm-vvh', `${vv.height}px`);
      el.style.setProperty('--udm-vvt', `${vv.offsetTop}px`);
    };
    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    return () => {
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
    };
  }, [isPhone, stageHost]);


  const openPicker = () => { haptic('tap'); setPickerOpen(true); };

  const pickPerson = (person) => {
    setPickerOpen(false);
    setFilter('');
    openWithUser({ userId: person.id, username: person.name, photoUrl: person.artworkUrl });
  };

  const openRequests = () => {
    haptic('tap');
    setTab('requests');
    setShowFiltered(false);
  };

  // Back: Filtered → Requests → inbox.
  const closeRequests = () => {
    haptic('tap');
    if (showFiltered) { setShowFiltered(false); return; }
    setTab('chats');
  };

  const pickChip = (next) => {
    if (next !== chip) haptic('tap');
    setChip(next);
  };

  // ★ Accept / Decline right on the request row (same endpoints the thread uses).
  const answerRequest = async (c, action) => {
    if (requestBusy[c.id]) return;
    const name = c.otherUsername || 'them';
    setRequestBusy((b) => ({ ...b, [c.id]: action }));
    try {
      await apiCall({ method: 'post', url: `/v1/conversations/${c.id}/${action}` });
      haptic(action === 'accept' ? 'success' : 'tap');
      feedback.success(action === 'accept' ? `You can now message ${name}` : `Request from ${name} declined`);
      await loadConversations();
    } catch (err) {
      console.error(`[Messages] ${action} request failed:`, err?.message || err);
      feedback.error(action === 'accept'
        ? 'Couldn’t accept this request. Try again.'
        : 'Couldn’t decline this request. Try again.');
    } finally {
      setRequestBusy((b) => {
        const next = { ...b };
        delete next[c.id];
        return next;
      });
    }
  };

  // ★ Pin / unpin a chat. Optimistic, rolled back if the server says no.
  const [pinMenu, setPinMenu] = useState(null); // { conv, x, y }
  const pinBusy = useRef(new Set());

  const togglePin = useCallback(async (c) => {
    if (!c || c._draft || c.lane !== 'chats' || pinBusy.current.has(c.id)) return;
    const pinning = !c.pinnedAt;
    const name = c.otherUsername || 'this chat';
    if (pinning && conversations.filter((x) => x.lane === 'chats' && x.pinnedAt).length >= PIN_LIMIT) {
      haptic('error');
      feedback.info(`You can pin up to ${PIN_LIMIT} chats. Unpin one first.`, { id: 'dm-pin' });
      return;
    }
    const before = c.pinnedAt || null;
    const setPinnedAt = (value) => setConversations((prev) => prev.map((x) => (x.id === c.id ? { ...x, pinnedAt: value } : x)));
    pinBusy.current.add(c.id);
    setPinnedAt(pinning ? new Date().toISOString() : null);
    try {
      const res = await apiCall({ method: 'put', url: `/v1/conversations/${c.id}/pin`, data: { pinned: pinning } });
      if (pinning && res.data?.pinnedAt) setPinnedAt(res.data.pinnedAt);
      haptic('success');
      feedback.success(pinning ? `Pinned ${name}` : `Unpinned ${name}`, { id: 'dm-pin' });
      console.info(`[Messages] ${pinning ? 'pinned' : 'unpinned'} conversation ${c.id}`);
    } catch (err) {
      setPinnedAt(before);
      console.error(`[Messages] ${pinning ? 'pin' : 'unpin'} failed:`, err?.response?.status, err?.message);
      feedback.error(err?.response?.data?.error
        || (pinning ? 'Couldn’t pin this chat. Try again.' : 'Couldn’t unpin this chat. Try again.'), { id: 'dm-pin' });
    } finally {
      pinBusy.current.delete(c.id);
    }
  }, [conversations, feedback]);

  const openPinMenu = (c, x, y) => {
    haptic('press');
    setPinMenu({ conv: c, x, y });
  };
  const closePinMenu = useCallback(() => setPinMenu(null), []);

  useEffect(() => {
    if (!pinMenu) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') closePinMenu(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', closePinMenu);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', closePinMenu);
    };
  }, [pinMenu, closePinMenu]);

  // Long-press (touch) or right-click (mouse) on a chat row opens Pin / Unpin.
  const press = useRef({ timer: null, x: 0, y: 0, fired: false });
  const clearPress = () => {
    if (press.current.timer) clearTimeout(press.current.timer);
    press.current.timer = null;
  };
  useEffect(() => () => clearPress(), []);

  const rowGestures = (c) => {
    if (c.lane !== 'chats') return {};
    return {
      onContextMenu: (e) => {
        e.preventDefault();
        clearPress();
        openPinMenu(c, e.clientX, e.clientY);
      },
      onPointerDown: (e) => {
        press.current.fired = false;
        if (e.pointerType !== 'touch') return;
        clearPress();
        press.current.x = e.clientX;
        press.current.y = e.clientY;
        press.current.timer = setTimeout(() => {
          press.current.timer = null;
          press.current.fired = true;
          openPinMenu(c, press.current.x, press.current.y);
        }, LONG_PRESS_MS);
      },
      onPointerMove: (e) => {
        if (!press.current.timer) return;
        if (Math.abs(e.clientX - press.current.x) > MOVE_TOLERANCE
          || Math.abs(e.clientY - press.current.y) > MOVE_TOLERANCE) clearPress();
      },
      onPointerUp: clearPress,
      onPointerCancel: clearPress,
      onPointerLeave: clearPress,
      onClickCapture: (e) => {
        // The long-press opened the menu — don't also open the chat.
        if (press.current.fired) {
          press.current.fired = false;
          e.preventDefault();
          e.stopPropagation();
        }
      },
    };
  };

  const messageArtist = (a) => {
    haptic('tap');
    openWithUser({ userId: a.id, username: a.name, photoUrl: a.photoUrl });
  };

  const onThreadActivity = useCallback((saved) => {
    const known = saved && conversationsRef.current.some((c) => c.id === saved.conversationId);
    if (!known) { loadConversations(); return; }   // a draft just became a real conversation
    patchRow(saved, { mine: true, open: true });
    scheduleRefresh();
  }, [loadConversations, patchRow, scheduleRefresh]);

  const searching = tab === 'chats' && query.length > 0;
  // Searching also finds people waiting in Requests (or Filtered), by name.
  const waiting = searching
    ? [...requests, ...filtered].filter((c) => (c.otherUsername || '').toLowerCase().includes(query.toLowerCase()))
    : [];
  const firstVisit = !loading && chats.length === 0;
  const hasChatWith = (id) => chats.some((c) => String(c.otherUserId) === String(id));

  // Shown where the artist posters would be when the area has no ranking yet.
  const noArtists = (
    <>
      <p className="udm-artists__sub">Start a chat, or find artists near you.</p>
      <div className="udm-artists__actions">
        <button type="button" className="udm-new" onClick={openPicker}>
          <NewChatIcon size={20} tone="on" />
          New message
        </button>
        <button type="button" className="udm-ghost" onClick={() => navigate('/findpage')}>
          <FindIcon size={18} />
          Find artists near you
        </button>
      </div>
    </>
  );

  const artists = (
    <ArtistPosters
      suggestions={suggestions}
      areaName={homeName}
      hasChatWith={hasChatWith}
      onMessage={messageArtist}
      fallback={noArtists}
    />
  );

  const thread = selected ? (
    <MessageThread
      key={selected.otherUserId}
      conversation={selected}
      currentUserId={me}
      incomingMessage={incoming}
      incomingReaction={liveReaction}
      incomingRead={liveRead}
      otherTyping={!!typingMap[selected.id]}
      otherOnline={selected._draft ? false : isOnline(selected)}
      isPhone={isPhone}
      sendTyping={sendTyping}
      onBack={requestClose}
      onActivity={onThreadActivity}
      onAccepted={() => { setTab('chats'); setShowFiltered(false); loadConversations(); }}
      onRequestGone={() => { requestClose(); loadConversations(); }}
      pinned={!!realSelected?.pinnedAt}
      onTogglePin={realSelected && realSelected.lane === 'chats' ? () => togglePin(realSelected) : undefined}
    />
  ) : null;

  return (
    <Layout hideFooter>
      <div ref={udmRef} className={`udm${isPhone && stageOpen ? ' udm--stage-open' : ''}`}>
        <aside className="udm-list" aria-label="Conversations">
          <div className="udm-glow" aria-hidden="true" />

          {releasesOpen ? (
            <NewReleasesView
              mode={releasesOpen}
              area={homeJurisdictionId ? { id: homeJurisdictionId, name: homeName } : null}
              onBack={() => { haptic('tap'); setReleasesOpen(false); }}
            />
          ) : (<>
          {tab === 'requests' ? (
            <header className="udm-list__head udm-list__head--sub">
              <button type="button" className="udm-round" onClick={closeRequests} aria-label={showFiltered ? 'Back to requests' : 'Back to messages'}>
                <ArrowBackIcon size={22} />
              </button>
              <h1 className="udm-list__title udm-list__title--sub">
                {showFiltered ? 'Filtered requests' : 'Requests'}
              </h1>
            </header>
          ) : (
            <header className="udm-list__head">
              <div className="udm-list__titlerow">
                <h1 className="udm-list__title">Messages</h1>
                <div className="udm-list__actions">
                  <button type="button" className="udm-round" onClick={() => { haptic('tap'); setSettingsOpen(true); }} aria-label="Message settings">
                    <FadersIcon size={25} />
                  </button>
                  <button type="button" className="udm-round udm-round--solid" onClick={openPicker} aria-label="New message">
                    <NewChatIcon size={25} tone="on" />
                  </button>
                </div>
              </div>

              <label className="udm-search" htmlFor="udm-filter">
                <SearchIcon size={19} tone="on" />
                <span className="udm-sr">Search people and messages</span>
                <input
                  id="udm-filter"
                  type="search"
                  value={filter}
                  placeholder={firstVisit ? 'Search anyone on Unis' : 'Search people and messages'}
                  onChange={(e) => setFilter(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') setFilter(''); }}
                  autoComplete="off"
                  enterKeyHint="search"
                />
                {filter && (
                  <button type="button" className="udm-search__clear" onClick={() => setFilter('')} aria-label="Clear search">
                    <CloseIcon size={15} tone="on" />
                  </button>
                )}
              </label>
            </header>
          )}

          <div className="udm-list__scroll">
            {tab === 'chats' && !searching && (
              <>
                {/* Artist team invites, pinned on top (Accept / Decline) */}
                <TeamInviteCards />

                <PeopleStrip
                  active={activeNow}
                  nearby={strangers}
                  areaId={homeJurisdictionId}
                  areaName={homeName}
                  onOpenMusic={(mode) => { haptic('tap'); setReleasesOpen(mode); }}
                  onOpenChat={openExisting}
                  onPressChat={(c) => prefetchThread(me, c.id)}
                />

                {!loading && chats.length > 0 && (
                  <div className="udm-filters" role="tablist" aria-label="Filter conversations">
                    {[
                      ['all', 'All'],
                      ['unread', 'Unread'],
                      ['artists', 'Artists'],
                      ['supporters', 'Supporters'],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={chip === id}
                        className={`udm-filter${chip === id ? ' is-on' : ''}`}
                        onClick={() => pickChip(id)}
                      >
                        {label}
                        {id === 'unread' && unreadThreads > 0 && <span className="udm-filter__count">{unreadThreads}</span>}
                      </button>
                    ))}
                  </div>
                )}

                {/* Requests: the first row, showing who's waiting */}
                {!loading && requests.length > 0 && chip === 'all' && (
                  <button type="button" className="udm-linkrow" onClick={openRequests}>
                    <span className={`udm-duo${requests.length > 1 ? ' udm-duo--two' : ''}`}>
                      {requests.slice(0, 2).map((c) => (
                        <Avatar key={c.id} name={c.otherUsername} photoUrl={c.otherPhotoUrl} size={requests.length > 1 ? 38 : 56} />
                      ))}
                    </span>
                    <span className="udm-linkrow__text">
                      <span className="udm-linkrow__title">Message requests</span>
                      <span className="udm-linkrow__sub">{namesLine(requests)}</span>
                    </span>
                    <span className="udm-linkrow__count">
                      {requests.length}
                      <span className="udm-sr"> waiting</span>
                    </span>
                    <ChevronDownIcon size={18} tone="on" className="udm-linkrow__chev" />
                  </button>
                )}

                {/* First visit: the artists around you (computers show them on the right) */}
                {firstVisit && (isPhone ? artists : (
                  <p className="udm-list__hint">Your chats will show up here.</p>
                ))}
              </>
            )}

            {tab === 'requests' && !showFiltered && !loading && requests.length > 0 && (
              <p className="udm-list__note">
                People you don&rsquo;t follow yet. They won&rsquo;t know you&rsquo;ve seen this until you accept.
              </p>
            )}

            {loading && <RowSkeleton />}

            {!loading && tab === 'requests' && laneRows.length === 0 && (
              <div className="udm-empty udm-empty--quiet">
                <span className="udm-empty__icon">
                  {showFiltered ? <FilterIcon size={30} /> : <MessagesIcon size={30} />}
                </span>
                <h2 className="udm-empty__title">
                  {showFiltered ? <>Nothing <em>filtered</em></> : <>No <em>requests</em></>}
                </h2>
                <p className="udm-empty__sub">
                  {showFiltered
                    ? 'Bulk and low-quality requests would show up here.'
                    : 'Messages from people you don’t know yet wait here. They never notify you.'}
                </p>
              </div>
            )}

            {!loading && !searching && laneRows.length > 0 && visible.length === 0 && (
              <p className="udm-list__hint">Nothing here right now.</p>
            )}

            {searching && visible.length > 0 && <h2 className="udm-list__group">Your chats</h2>}

            {!loading && [...visible, ...waiting].map((c, i) => {
              const unread = c.unreadCount > 0;
              const typing = !!typingMap[c.id];
              const online = isOnline(c);
              const isRequest = c.lane === 'requests';
              const busy = requestBusy[c.id];
              const pinned = !isRequest && !!c.pinnedAt;
              const place = c.otherJurisdictionName && c.otherJurisdictionName !== user?.jurisdiction?.name
                ? c.otherJurisdictionName : null;
              const name = c.otherUsername || 'Unknown';
              return (
                // The open button covers the row; the song tag's play button
                // and Accept / Decline sit above it.
                <React.Fragment key={c.id}>
                {i === visible.length && <h2 className="udm-list__group">Requests</h2>}
                <div
                  className={`udm-conv${c.id === selectedId ? ' active' : ''}${unread ? ' unread' : ''}${pinned ? ' pinned' : ''}${isRequest ? ' udm-conv--request' : ''}`}
                  {...rowGestures(c)}
                >
                  <button
                    type="button"
                    className="udm-conv__open"
                    onPointerDown={() => prefetchThread(me, c.id)}
                    onClick={() => openExisting(c)}
                    aria-label={`${name}${pinned ? ', pinned' : ''}${place ? `, ${place}` : ''}${online ? ', active now' : ''}${unread ? `, ${c.unreadCount} unread` : ''}`}
                  />
                  <Avatar name={c.otherUsername} photoUrl={c.otherPhotoUrl} size={56} ring={c.otherSupportsMe} online={online} />
                  <span className="udm-conv__body">
                    <span className="udm-conv__top">
                      <span className="udm-conv__name">{name}</span>
                      {c.otherRole === 'artist' && <VerifiedCheck />}
                      {place && <span className="udm-conv__place">{place}</span>}
                      <span className="udm-conv__time">
                        {pinned && <PinGlyph />}
                        {relativeTime(c.lastMessageAt, now)}
                      </span>
                    </span>
                    <span className="udm-conv__bottom">
                      <Preview conv={c} typing={typing} />
                      {!isRequest && (unread ? (
                        <span className="udm-count" key={c.unreadCount}>{c.unreadCount > 99 ? '99+' : c.unreadCount}</span>
                      ) : c.lastMessageSeen ? (
                        <span className="udm-conv__seen" title="Seen">
                          <Avatar name={c.otherUsername} photoUrl={c.otherPhotoUrl} size={16} />
                          <span className="udm-sr">Seen</span>
                        </span>
                      ) : null)}
                    </span>
                    {isRequest && (
                      <span className="udm-conv__answers">
                        <button
                          type="button"
                          className="udm-pill-btn udm-pill-btn--solid"
                          onClick={() => answerRequest(c, 'accept')}
                          disabled={!!busy}
                          aria-label={`Accept ${name}`}
                        >
                          {busy === 'accept' ? 'Accepting…' : 'Accept'}
                        </button>
                        <button
                          type="button"
                          className="udm-pill-btn"
                          onClick={() => answerRequest(c, 'decline')}
                          disabled={!!busy}
                          aria-label={`Decline ${name}`}
                        >
                          {busy === 'decline' ? 'Declining…' : 'Decline'}
                        </button>
                      </span>
                    )}
                  </span>
                </div>
                </React.Fragment>
              );
            })}

            {searching && (
              <>
                {newPeople.length > 0 && (
                  <>
                    <h2 className="udm-list__group">People on Unis</h2>
                    {newPeople.map((p) => (
                      <button key={p.id} type="button" className="udm-linkrow" onClick={() => pickPerson(p)} aria-label={`Message ${p.name}`}>
                        <Avatar name={p.name} photoUrl={p.artworkUrl} size={56} />
                        <span className="udm-linkrow__text">
                          <span className="udm-linkrow__title">{p.name}</span>
                          {p.subtitle && <span className="udm-linkrow__sub">{p.subtitle}</span>}
                        </span>
                      </button>
                    ))}
                  </>
                )}
                {people.status === 'loading' && newPeople.length === 0 && visible.length === 0 && waiting.length === 0 && <RowSkeleton />}
                {people.status === 'error' && <p className="udm-list__hint">Searching for people isn&rsquo;t working right now.</p>}
                {(people.status === 'done' || query.length < 2) && newPeople.length === 0 && visible.length === 0 && waiting.length === 0 && (
                  <p className="udm-list__hint">No matches for &ldquo;{query}&rdquo;.</p>
                )}
              </>
            )}

            {tab === 'requests' && !showFiltered && !loading && (
              <button type="button" className="udm-linkrow udm-linkrow--quiet" onClick={() => { haptic('tap'); setShowFiltered(true); }}>
                <span className="udm-linkrow__text">Filtered requests</span>
                <span className="udm-linkrow__count">{filtered.length}</span>
                <ChevronDownIcon size={18} tone="on" className="udm-linkrow__chev" />
              </button>
            )}
          </div>
          </>)}

          <div className="udm-list__fade" aria-hidden="true" />
        </aside>

        {!isPhone && (
          <section className="udm-main">
            {thread || <div className="udm-main__landing">{artists}</div>}
          </section>
        )}
      </div>

      {/* PHONE thread screen. Attached to .app-wrapper (the app shell), not
          inside the page and not straight into #root:
            • inside the page it would sit under the header — the page's
              .layout-container is its own z-index:1 layer
            • straight into #root it would also cover the "Play now / Add to
              queue" prompt and the expanded player, which live in the shell
          In the shell it sits above the header, sidebar and song pop-ups, and
          below the player and that prompt (z-index in messages.scss). */}
      {isPhone && stageHost && createPortal(
        <div
          className={`udm-stage${stageOpen ? ' is-open' : ''}`}
          ref={stageRef}
          aria-hidden={!stageOpen}
        >
          {thread}
        </div>,
        stageHost,
      )}

      {/* Pin / Unpin — from a long-press or right-click on a chat row */}
      {pinMenu && stageHost && createPortal(
        <div
          className="udm-pinlayer"
          onPointerDown={closePinMenu}
          onContextMenu={(e) => { e.preventDefault(); closePinMenu(); }}
        >
          <div
            className="udm-pinmenu"
            role="menu"
            aria-label={`Options for ${pinMenu.conv.otherUsername || 'this chat'}`}
            style={{
              left: Math.max(8, Math.min(pinMenu.x, window.innerWidth - 228)),
              top: Math.max(8, Math.min(pinMenu.y, window.innerHeight - 120)),
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <span className="udm-pinmenu__name">{pinMenu.conv.otherUsername || 'Unknown'}</span>
            <button
              type="button"
              role="menuitem"
              className="udm-pinmenu__item"
              autoFocus
              onClick={() => { const c = pinMenu.conv; closePinMenu(); togglePin(c); }}
            >
              <PinGlyph size={18} />
              {pinMenu.conv.pinnedAt ? 'Unpin chat' : 'Pin chat'}
            </button>
          </div>
        </div>,
        stageHost,
      )}

      <MessagePickerSheet
        open={pickerOpen}
        mode="people"
        excludeUserId={me}
        onClose={() => setPickerOpen(false)}
        onPick={pickPerson}
      />

      <MessageSettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onChanged={scheduleRefresh}
      />
    </Layout>
  );
}

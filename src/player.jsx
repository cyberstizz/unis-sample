import React, { useCallback, useContext, useEffect, useState, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { PlayerContext } from './context/playercontext';
import { useAuth } from './context/AuthContext';
import AuthGateSheet, { useAuthGate, incrementGateSongCount } from './AuthGateSheet';
import {
  Heart, Vote, ChevronDown, ListMusic, Lock, MessageCircle, X, Mic2,
  MoreHorizontal, Maximize2, Disc3, UserRound, Moon, Gauge,
  Shuffle, Repeat, Repeat1, Share,
} from 'lucide-react';
import PlaylistWizard from './playlistWizard';
import PlaylistManager from './playlistManager';
import VotingWizard from './votingWizard';
import CommentSection from './commentSection'; // ★ comments: reuse the songPage comment section
import { apiCall } from './components/axiosInstance';
import { getVisitorId } from './utils/visitorId';
import { useReward } from './context/RewardContext';
import { useFeedback, errorMessage } from './context/FeedbackContext';
import QueuePanel from './QueuePanel';
import DownloadModal from './DownloadModal';
import PocketLockOverlay from './PocketLockOverlay';
import LyricsView from './components/LyricsView'; // timed lyrics view (mic button)
import NowPlayingLyricLine from './components/NowPlayingLyricLine'; // ★ line under the cover
import { lyricLineOn, setLyricLineOn } from './utils/lyricLinePref';
import useArtworkPalette from './hooks/useArtworkPalette';
import useScrollMotion from './hooks/useScrollMotion';
import useCompactOnScroll from './hooks/useCompactOnScroll';
import UnisWordmark from './components/UnisWordmark';
import playbackEngine from './utils/playbackEngine';
import NowPlayingMix, { MixFromLine, MixArtFade, MixLine } from './NowPlayingMix';
import NowPlayingWave, { ProgressLine, MomentSlot } from './components/NowPlayingWave'; // ★ Dec 2026 Now Playing
import useSongComments from './hooks/useSongComments';
import useMixShowing from './hooks/useMixShowing';
import { momentsOn, setMomentsOn } from './utils/momentsPref';
import { fetchLyrics } from './utils/lyricsCache';
import { openShareSheet } from './utils/shareCode';
import SleepTimerSheet, { SleepChip } from './SleepTimerSheet';
import { bindSleepMedia, cancelSleepFade, useSleepTimer } from './utils/sleepTimer';
import MotionCover from './components/MotionCover';
import { useMotionCover } from './utils/motionCover';
import { createPlayerClock } from './utils/playerClock';                 // ★ live time, out of React state
import { ClockText, SeekRange, MiniScrub, WithClock } from './components/PlayerClock';
import { setPlaybackSettings } from './utils/playbackSettings';
import './player.scss';

// ─────────────────────────────────────────────────────────────
// Player
//
// Three surfaces share one set of handlers:
//
//   • Phones and tablets (≤1024px): a floating mini player. At rest it is a
//     card tinted with the artwork's colours, with a thin progress strip in
//     the listener's theme colour on its bottom edge. While the page scrolls
//     it turns slightly see-through — same size, same place — and settles
//     back 0.7s after scrolling stops. On pages with a big artwork hero
//     (song, artist, jurisdiction, playlist) it stays see-through.
//     The arrow opens the song actions tray (Vote, Like, Add, Download,
//     Lyrics, Comments, Pocket Lock), dressed in the same artwork blend.
//   • Computers (≥1025px): the same card as a floating dock beside the
//     sidebar. Its strip thickens into a scrubber on hover.
//   • Now Playing: the full-screen player, opened by tapping the mini player,
//     the dock's artwork or expand button, or anything that calls the
//     context's toggleExpand (Messages does).
//     ★ Dec 2026 redesign (canvas "Unis Now Playing redesign"): on phones the
//     cover or a room (Lyrics, Up next, Comments) sits above a deck that never
//     moves (waveform seek, shuffle · prev · play · next · repeat, Vote and
//     Share, the room tabs). Swipe the cover to skip, pull down to close.
//     Lyrics tuck the deck away after 5 s untouched (lean back). Moments
//     (off until switched on in ⋯) pin comments to seconds of the song.
//     Computers: the cover on the left, the rooms as a panel on the right,
//     the deck across the bottom, plus keys (Space, ← →, L, Q, Esc).
//
// Colour rule: the artwork paints the surfaces, white runs the transport,
// the listener's theme colour marks Unis actions (Vote, active tray items),
// every progress bar, and the themed logo at the top of Now Playing.
//
// Play counting, likes, votes, downloads, Pocket Lock, comments and the
// queue behave exactly as before — only how you reach them changed.
// ─────────────────────────────────────────────────────────────

// ─── Inline SVG icons ───
// Transport glyphs (previous / play-pause / next). Drawn on one 24 grid with
// rounded corners to match the Unis icon set and the wordmark. The play
// triangle sits a hair right of centre, because a triangle's visual weight
// is on its flat side and a mathematically centred one looks off.
// Colours come from player.scss, not from here.

// Play and pause are stacked, and the button crossfades between them
// (player.scss → .pp-glyph), so the change feels like one morph.
// A play counts after this much listening (Spotify and Apple Music both use
// 30 seconds). Songs shorter than a minute need this share of their length.
const PLAY_COUNT_SECONDS = 30;
const SHORT_SONG_SHARE = 0.5;

const PlayPauseGlyph = ({ playing, dark = false }) => (
  <span className={`pp-glyph ${dark ? 'pp-glyph--dark' : ''}`} data-playing={playing ? 'true' : 'false'} aria-hidden="true">
    <svg className="pp-glyph__play" viewBox="0 0 24 24" focusable="false">
      <path d="M8.6 6.32v11.36a1.3 1.3 0 0 0 1.97 1.11l9.27-5.68a1.3 1.3 0 0 0 0-2.22L10.57 5.21A1.3 1.3 0 0 0 8.6 6.32z" />
    </svg>
    <svg className="pp-glyph__pause" viewBox="0 0 24 24" focusable="false">
      <rect x="6.6" y="5.2" width="3.9" height="13.6" rx="1.3" />
      <rect x="13.5" y="5.2" width="3.9" height="13.6" rx="1.3" />
    </svg>
  </span>
);

// Skip back: bar + triangle. The bar means "to the start of the track /
// the track before"; two triangles would mean rewind (scrubbing), which
// these buttons don't do.
const PrevIcon = () => (
  <svg className="skip-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <rect x="5.2" y="5.8" width="2.3" height="12.4" rx="1.15" />
    <path d="M18.8 7.24v9.52a1.2 1.2 0 0 1-1.84 1.01l-7.06-4.76a1.2 1.2 0 0 1 0-2.02l7.06-4.76a1.2 1.2 0 0 1 1.84 1.01z" />
  </svg>
);

// Skip forward: the same glyph, mirrored, so the two are exact twins.
const NextIcon = () => (
  <svg className="skip-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <g transform="matrix(-1 0 0 1 24 0)">
      <rect x="5.2" y="5.8" width="2.3" height="12.4" rx="1.15" />
      <path d="M18.8 7.24v9.52a1.2 1.2 0 0 1-1.84 1.01l-7.06-4.76a1.2 1.2 0 0 1 0-2.02l7.06-4.76a1.2 1.2 0 0 1 1.84 1.01z" />
    </g>
  </svg>
);

const PlusIcon = ({ size = 18 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size, display: 'block' }} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <line x1="12" y1="5" x2="12" y2="19"/>
    <line x1="5" y1="12" x2="19" y2="12"/>
  </svg>
);

const DownloadIcon = ({ size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size, display: 'block' }} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="7 10 12 15 17 10"/>
    <line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
);

const VolumeIcon = ({ level }) => {
  if (level === 0) {
    return (
      <svg viewBox="0 0 24 24" width="17" height="17" style={{ width: 17, height: 17, display: 'block' }} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <line x1="23" y1="9" x2="17" y2="15" />
        <line x1="17" y1="9" x2="23" y2="15" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" style={{ width: 17, height: 17, display: 'block' }} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      {level > 0.3 && <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />}
    </svg>
  );
};

const VideoMark = () => (
  <span className="unp-video-mark" aria-hidden="true">
    <svg viewBox="0 0 24 24" width="14" height="14"><path d="M8 5v14l11-7z" fill="#fff" /></svg>
  </span>
);

const Spinner = () => <span className="unp-spinner" aria-hidden="true" />;

// ★ Motion cover button: a frame with a loop arrow; slashed when off.
const MotionIcon = ({ off = false }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="3" width="16" height="18" rx="3" />
    <path d="M9.5 9.2a3.2 3.2 0 1 1-.6 4.4" />
    <path d="M8 8.6v2.4h2.4" />
    {off && <path d="M3 3l18 18" />}
  </svg>
);

// Pages with a big artwork hero: the mini player stays glass on these so
// the art shows through.
const ART_HERO_ROUTE = /^\/(song|artist|jurisdiction|playlist)\//;

// ★ Now Playing (Dec 2026)
const LEAN_AFTER_MS = 5000;                    // Lyrics: tuck the deck away after this long untouched
const SWIPE_HINT_KEY = 'unis-np-swipe-hint-seen';
const COVER_GAP = 40;                          // px between covers while swiping
const compactCount = (n) => {
  const v = Number(n) || 0;
  if (v < 1000) return String(v);
  if (v < 10000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  if (v < 1000000) return `${Math.round(v / 1000)}K`;
  return `${(v / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
};

// ─── Compact mini player: its five spots ───
// Must match the .at-* rules in player.scss: 180×56, 10px from the sides,
// bottom spots where the full player sits, middle spots 46% up the screen.
const MINI_SPOTS = ['br', 'bc', 'bl', 'mr', 'ml'];
const MINI_W = 180;
const MINI_H = 56;
const MINI_EDGE = 10;
const MINI_SPOT_KEY = 'unis-mini-spot';

const readMiniSpot = () => {
  try {
    const v = window.localStorage.getItem(MINI_SPOT_KEY);
    return MINI_SPOTS.includes(v) ? v : 'br';
  } catch { return 'br'; }
};
const saveMiniSpot = (v) => {
  try { window.localStorage.setItem(MINI_SPOT_KEY, v); } catch { /* private mode */ }
};
const barLift = () => {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--unis-bar-lift'));
  return Number.isFinite(v) ? v : 0;
};
// Top-left corner of each spot, in viewport px.
const miniSpotXY = (k) => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const bottomY = vh - (14 + barLift()) - MINI_H;
  const midY = vh - vh * 0.46 - MINI_H;
  const x = { br: vw - MINI_EDGE - MINI_W, mr: vw - MINI_EDGE - MINI_W, bc: (vw - MINI_W) / 2, bl: MINI_EDGE, ml: MINI_EDGE }[k];
  return { x, y: k === 'mr' || k === 'ml' ? midY : bottomY };
};
const nearestMiniSpot = (x, y) => MINI_SPOTS.reduce((best, k) => {
  const a = miniSpotXY(k);
  const b = miniSpotXY(best);
  return Math.hypot(a.x - x, a.y - y) < Math.hypot(b.x - x, b.y - y) ? k : best;
}, 'br');
// Never off screen, under the header or under the bottom bar.
const miniBounds = () => ({
  minX: 4,
  maxX: window.innerWidth - MINI_W - 4,
  minY: 72,
  maxY: window.innerHeight - (14 + barLift()) - MINI_H,
});
// While dragging, the same three properties the spots use, so letting go
// glides from here to the spot.
const miniDragStyle = ({ x, y }) => ({
  left: `${x}px`,
  right: `${window.innerWidth - x - MINI_W}px`,
  bottom: `${window.innerHeight - y - MINI_H}px`,
});

const DESKTOP_QUERY = '(min-width: 1025px)';
const useIsDesktop = () => {
  const [desktop, setDesktop] = useState(
    () => (typeof window !== 'undefined' && !!window.matchMedia?.(DESKTOP_QUERY)?.matches),
  );
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia?.(DESKTOP_QUERY);
    if (!mq) return undefined;
    const update = () => setDesktop(!!mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  return desktop;
};

const jurisdictionNameOf = (m) => {
  if (!m?.jurisdiction) return '';
  return typeof m.jurisdiction === 'string' ? m.jurisdiction : (m.jurisdiction.name || '');
};


const Player = () => {
  const {
    isExpanded,
    toggleExpand,
    currentMedia,
    next,
    prev,
    repeatMode,        // ★ REPEAT: read loop mode so `ended` can honor it
    cycleRepeat,
    isShuffled,
    toggleShuffle,
    currentIndex,
    audioRef,
    showPlaylistManager,
    closePlaylistManager,
    queue,
    consumePendingResume,
    engineCallbacksRef,
  } = useContext(PlayerContext);

  const { isGuest } = useAuth();
  const { triggerGate, gateProps } = useAuthGate();
  const { showReward } = useReward();
  const feedback = useFeedback();
  const location = useLocation();
  const isDesktop = useIsDesktop();

  // --- LOCAL STATE ---
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  // ★ The live playback time lives in a small store, not in state: a tick
  //   (~4 a second) redraws only the bars and labels that show it
  //   (components/PlayerClock.jsx), never the whole Player.
  const clockRef = useRef(null);
  if (!clockRef.current) clockRef.current = createPlayerClock();
  const clock = clockRef.current;
  // Bumped by the time handler once a song's listening gate is passed, so
  // the play-count effect below runs then (it used to re-run on every tick).
  const [playGate, setPlayGate] = useState(0);
  const gateMediaRef = useRef(null);
  const [duration, setDuration] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [specificVoteData, setSpecificVoteData] = useState(null);
  const [volume, setVolume] = useState(0.7);
  const [showDownloadModal, setShowDownloadModal] = useState(false);

  // Wizards State
  const [showPlaylistWizard, setShowPlaylistWizard] = useState(false);
  const [showVoteWizard, setShowVoteWizard] = useState(false);

  const [trayOpen, setTrayOpen] = useState(false);     // phone: song actions tray
  const [trayMore, setTrayMore] = useState(false);     // phone: tray's second row (More)
  const [showSleep, setShowSleep] = useState(false);   // sleep timer sheet
  const sleepActive = !!useSleepTimer().mode;
  const [npMode, setNpMode] = useState('main');        // Now Playing (phones): main | lyrics | queue | comments
  const [deskTab, setDeskTab] = useState('lyrics');    // Now Playing (computers): the right-hand panel
  const [moments, setMoments] = useState(momentsOn);   // ★ Moments: off until the listener turns them on
  const [mixSheet, setMixSheet] = useState(false);     // the full Unis Mix card, over Now Playing
  const [swipe, setSwipe] = useState({ dx: 0, anim: false }); // cover strip while swiping
  const [pull, setPull] = useState({ dy: 0, anim: false });   // pull down to close
  const [lean, setLean] = useState(false);             // Lyrics: the deck tucked away
  const [swipeHint, setSwipeHint] = useState(false);   // first visit: "Swipe the cover…"
  const [lyricsKind, setLyricsKind] = useState(null);  // 'timed' | 'plain' | 'none' | null
  const npRootRef = useRef(null);
  // A sheet from elsewhere in the app (Share, a comment's delete confirm…)
  // is open over Now Playing: its own Esc and keys win.
  const otherDialogOpen = () => Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"], [role="alertdialog"]'))
    .some((d) => d !== npRootRef.current && !npRootRef.current?.contains(d) && d.getClientRects().length > 0);
  const [npMore, setNpMore] = useState(false);         // Now Playing: More sheet
  const [showComments, setShowComments] = useState(false); // ★ comments: slide-up comment sheet
  const [showLyrics, setShowLyrics] = useState(false); // desktop lyrics view (mic button)
  const [lyricLine, setLyricLine] = useState(lyricLineOn); // ★ lyric line under the cover (per device)
  const [userId, setUserId] = useState(null);

  // Pocket Lock — visual scaffold only for step 1.
  // Full overlay + intro modal comes next.
  const [pocketLockEnabled, setPocketLockEnabled] = useState(false);
  const [showPocketLockIntro, setShowPocketLockIntro] = useState(false);

  const trayRef = useRef(null);
  const trayToggleRef = useRef(null);
  const miniOpenRef = useRef(null);
  const npCloseRef = useRef(null);
  const gestureRef = useRef({ x: 0, y: 0, swiped: false });
  const wasOpenRef = useRef(false);
  const playRewardedRef = useRef(false);
  const activeRewardSongIdRef = useRef(null);
  // Seconds actually listened to the current song (natural playback only;
  // jumps from seeking don't add), and the last clock reading it came from.
  const listenedRef = useRef(0);
  const lastTickRef = useRef(null);

  // ★ PLAY-FLOW (change 1 of 3): refs to carry the play row id + last listened %
  // currentPlayIdRef holds the play_id returned by the backend when a play is
  // counted, so we can later tell the backend that play completed.
  // lastPercentRef tracks how far through the song the listener got.
  const currentPlayIdRef = useRef(null);
  const lastPercentRef = useRef(0);
  // True when currentPlayIdRef holds a logged-out play (anonymous_plays).
  const currentPlayIsAnonRef = useRef(false);

  const navigate = useNavigate();
  const hasMedia = !!currentMedia;

  // --- LOOK: artwork colours + motion ---
  const artSrc = currentMedia?.artwork || currentMedia?.artworkUrl || null;
  const palette = useArtworkPalette(artSrc);
  const moving = useScrollMotion({ enabled: !!currentMedia && !isExpanded });
  const pinnedGlass = ART_HERO_ROUTE.test(location.pathname);
  const glass = moving || pinnedGlass;

  // --- COMPACT MINI PLAYER (phones / tablets) ---
  // The arrow shrinks the mini player to its artwork and three buttons, and
  // flipped up it makes it full size again (so does a tap on the artwork).
  // Until the listener changes the size by hand once, scrolling down shrinks
  // it too and the top of the page reopens it; after that only their taps do
  // (hooks/useCompactOnScroll.js). Queue and play on the compact player do
  // their job, then the player opens back up. Only the compact player drags:
  // drop or flick it and it glides to the nearest of five spots, which it
  // remembers.
  const [sizeHint, setSizeHint] = useState(null);       // 'on' | 'off': the one-time auto-shrink notice
  const showSizeHintOnce = useCallback((kind) => {
    const key = `unis-player-hint-${kind}-seen`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch { /* storage off: show it anyway */ }
    setSizeHint(kind);
  }, []);
  const [compact, setCompact, autoShrinkOff] = useCompactOnScroll({
    enabled: !!currentMedia && !isExpanded && !isDesktop,
    onAutoShrink: () => showSizeHintOnce('on'),
  });
  // The first size change by hand switches auto-shrink off: say so, once.
  const autoShrinkOffRef = useRef(autoShrinkOff);
  useEffect(() => {
    if (autoShrinkOff && !autoShrinkOffRef.current) showSizeHintOnce('off');
    autoShrinkOffRef.current = autoShrinkOff;
  }, [autoShrinkOff, showSizeHintOnce]);
  useEffect(() => {
    if (!sizeHint) return undefined;
    const t = setTimeout(() => setSizeHint(null), 7000);
    return () => clearTimeout(t);
  }, [sizeHint]);
  const [miniSpot, setMiniSpot] = useState(readMiniSpot);
  const [miniDrag, setMiniDrag] = useState(null);       // { x, y } while dragging
  const [miniSnapping, setMiniSnapping] = useState(false);
  const miniDragRef = useRef(null);
  const miniSkipClickRef = useRef(false);
  const snapTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(snapTimerRef.current), []);

  // --- DERIVE VOTING DATA ---
  const voteNominee = useMemo(() => {
    if (!currentMedia) return null;
    return {
      id: currentMedia.id || currentMedia.songId,
      name: currentMedia.title,
      type: 'song',
      jurisdiction: currentMedia.jurisdiction,
      genreKey: currentMedia.genreKey || 'rap-hiphop',
      artist: currentMedia.artist,
      artwork: currentMedia.artwork,
      artworkUrl: currentMedia.artworkUrl,
      imageUrl: currentMedia.imageUrl,
    };
  }, [currentMedia]);


  // ★ PLAY-FLOW (change 3 of 3): tell the backend the current play finished.
  // Safe to call any time: if no play was counted (e.g. the listener skipped
  // before the 15s/25% threshold), currentPlayIdRef is null and this no-ops.
  // Sending is guarded so the same play can't be completed twice.
  const completeCurrentPlay = () => {
    const playId = currentPlayIdRef.current;
    if (!playId) return;
    currentPlayIdRef.current = null; // guard against double-send
    const percentPlayed = Math.round(lastPercentRef.current * 100) / 100;
    if (currentPlayIsAnonRef.current) {
      currentPlayIsAnonRef.current = false;
      apiCall({
        method: 'post',
        url: '/v1/media/anonymous-play/complete',
        data: { playId, visitorId: getVisitorId(), percentPlayed },
      }).catch((err) => console.error('Logged-out play completion failed:', err));
      return;
    }
    apiCall({
      method: 'post',
      url: '/v1/media/play/complete',
      data: {
        playId,
        percentPlayed,
      },
    }).catch((err) => console.error('Play completion failed:', err));
  };


  // ★ UNIS MIX: when a blend hands playback to the next song, the outgoing
  // song counts as played to the end (its completion is sent by the
  // song-change effect below, as usual).
  useEffect(() => {
    if (!engineCallbacksRef) return undefined;
    const callbacks = engineCallbacksRef.current;
    callbacks.onOutgoingFinished = () => { lastPercentRef.current = 100; };
    return () => { callbacks.onOutgoingFinished = null; };
  }, [engineCallbacksRef]);

  // The sleep timer fades and pauses whatever element is playing.
  useEffect(() => { bindSleepMedia(() => audioRef.current); }, [audioRef]);

  // When the timer runs out the music fades and pauses; say so once.
  useEffect(() => {
    const onEnded = () => feedback.info('Sleep timer ended. Music paused.', { id: 'sleep-timer' });
    window.addEventListener('unis:sleep-ended', onEnded);
    return () => window.removeEventListener('unis:sleep-ended', onEnded);
  }, [feedback]);

  // 1. Extract User ID
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setUserId(payload.userId);
      } catch (err) {
        console.error('Player: Failed to extract userId from token', err);
      }
    }
  }, []);

  // Track guest song count for AuthGateSheet nudge
  useEffect(() => {
    if (isGuest && currentMedia) {
      incrementGateSongCount();
    }
  }, [currentMedia?.id, isGuest]);

  // 2. Fetch Like Status — skip for guests
  useEffect(() => {
    let isMounted = true;
    if (currentMedia?.id && userId) {
      const songId = currentMedia.id || currentMedia.songId;

      apiCall({
        url: `/v1/media/song/${songId}/is-liked?userId=${userId}`,
        method: 'get'
      })
      .then(res => { if (isMounted) setIsLiked(res.data.isLiked || false); })
      .catch(() => { if (isMounted) setIsLiked(false); });

      apiCall({
        url: `/v1/media/song/${songId}/likes/count`,
        method: 'get'
      })
      .then(res => { if (isMounted) setLikeCount(res.data.count || 0); })
      .catch(() => { if (isMounted) setLikeCount(0); });
    }

    return () => { isMounted = false; };
  }, [currentMedia?.id, currentMedia?.songId, userId]);

  // Reward + track a real song play only after meaningful listening.
  // This effect resets the per-song tracking flags whenever the song changes.
  // ★ PLAY-FLOW: it now also finalizes the OUTGOING song's play before resetting,
  // so skipping to the next track still records how far the listener got.
  useEffect(() => {
    const songId = currentMedia?.id || currentMedia?.songId;

    if (!songId || activeRewardSongIdRef.current === songId) return;

    completeCurrentPlay(); // ★ PLAY-FLOW: finalize the previous track first

    activeRewardSongIdRef.current = songId;
    playRewardedRef.current = false;
    listenedRef.current = 0;
    lastTickRef.current = null;
  }, [currentMedia?.id, currentMedia?.songId]);

  useEffect(() => {
    if (!currentMedia) return;
    // A play counts after 30 seconds of listening, the industry standard
    // (Spotify and Apple Music both count a stream at 30 seconds). Songs under
    // a minute need half their length instead. Only real listening counts:
    // listenedRef adds up natural playback, so skipping ahead doesn't, and a
    // new song starts from zero (the old gate read the shared clock, which
    // still held the previous song's time for a moment after a skip, so the
    // next song was credited, and the points shown, the instant it started).
    // Logged-out listeners pass the same gate, but their play goes to
    // anonymous_plays: no points, no play count, no awards — metrics only.
    const loggedOut = isGuest || !userId;

    const mediaIsVideo = currentMedia.type === 'video';
    if (mediaIsVideo) return;

    const songId = currentMedia.id || currentMedia.songId;
    if (!songId || playRewardedRef.current) return;

    const needed = duration > 0 ? Math.min(PLAY_COUNT_SECONDS, duration * SHORT_SONG_SHARE) : PLAY_COUNT_SECONDS;
    if (listenedRef.current < needed) return;

    playRewardedRef.current = true;

    const trackLoggedOutPlay = async () => {
      try {
        const res = await apiCall({
          method: 'post',
          url: `/v1/media/song/${songId}/anonymous-play?visitorId=${encodeURIComponent(getVisitorId())}&source=${encodeURIComponent(currentMedia.source || 'player')}`,
        });
        currentPlayIdRef.current = res?.data?.playId || null;
        currentPlayIsAnonRef.current = Boolean(res?.data?.playId);
      } catch (err) {
        // Never interrupts listening; this play just isn't counted.
        console.error('Failed to record logged-out play:', err);
      }
    };

    if (loggedOut) {
      trackLoggedOutPlay();
      return;
    }

    const trackRealPlay = async () => {
      try {
        // ★ PLAY-FLOW (change 2 of 3): send `source` and capture the returned
        // playId. The listening gate above decides when this runs.
        const res = await apiCall({
          method: 'post',
          url: `/v1/media/song/${songId}/play?source=${encodeURIComponent(currentMedia.source || 'player')}`,
        });

        currentPlayIdRef.current = res?.data?.playId || null; // ★ PLAY-FLOW
        currentPlayIsAnonRef.current = false;

        showReward({
          points: 1,
          label: 'Play counted',
          type: 'play',
          anchor: 'player',
        });
      } catch (err) {
        console.error('Failed to track rewarded play:', err);

        // Allow retry if the backend failed.
        playRewardedRef.current = false;
      }
    };

    trackRealPlay();
  }, [
    currentMedia,
    playGate,
    duration,
    isGuest,
    userId,
    showReward,
  ]);


  // 4. Audio Listeners — load + play when the track changes
  useEffect(() => {
    if (currentMedia && audioRef.current) {
      const media = audioRef.current;

      const mediaUrl = currentMedia.url || currentMedia.fileUrl || currentMedia.mediaUrl;
      if (!mediaUrl) return;

      // ★ UNIS MIX: the sound engine already has this song playing on the
      // other deck (a blend just handed it over). Take it as it is.
      if (playbackEngine.consumeHandoff(currentMedia)) {
        clock.set(media.currentTime || 0);
        setDuration(media.duration || 0);
        setIsPlaying(!media.paused);
        lastPercentRef.current = media.duration ? (media.currentTime / media.duration) * 100 : 0;
        return undefined;
      }

      // ★ QUEUE PERSISTENCE: on the first load after a page refresh the queue
      //   was restored from localStorage, and this effect fires as if a brand
      //   new track had been selected. Two things must NOT happen in that case:
      //
      //     1. Resetting currentTime to 0 — it would discard the saved offset.
      //     2. Autoplaying — playback that isn't tied to a user gesture is
      //        blocked by every modern browser, so play() rejects, and the old
      //        code called setIsPlaying(true) regardless. The UI would show a
      //        playing state over silence.
      //
      //   consumePendingResume() returns the saved offset exactly once, so
      //   every subsequent track change falls through to normal behaviour.
      const pendingResume = consumePendingResume?.() ?? null;

      if (pendingResume) {
        const resumeAt = pendingResume.currentTime || 0;
        lastPercentRef.current = 0;
        media.src = mediaUrl;

        const handleResumeReady = () => {
          // Guard the offset against a track whose duration shrank (re-encode,
          // replaced upload). Seeking past the end leaves the element stalled.
          const safeOffset =
            Number.isFinite(media.duration) && media.duration > 0
              ? Math.min(resumeAt, Math.max(0, media.duration - 1))
              : resumeAt;
          media.currentTime = safeOffset;
          clock.set(safeOffset);
          setIsPlaying(false); // restored paused — user presses play
          media.removeEventListener('loadedmetadata', handleResumeReady);
        };

        media.addEventListener('loadedmetadata', handleResumeReady);
        media.load();
        playbackEngine.onTrackChange();
        console.log(`[Player] Restored playback position at ${resumeAt.toFixed(1)}s (paused)`);
        return () => media.removeEventListener('loadedmetadata', handleResumeReady);
      }

      // --- Normal track change: start from the top and play ---
      playbackEngine.onTrackChange();
      media.currentTime = 0;
      clock.set(0);
      lastPercentRef.current = 0; // ★ PLAY-FLOW: reset progress for the new track

      media.src = mediaUrl;
      const handleCanPlay = () => {
        media.play().catch(err => console.error('Play failed:', err));
        setIsPlaying(true);
        media.removeEventListener('canplay', handleCanPlay);
      };
      media.addEventListener('canplay', handleCanPlay);
      media.load();
      return () => media.removeEventListener('canplay', handleCanPlay);
    }
  }, [currentMedia, audioRef, clock]); // clock never changes (one per Player)

  // 4b. Audio Listeners — play/pause/time/end/buffering events
  // Re-attached when the media element changes (first song, audio ⇄ video).
  useEffect(() => {
    const media = audioRef.current;
    if (!media) return;

    // After a Unis Mix the decks swap: events from the deck that's no
    // longer audioRef.current (the outgoing song's outro) are ignored.
    const live = () => audioRef.current === media;
    const handlePlay = () => { if (live()) setIsPlaying(true); };
    const handlePause = () => {
      if (!live()) return;
      setIsPlaying(false); setIsBuffering(false);
      playbackEngine.onPause();
    };
    const handleWaiting = () => { if (live()) setIsBuffering(true); };
    const handleReady = () => { if (live()) setIsBuffering(false); };

    const handleTimeUpdate = () => {
      if (!live()) return;
      // Add natural playback to the listened total (a jump of more than
      // 1.5 s between readings is a seek, not listening).
      const prevTick = lastTickRef.current;
      if (prevTick != null && !media.paused) {
        const step = media.currentTime - prevTick;
        if (step > 0 && step < 1.5) listenedRef.current += step;
      }
      lastTickRef.current = media.currentTime;
      clock.set(media.currentTime);
      // ★ Wake the play-count effect once this song's listening gate is
      //   passed (same rule as the effect: 30 s, or half of a short song).
      const gm = gateMediaRef.current;
      if (!playRewardedRef.current && gm && gm.type !== 'video' && (gm.id || gm.songId)) {
        const d = media.duration;
        const needed = d > 0 ? Math.min(PLAY_COUNT_SECONDS, d * SHORT_SONG_SHARE) : PLAY_COUNT_SECONDS;
        if (listenedRef.current >= needed) setPlayGate((n) => n + 1);
      }
      // ★ PLAY-FLOW: keep the last listened % up to date for completion tracking
      if (media.duration && isFinite(media.duration)) {
        lastPercentRef.current = (media.currentTime / media.duration) * 100;
      }
    };

    const handleLoadedMetadata = () => { if (live()) setDuration(media.duration || 0); };

    const handleEnded = () => {
      if (!live()) return;
      setIsPlaying(false);
      lastPercentRef.current = 100;   // ★ PLAY-FLOW: finished = 100%
      completeCurrentPlay();          // ★ PLAY-FLOW: record completion
      if (repeatMode === 'one' && media) { // ★ REPEAT: loop-one replays this track
        media.currentTime = 0;
        media.play().catch(() => {});
        return;                       // ★ REPEAT: do NOT advance
      }
      next();                          // ★ REPEAT: 'all' loop is handled inside next()
    };

    media.addEventListener('play', handlePlay);
    media.addEventListener('pause', handlePause);
    media.addEventListener('waiting', handleWaiting);
    media.addEventListener('playing', handleReady);
    media.addEventListener('canplay', handleReady);
    media.addEventListener('timeupdate', handleTimeUpdate);
    media.addEventListener('loadedmetadata', handleLoadedMetadata);
    media.addEventListener('ended', handleEnded);

    return () => {
      media.removeEventListener('play', handlePlay);
      media.removeEventListener('pause', handlePause);
      media.removeEventListener('waiting', handleWaiting);
      media.removeEventListener('playing', handleReady);
      media.removeEventListener('canplay', handleReady);
      media.removeEventListener('timeupdate', handleTimeUpdate);
      media.removeEventListener('loadedmetadata', handleLoadedMetadata);
      media.removeEventListener('ended', handleEnded);
    };
  }, [next, audioRef, repeatMode, currentMedia?.type, hasMedia, currentMedia?.qid, clock]); // qid: re-attach to the deck a Unis Mix handed over

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume, audioRef]);

  // --- Now Playing open / close ---
  const openNowPlaying = (mode = 'main') => {
    setTrayOpen(false);
    setNpMore(false);
    setNpMode(mode);
    if (mode !== 'main') setDeskTab(mode);
    if (!isExpanded) toggleExpand();
  };

  const closeNowPlaying = () => {
    setNpMore(false);
    if (isExpanded) toggleExpand();
  };

  // Focus moves into Now Playing when it opens and back to the mini player
  // when it closes. The view resets to "main" once the slide-out finishes.
  useEffect(() => {
    if (isExpanded && currentMedia) {
      wasOpenRef.current = true;
      const raf = requestAnimationFrame(() => npCloseRef.current?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(raf);
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      setNpMore(false);
      miniOpenRef.current?.focus?.({ preventScroll: true });
      const t = setTimeout(() => setNpMode('main'), 420);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [isExpanded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Body flags: lock page scroll under Now Playing, and let the song
  // notification hide itself while Now Playing or the tray is open.
  useEffect(() => {
    const on = !!isExpanded && !!currentMedia;
    document.body.classList.toggle('unp-np-open', on);
    return () => document.body.classList.remove('unp-np-open');
  }, [isExpanded, currentMedia]);

  useEffect(() => {
    document.body.classList.toggle('unp-tray-open', trayOpen);
    return () => document.body.classList.remove('unp-tray-open');
  }, [trayOpen]);

  // Where things that float above the player (song notification, points
  // pill, cookie banner) should sit: the player's top edge + a 10px gap.
  useEffect(() => {
    const root = document.documentElement;
    if (!currentMedia) {
      root.style.removeProperty('--unp-stack');
      return;
    }
    const stack = isExpanded ? 104 : isDesktop ? 96 : 88;
    // The bottom bar (components/BottomBar.jsx) lifts everything stacked on
    // the mini player by --unis-bar-lift (0 on desktop and while it's away).
    root.style.setProperty('--unp-stack', `calc(${stack}px + var(--unis-bar-lift, 0px))`);
  }, [currentMedia, isExpanded, isDesktop]);

  useEffect(() => () => document.documentElement.style.removeProperty('--unp-stack'), []);

  // The tray gets out of the way as soon as the page moves.
  useEffect(() => {
    if (moving && trayOpen) setTrayOpen(false);
  }, [moving, trayOpen]);

  // Esc closes the tray, then the More sheet, then Now Playing — but never
  // while a wizard, sheet or modal opened from the player is on top.
  useEffect(() => {
    const modalOnTop = showVoteWizard || showComments || showPlaylistWizard || showDownloadModal
      || showPocketLockIntro || showPlaylistManager;
    if (modalOnTop || (!trayOpen && !isExpanded)) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (isExpanded && otherDialogOpen()) return;
      if (trayOpen) { setTrayOpen(false); trayToggleRef.current?.focus(); return; }
      if (mixSheet) { setMixSheet(false); return; }
      if (npMore) { setNpMore(false); return; }
      if (isExpanded) toggleExpand();
    };
    // Capture phase: runs before another sheet's own Esc handler closes it,
    // so otherDialogOpen() still sees that sheet and leaves Now Playing be.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [trayOpen, npMore, mixSheet, isExpanded, toggleExpand, showVoteWizard, showComments, showPlaylistWizard,
    showDownloadModal, showPocketLockIntro, showPlaylistManager]);

  // The tray opens on its first row every time.
  useEffect(() => { if (!trayOpen) setTrayMore(false); }, [trayOpen]);

  // Tap outside the tray closes it.
  useEffect(() => {
    if (!trayOpen) return;

    const handleOutsidePointerDown = (event) => {
      const target = event.target;

      if (trayRef.current?.contains(target)) return;
      if (trayToggleRef.current?.contains(target)) return;

      setTrayOpen(false);
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown, true);

    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
    };
  }, [trayOpen]);

  const isVideo = currentMedia?.type === 'video';
  gateMediaRef.current = currentMedia;
  // Progress right now, read when it's needed (a drag starting), not on every tick.
  const progressNow = () => (duration > 0 ? (clock.get() / duration) * 100 : 0);

  // ★ Motion cover (components/MotionCover.jsx): a short loop in place of the
  //   cover while this song plays. Phones: full screen behind the controls.
  //   Computers: a tall card where the cover sits. The still cover only hides
  //   once the loop is really playing (motionShown).
  const motionSongId = !isVideo ? (currentMedia?.id || currentMedia?.songId || null) : null;
  const motionCover = useMotionCover(motionSongId);
  const [motionShown, setMotionShown] = useState(false);
  useEffect(() => { setMotionShown(false); }, [motionSongId]);
  const motionLive = !!motionCover.motion && motionCover.allowed && isExpanded && (isDesktop || npMode === 'main');
  const toggleMotionCovers = () => {
    const on = !motionCover.setting;
    setPlaybackSettings({ motionCovers: on });
    feedback.success(on ? 'Motion covers on' : 'Motion covers off', { id: 'motion-covers' });
  };

  // 3. Navigation
  const handleNavigateToSong = (e) => {
    e?.stopPropagation?.();
    const id = currentMedia?.id || currentMedia?.songId;
    if (!id) return;
    closeNowPlaying();
    navigate(`/song/${id}`);
  };

  const handleNavigateToArtist = (e) => {
    e?.stopPropagation?.();
    if (!currentMedia?.artistId) return;
    closeNowPlaying();
    navigate(`/artist/${currentMedia.artistId}`);
  };

  // 5. Functional Handlers
  const handlePlayPause = (e) => {
    e?.stopPropagation?.();
    const media = audioRef.current;
    if (!media) return;
    if (media.paused) media.play().catch(console.error);
    else media.pause();
  };

  const handlePrev = (e) => { e?.stopPropagation?.(); playbackEngine.onUserJump(); prev(); };
  const handleNext = (e) => { e?.stopPropagation?.(); playbackEngine.onUserJump(); next(); };

  const handleLike = async (e) => {
    e?.stopPropagation?.();

    if (isGuest) {
      triggerGate('generic');
      return;
    }

    const songId = currentMedia.id || currentMedia.songId;
    if (!songId || !userId) return;

    const wasLiked = isLiked;

    try {
      const res = await apiCall({
        method: wasLiked ? 'delete' : 'post',
        url: `/v1/media/song/${songId}/like`, // the server takes the user from the login
      });

      if (res.data.success) {
        const nextLiked = !wasLiked;

        setIsLiked(nextLiked);
        setLikeCount((prev) => (wasLiked ? Math.max(0, prev - 1) : prev + 1));

        // Only reward adding a like, not removing one — and only when points
        // were really added. A like pays once per person per track, ever, so
        // a re-like comes back with pointsAwarded: 0 and shows no pill.
        const earned = res.data.pointsAwarded;
        const title = currentMedia.title ? `“${currentMedia.title}”` : 'this song';
        if (nextLiked && (earned === undefined || earned > 0)) {
          // The points pill is the confirmation here — no toast on top.
          showReward({
            // Matches the backend: ScoreUpdateService.onLike gives the liker +1
            // (the +2 goes to the song itself, not the listener).
            points: earned || 1,
            label: 'Like counted',
            type: 'like',
            anchor: 'player',
          });
        } else if (nextLiked) {
          feedback.success(`Liked ${title}`, { id: 'player-like' });
        } else {
          feedback.info(`Removed ${title} from your likes`, { id: 'player-like' });
        }
      } else {
        feedback.error(wasLiked ? "Couldn't remove your like. Try again." : "Couldn't like this song. Try again.");
      }
    } catch (err) {
      console.error('Like toggle failed:', err);
      feedback.error(errorMessage(err, wasLiked ? "Couldn't remove your like. Try again." : "Couldn't like this song. Try again."));
    }
  };


  const handleVoteClick = async (e) => {
    e?.stopPropagation?.();
    setTrayOpen(false);
    if (isGuest) { triggerGate('vote'); return; }

    const safeId = currentMedia.id || currentMedia.songId;
    const safeTitle = currentMedia.title || currentMedia.name || "Unknown Song";
    const safeArtist = currentMedia.artist || currentMedia.artistName || "Unknown Artist";

    if (!safeId) {
      console.error("Player Error: Current song has no ID.");
      feedback.error("Can't vote on this track right now. Open its song page and vote from there.");
      return;
    }

    setSpecificVoteData(null);

    try {
      const res = await apiCall({
        method: 'get',
        url: `/v1/media/song/${safeId}`,
        useCache: false
      });

      const songData = res.data;
      let jurisdictionName = 'Harlem';

      if (songData.jurisdiction) {
        if (typeof songData.jurisdiction === 'string') {
          jurisdictionName = songData.jurisdiction;
        } else if (songData.jurisdiction.name) {
          jurisdictionName = songData.jurisdiction.name;
        }
      }

      setSpecificVoteData({
        nominee: {
          id: safeId,
          name: safeTitle,
          type: 'song',
          jurisdiction: jurisdictionName,
          jurisdictionId: songData.jurisdiction?.jurisdictionId || null, // ★ ironclad: real UUID, no slug re-mapping
          genreId: songData.genre?.genreId || null, // ★ ironclad
          genreKey: songData.genre?.name || 'rap-hiphop',
          artist: safeArtist,
          artwork: currentMedia.artwork,
          artworkUrl: songData.artworkUrl || currentMedia.artworkUrl,
          imageUrl: songData.imageUrl || currentMedia.imageUrl,
        },
        filters: {
          selectedType: 'song',
          selectedGenre: (songData.genre?.name || 'rap-hiphop').toLowerCase().replace('/', '-'),
          selectedInterval: 'daily',
          selectedJurisdiction: jurisdictionName.toLowerCase().replace(/\s+/g, '-')
        }
      });

      setShowVoteWizard(true);
    } catch (err) {
      console.error("Vote fetch error:", err);
      setShowVoteWizard(true);
    }
  };

  const handleAddToPlaylist = (e) => {
    e?.stopPropagation?.();
    setTrayOpen(false);
    setNpMore(false);
    if (isGuest) { triggerGate('generic'); return; }
    setShowPlaylistWizard(true);
  };

  const handleDownload = (e) => {
    e?.stopPropagation?.();
    setTrayOpen(false);
    setNpMore(false);
    if (isGuest) { triggerGate('generic'); return; }
    setShowDownloadModal(true);
  };

  const handleOpenComments = (e) => {
    e?.stopPropagation?.();
    setTrayOpen(false);
    setNpMore(false);
    setShowComments(true);
  };

  const seekTo = (seconds) => {
    const media = audioRef.current;
    if (!media || !duration) return;
    const newTime = Math.max(0, Math.min(duration, seconds));
    playbackEngine.onUserJump();
    media.currentTime = newTime;
    clock.set(newTime);
  };

  const handleSeek = (e) => seekTo((Number(e.target.value) / 100) * duration);

  // Mini player scrubber (phones / tablets). Drag only: a tap never jumps,
  // because accidental taps on a thin line are common. A press grows the
  // knob; a drag shows the time above it; letting go seeks there. Its pointer
  // events stop here, so a drag on it never moves the compact player or
  // skips the song.
  const [scrub, setScrub] = useState(null);             // { pct, dragging }
  const scrubRef = useRef(null);
  const onScrubDown = (e) => {
    e.stopPropagation();
    if (!duration) return;
    const el = e.currentTarget;
    try { el.setPointerCapture(e.pointerId); } catch { /* not supported */ }
    const pct = progressNow();
    scrubRef.current = { id: e.pointerId, x0: e.clientX, rect: el.getBoundingClientRect(), moved: false, pct };
    setScrub({ pct, dragging: false });
  };
  const onScrubMove = (e) => {
    e.stopPropagation();
    const g = scrubRef.current;
    if (!g || e.pointerId !== g.id) return;
    if (!g.moved && Math.abs(e.clientX - g.x0) < 4) return;
    g.moved = true;
    g.pct = Math.max(0, Math.min(100, ((e.clientX - g.rect.left) / g.rect.width) * 100));
    setScrub({ pct: g.pct, dragging: true });
  };
  const onScrubEnd = (e) => {
    e.stopPropagation();
    const g = scrubRef.current;
    scrubRef.current = null;
    if (g && g.moved) seekTo((g.pct / 100) * duration);
    setScrub(null);
  };
  const onScrubKey = (e) => {
    const steps = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 };
    let to = null;
    if (e.key in steps) to = clock.get() + steps[e.key];
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = duration - 1;
    if (to == null) return;
    e.preventDefault();
    e.stopPropagation();
    seekTo(to);
  };

  const handleVolumeChange = (e) => {
    const v = Math.max(0, Math.min(1, Number(e.target.value) / 100));
    setVolume(v);
    if (audioRef.current) audioRef.current.volume = v;
  };

  // Settings → Playback (levelling, transitions, autoplay)
  const openPlaybackSettings = (e) => {
    e?.stopPropagation?.();
    setTrayOpen(false);
    setNpMore(false);
    if (isExpanded) toggleExpand();
    navigate('/settings/playback');
  };

  const openSleep = (e) => {
    e?.stopPropagation?.();
    setTrayOpen(false);
    setNpMore(false);
    cancelSleepFade();
    setShowSleep(true);
  };

  const toggleTray = (e) => {
    e?.stopPropagation?.();
    setTrayOpen((v) => !v);
  };

  // The arrow: shrink, or make full size again. A size change by hand, so it
  // also switches auto-shrink off. Not wrapped in miniAction, which reopens
  // the player after a compact click.
  const handleSizeToggle = (e) => {
    e?.stopPropagation?.();
    if (miniSkipClickRef.current) return;
    setTrayOpen(false);
    setCompact(!compact, { manual: true });
  };

  // Mini player gestures: swipe sideways to skip, swipe up to open Now
  // Playing, tap to open it. Buttons do all of this too.
  const onMiniPointerDown = (e) => {
    gestureRef.current = { x: e.clientX, y: e.clientY, swiped: false };
  };
  const onMiniPointerUp = (e) => {
    if (compact) return;
    const g = gestureRef.current;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      g.swiped = true;
      try { navigator.vibrate?.(8); } catch { /* not supported */ }
      if (dx < 0) next(); else prev();
    } else if (dy < -40 && Math.abs(dy) > Math.abs(dx)) {
      g.swiped = true;
      openNowPlaying('main');
    }
  };
  const onMiniClick = () => {
    if (miniSkipClickRef.current) return;
    if (compact) { setCompact(false, { manual: true }); return; }
    if (gestureRef.current.swiped) { gestureRef.current.swiped = false; return; }
    openNowPlaying('main');
  };

  // A button on the compact player does its job, then the player opens back up.
  const miniAction = (fn) => (e) => {
    if (miniSkipClickRef.current) return;
    fn(e);
    if (compact) setTimeout(() => setCompact(false), 200);
  };

  // Dragging the compact player. A press only becomes a drag after 8px, so
  // taps still reach the buttons; once it's a drag, no button fires.
  const onMiniDragDown = (e) => {
    if (!compact) return;
    const r = e.currentTarget.getBoundingClientRect();
    miniDragRef.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false, el: e.currentTarget, pts: [] };
  };
  const onMiniDragMove = (e) => {
    const g = miniDragRef.current;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.sx;
    const dy = e.clientY - g.sy;
    if (!g.moved) {
      if (Math.hypot(dx, dy) < 8) return;
      g.moved = true;
      try { g.el.setPointerCapture(g.id); } catch { /* not supported */ }
    }
    const b = miniBounds();
    const x = Math.min(b.maxX, Math.max(b.minX, g.ox + dx));
    const y = Math.min(b.maxY, Math.max(b.minY, g.oy + dy));
    g.pts.push({ t: performance.now(), x, y });
    if (g.pts.length > 6) g.pts.shift();
    setMiniDrag({ x, y });
  };
  const onMiniDragEnd = (e) => {
    const g = miniDragRef.current;
    miniDragRef.current = null;
    if (!g || !g.moved || e.pointerId !== g.id) return;
    miniSkipClickRef.current = true;
    setTimeout(() => { miniSkipClickRef.current = false; }, 60);
    const last = g.pts[g.pts.length - 1] || { x: g.ox, y: g.oy };
    const first = g.pts[0] || last;
    const dt = Math.max(1, last.t - first.t);
    // Where the flick was heading, a fifth of a second on.
    const aimX = last.x + ((last.x - first.x) / dt) * 220;
    const aimY = last.y + ((last.y - first.y) / dt) * 220;
    const spot = nearestMiniSpot(aimX, aimY);
    setMiniDrag(null);
    setMiniSpot(spot);
    saveMiniSpot(spot);
    setMiniSnapping(true);
    clearTimeout(snapTimerRef.current);
    snapTimerRef.current = setTimeout(() => setMiniSnapping(false), 520);
    try { navigator.vibrate?.(6); } catch { /* not supported */ }
  };

  // Now Playing tray: tapping the active view goes back to the main view.
  const switchNpMode = (mode) => setNpMode((cur) => (cur === mode ? 'main' : mode));

  // ═══ ★ Now Playing (Dec 2026 redesign) ═══
  const songIdNow = currentMedia?.id || currentMedia?.songId || null;

  // A room: on phones it replaces the cover (tap the active one to go back);
  // on computers it's the tab of the right-hand panel.
  const openRoom = (room) => {
    if (isDesktop) { setDeskTab(room); return; }
    switchNpMode(room);
  };

  // Comments for the tab's count and the Moments, only while Now Playing is open.
  const songComments = useSongComments(!isVideo ? songIdNow : null, !!isExpanded && !isVideo);
  const momentList = moments && !isVideo ? songComments.moments : null;
  const toggleMoments = () => {
    const on = !moments;
    setMoments(on);
    setMomentsOn(on);
    feedback.info(on ? 'Moments on: comments now ride along the song' : 'Moments off', { id: 'np-moments' });
  };
  const toggleLyricLine = () => {
    const on = !lyricLine;
    setLyricLine(on);
    setLyricLineOn(on);
    feedback.info(on ? 'Lyrics under the cover: on' : 'Lyrics under the cover: off', { id: 'lyric-line' });
  };

  // The full Unis Mix card opens from the line under the cover, and closes
  // itself when the mix is over.
  const mixShowingNow = useMixShowing();
  useEffect(() => { if (!mixShowingNow) setMixSheet(false); }, [mixShowingNow]);

  // Which lyrics this song has: only timed lyrics lean back.
  useEffect(() => {
    if (!isExpanded || isVideo || !songIdNow) { setLyricsKind(null); return undefined; }
    let gone = false;
    fetchLyrics(songIdNow).then((d) => {
      if (!gone) setLyricsKind(d?.syncedLyrics ? 'timed' : d?.lyrics ? 'plain' : 'none');
    });
    return () => { gone = true; };
  }, [isExpanded, isVideo, songIdNow]);

  // Lean back: in Lyrics on a phone, 5 s without a touch tucks the deck away
  // and the words take the screen. Any touch, key or scroll brings it back.
  const lastTouchRef = useRef(0);
  const leanAllowed = !!isExpanded && !isDesktop && npMode === 'lyrics' && isPlaying
    && lyricsKind === 'timed' && !npMore && !mixSheet && !showSleep;
  useEffect(() => {
    if (!leanAllowed) { setLean(false); return undefined; }
    lastTouchRef.current = Date.now();
    const id = setInterval(() => {
      if (Date.now() - lastTouchRef.current >= LEAN_AFTER_MS) setLean(true);
    }, 500);
    return () => clearInterval(id);
  }, [leanAllowed]);
  const wakeNp = () => {
    lastTouchRef.current = Date.now();
    if (lean) setLean(false);
  };

  // First time on a phone: "Swipe the cover to change songs", for a moment.
  useEffect(() => {
    if (!isExpanded || isDesktop) return undefined;
    try {
      if (localStorage.getItem(SWIPE_HINT_KEY)) return undefined;
      localStorage.setItem(SWIPE_HINT_KEY, '1');
    } catch { return undefined; }
    setSwipeHint(true);
    const t = setTimeout(() => setSwipeHint(false), 4500);
    return () => clearTimeout(t);
  }, [isExpanded, isDesktop]);

  // Keys while Now Playing is open (not while typing, and not on a focused
  // button, whose own Space press wins): Space plays/pauses, ← → move 5 s,
  // L opens Lyrics, Q opens Up next. Esc is handled above.
  useEffect(() => {
    if (!isExpanded) return undefined;
    if (showVoteWizard || showComments || showPlaylistWizard || showDownloadModal || showPocketLockIntro
      || showPlaylistManager || showSleep || npMore || mixSheet) return undefined;
    const onKey = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || otherDialogOpen()) return;
      const el = e.target;
      if (el && (/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName || '') || el.isContentEditable)) return;
      wakeNp();
      if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); handlePlayPause(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(clock.get() - 5); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(clock.get() + 5); }
      else if ((e.key === 'l' || e.key === 'L') && !isVideo) openRoom('lyrics');
      else if (e.key === 'q' || e.key === 'Q') openRoom('queue');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  // Share: the one share sheet (link with the sharer's invite, Unis Code,
  // picture; Poster on an artist's own song).
  const handleShare = (e) => {
    e?.stopPropagation?.();
    if (!songIdNow) { feedback.error("Can't share this one right now."); return; }
    openShareSheet({
      kind: isVideo ? 'video' : 'song',
      id: songIdNow,
      title: currentMedia.title || 'Untitled',
      subtitle: currentMedia.artist || currentMedia.artistName || '',
      artUrl: artSrc,
      canPoster: !isVideo && !!userId && String(userId) === String(currentMedia.artistId),
    });
  };

  // ── Gestures (touch only; every one also has a button) ──
  // The cover: swipe sideways to the next or previous song (the neighbour
  // slides in), pull down to close. The header and a room's title row: pull
  // down to close.
  const npGestureRef = useRef(null);
  const swipeTimerRef = useRef(null);
  const artRef = useRef(null);
  useEffect(() => () => clearTimeout(swipeTimerRef.current), []);
  const qLen = queue.length;
  const qIdx = typeof currentIndex === 'number' ? currentIndex : -1;
  const prevItem = !isVideo && qLen > 1 && qIdx >= 0 ? queue[(qIdx - 1 + qLen) % qLen] : null;
  const nextItem = !isVideo && qLen > 1 && qIdx >= 0 && (qIdx < qLen - 1 || repeatMode === 'all')
    ? queue[(qIdx + 1) % qLen] : null;

  const onNpPointerDown = (allowX) => (e) => {
    if (e.pointerType === 'mouse') return;
    npGestureRef.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), axis: null, allowX, el: e.currentTarget };
  };
  const onNpPointerMove = (e) => {
    const g = npGestureRef.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (!g.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy)) g.axis = g.allowX ? 'x' : null;
      else g.axis = dy > 0 ? 'y' : null;
      if (!g.axis) { npGestureRef.current = null; return; }
      try { g.el.setPointerCapture(e.pointerId); } catch { /* not supported */ }
    }
    if (g.axis === 'x') {
      const blocked = (dx < 0 && !nextItem) || (dx > 0 && !prevItem);
      setSwipe({ dx: blocked ? dx * 0.22 : dx, anim: false });
    } else {
      setPull({ dy: Math.max(0, dy), anim: false });
    }
  };
  const onNpPointerUp = (e) => {
    const g = npGestureRef.current;
    npGestureRef.current = null;
    if (!g || !g.axis) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    const dt = Math.max(1, performance.now() - g.t0);
    if (g.axis === 'x') {
      const step = (artRef.current?.offsetWidth || 320) + COVER_GAP;
      const dir = dx < 0 ? 1 : -1;
      const target = dir > 0 ? nextItem : prevItem;
      const far = Math.abs(dx) > step * 0.28 || (Math.abs(dx) > 40 && Math.abs(dx) / dt > 0.55);
      if (far && target) {
        setSwipe({ dx: -dir * step, anim: true });
        setSwipeHint(false);
        try { navigator.vibrate?.(8); } catch { /* not supported */ }
        clearTimeout(swipeTimerRef.current);
        swipeTimerRef.current = setTimeout(() => {
          playbackEngine.onUserJump();
          if (dir > 0) next(); else prev();
          setSwipe({ dx: 0, anim: false });
        }, 280);
      } else {
        setSwipe({ dx: 0, anim: true });
      }
      return;
    }
    if (dy > 110 || (dy > 48 && dy / dt > 0.6)) {
      setPull({ dy: 0, anim: false });
      closeNowPlaying();
    } else {
      setPull({ dy: 0, anim: true });
    }
  };
  const stageGestures = {
    onPointerDown: onNpPointerDown(true),
    onPointerMove: onNpPointerMove,
    onPointerUp: onNpPointerUp,
    onPointerCancel: onNpPointerUp,
  };
  const pullGestures = {
    onPointerDown: onNpPointerDown(false),
    onPointerMove: onNpPointerMove,
    onPointerUp: onNpPointerUp,
    onPointerCancel: onNpPointerUp,
  };

  const handlePocketLockToggle = (e) => {
    e?.stopPropagation?.();
    setTrayOpen(false);
    setNpMore(false);

    const introSeen = localStorage.getItem('unis-pocket-lock-intro-seen') === 'true';

    // If lock is already on, tapping the tile turns it off immediately.
    if (pocketLockEnabled) {
      setPocketLockEnabled(false);
      return;
    }

    // First-time experience: show the premium intro before enabling.
    if (!introSeen) {
      setShowPocketLockIntro(true);
      return;
    }

    setPocketLockEnabled(true);
  };

  const handleUsePocketLock = (e) => {
    e.stopPropagation();
    localStorage.setItem('unis-pocket-lock-intro-seen', 'true');
    setShowPocketLockIntro(false);
    setPocketLockEnabled(true);
  };

  const handlePocketLockUnlock = () => {
    setPocketLockEnabled(false);
  };

  const handleCreatePatternLater = (e) => {
    e.stopPropagation();

    // For this step, we acknowledge the choice but still use the simple lock.
    // The actual pattern setup screen comes after the overlay is working.
    localStorage.setItem('unis-pocket-lock-intro-seen', 'true');
    setShowPocketLockIntro(false);
    setPocketLockEnabled(true);
  };

  const handleDismissPocketLockIntro = (e) => {
    e.stopPropagation();
    setShowPocketLockIntro(false);
  };

  const formatTime = (seconds) => {
    if (isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // ── Lyrics ──
  // Computers: the lyrics view over the page, with the dock still in reach.
  // Phones (and inside Now Playing anywhere): Now Playing's lyrics view.
  const closeLyrics = useCallback(() => setShowLyrics(false), []);
  const toggleLyrics = (e) => {
    e?.stopPropagation?.();
    setTrayOpen(false);
    if (isDesktop && !isExpanded) {
      setShowLyrics((v) => !v);
      return;
    }
    openNowPlaying('lyrics');
  };
  const lyricsSeek = (t) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = t;
    clock.set(t);
  };
  const lyricsTogglePlay = () => {
    const media = audioRef.current;
    if (!media) return;
    if (media.paused) media.play().catch(console.error);
    else media.pause();
  };

  // Shared modal block — rendered in BOTH branches below. Its layer sits above
  // Now Playing, so wizards and sheets opened from it appear on top.
  const modalsAndPanels = (
    <div className="unp-layer unp-layer--modals">
      {pocketLockEnabled && currentMedia && (
        <WithClock clock={clock}>
          {(t) => (
            <PocketLockOverlay
              currentMedia={currentMedia}
              currentTime={t}
              duration={duration}
              isPlaying={isPlaying}
              onUnlock={handlePocketLockUnlock}
              formatTime={formatTime}
            />
          )}
        </WithClock>
      )}
      <SleepTimerSheet open={showSleep} onClose={() => setShowSleep(false)} />
      <PlaylistWizard open={showPlaylistWizard} onClose={() => setShowPlaylistWizard(false)} selectedTrack={currentMedia} />
      <PlaylistManager open={showPlaylistManager} onClose={closePlaylistManager} />
      <VotingWizard
        show={showVoteWizard}
        onClose={() => {
          setShowVoteWizard(false);
          setSpecificVoteData(null);
        }}
        onVoteSuccess={() => setShowVoteWizard(false)}
        nominee={specificVoteData?.nominee || voteNominee}
        userId={userId}
        filters={specificVoteData?.filters || { selectedType: 'song' }}
      />
      <DownloadModal
        isOpen={showDownloadModal}
        onClose={() => setShowDownloadModal(false)}
        song={currentMedia ? {
          id: currentMedia.id || currentMedia.songId,
          title: currentMedia.title || 'Untitled',
          artist: currentMedia.artist || 'Unknown Artist',
          artworkUrl: currentMedia.artwork,
          downloadUrl: currentMedia.url || currentMedia.fileUrl || currentMedia.mediaUrl,
          downloadPolicy: currentMedia.downloadPolicy || 'free',
          downloadPrice: currentMedia.downloadPrice || null,
          fileName: `${currentMedia.artist || 'Artist'} - ${currentMedia.title || 'Track'}.mp3`,
        } : {}}
      />
      {showPocketLockIntro && (
    <div className="pocket-lock-intro-backdrop" onClick={handleDismissPocketLockIntro}>
      <div
        className="pocket-lock-intro-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pocket-lock-intro-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pocket-lock-intro-orb">
          <Lock size={26} />
        </div>

        <div className="pocket-lock-intro-copy">
          <span className="pocket-lock-intro-kicker">Pocket protection</span>

          <h2 id="pocket-lock-intro-title">
            Lock your screen while Unis keeps playing.
          </h2>

          <p>
            Pocket Lock helps prevent accidental taps when your phone is in your pocket.
            Your music keeps playing, but the app stays protected until you unlock it.
          </p>
        </div>

        <div className="pocket-lock-intro-preview" aria-hidden="true">
          <div className="pocket-lock-preview-phone">
            <div className="pocket-lock-preview-art">
              {currentMedia?.artwork && (
                <img src={currentMedia.artwork} alt="" />
              )}
            </div>
            <div className="pocket-lock-preview-lines">
              <span />
              <span />
            </div>
            <div className="pocket-lock-preview-pill" />
          </div>
        </div>

        <div className="pocket-lock-intro-actions">
          <button
            type="button"
            className="pocket-lock-intro-primary"
            onClick={handleUsePocketLock}
          >
            Use Pocket Lock
          </button>

          <button
            type="button"
            className="pocket-lock-intro-secondary"
            onClick={handleCreatePatternLater}
          >
            Create Pattern
          </button>

          <button
            type="button"
            className="pocket-lock-intro-ghost"
            onClick={handleDismissPocketLockIntro}
          >
            Not Now
          </button>
        </div>
      </div>
    </div>
  )}
      {/* ★ comments: slide-up sheet reusing the songPage CommentSection */}
      {showComments && currentMedia && (
        <div
          className="player-comments-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Comments"
        >
          <div className="player-comments-sheet__head">
            <span className="player-comments-sheet__title">
              <MessageCircle size={15} aria-hidden="true" /> Comments
            </span>
            <button
              type="button"
              className="player-comments-sheet__close"
              onClick={() => setShowComments(false)}
              aria-label="Close comments"
            >
              <X size={16} />
            </button>
          </div>
          <div className="player-comments-sheet__body">
            <CommentSection
              songId={currentMedia.id || currentMedia.songId}
              userId={userId}
              songArtistId={currentMedia.artistId}
            />
          </div>
        </div>
      )}
      <AuthGateSheet {...gateProps} />
    </div>
  );

  // No song playing yet → render ONLY the modals (so sidebar/etc. can open them)
  if (!currentMedia) {
    return modalsAndPanels;
  }

  const title = currentMedia.title || 'Untitled';
  const artist = currentMedia.artist || currentMedia.artistName || 'Unknown Artist';
  const artUrl = artSrc || '/assets/placeholder.jpg';
  const jurisdiction = jurisdictionNameOf(currentMedia);
  const origin = currentMedia.origin;
  const fromPlaylist = origin?.type === 'playlist' && origin.name;
  // Under the logo: where the music is coming from, when we know it.
  const fromCaption = fromPlaylist ? `Playing from ${origin.name}` : jurisdiction;
  const queueCount = queue.length;
  const playLabel = isBuffering ? 'Loading' : isPlaying ? 'Pause' : 'Play';

  const paletteVars = {
    '--unp-glow': palette.glow,
    '--unp-deep': palette.deep,
    '--unp-rest-1': palette.rest1,
    '--unp-rest-2': palette.rest2,
    '--unp-glass': palette.glass,
    '--unp-art': `url("${artUrl}")`,
    // ★ --unp-progress is set on the bars themselves (PlayerClock.jsx), not
    //   here: changing it on the root restyled the whole player every tick.
  };

  const voteIcon = <Vote size={19} aria-hidden="true" />;

  // Scrubbing: the time under the finger, and where its bubble sits (kept
  // off the player's edges).
  const scrubEdge = compact ? 22 : 12;
  const scrubBubbleLeft = scrub ? Math.max(scrubEdge, Math.min(100 - scrubEdge, scrub.pct)) : 0;

  // ── Phones / tablets: the mini player ──
  const mini = (
    <div
      className={[
        'unp-mini',
        compact ? `is-compact at-${miniSpot}` : '',
        miniDrag ? 'is-dragging' : '',
        miniSnapping ? 'is-snapping' : '',
      ].filter(Boolean).join(' ')}
      role="region"
      aria-label="Player"
      style={miniDrag ? miniDragStyle(miniDrag) : undefined}
      onPointerDown={onMiniDragDown}
      onPointerMove={onMiniDragMove}
      onPointerUp={onMiniDragEnd}
      onPointerCancel={onMiniDragEnd}
    >
      <div className="unp-surface__tint" aria-hidden="true" />
      <div className="unp-mini__row">
        <button
          ref={miniOpenRef}
          type="button"
          className="unp-mini__open"
          onPointerDown={onMiniPointerDown}
          onPointerUp={onMiniPointerUp}
          onClick={onMiniClick}
          aria-label={compact ? `Make the player full size: ${title} by ${artist}` : `Open Now Playing: ${title} by ${artist}`}
        >
          <span className="unp-mini__art">
            <img src={artUrl} alt="" />
            {isVideo && <VideoMark />}
          </span>
          <span className="unp-mini__text">
            <span className="unp-mini__title">{title}</span>
            <span className="unp-mini__artist">{artist}</span>
          </span>
        </button>
        {!compact && (
          <button
            ref={trayToggleRef}
            type="button"
            className={`unp-mini__btn unp-mini__more ${trayOpen ? 'is-open' : ''}`}
            onClick={toggleTray}
            aria-expanded={trayOpen}
            aria-controls="unp-tray"
            aria-label={trayOpen ? 'Close song actions' : 'Song actions: vote, like, add and more'}
          >
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className={`unp-mini__btn unp-mini__arrow ${compact ? 'is-flipped' : ''}`}
          onClick={handleSizeToggle}
          aria-label={compact ? 'Make the player full size' : 'Shrink the player'}
        >
          <ChevronDown size={22} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="unp-mini__btn unp-mini__queue"
          onClick={miniAction(() => openNowPlaying('queue'))}
          aria-label={`Queue${queueCount ? `, ${queueCount} songs` : ''}`}
        >
          <ListMusic size={21} aria-hidden="true" />
          {queueCount > 0 && <span className="unp-badge">{queueCount}</span>}
        </button>
        <button
          type="button"
          className="unp-mini__btn unp-mini__play"
          onClick={miniAction(handlePlayPause)}
          aria-label={playLabel}
        >
          {isBuffering ? <Spinner /> : <PlayPauseGlyph playing={isPlaying} />}
        </button>
      </div>
      <MiniScrub
        clock={clock}
        duration={duration}
        scrub={scrub}
        bubbleLeft={scrubBubbleLeft}
        onPointerDown={onScrubDown}
        onPointerMove={onScrubMove}
        onPointerUp={onScrubEnd}
        onKeyDown={onScrubKey}
      />
    </div>
  );

  // One-time notice above the mini player: auto-shrink on, then off.
  const sizeNotice = sizeHint && !trayOpen && (
    <div className={`unp-hint is-${sizeHint}`} role="status">
      <span className="unp-hint__dot" aria-hidden="true" />
      <span className="unp-hint__text">
        {sizeHint === 'on'
          ? 'Auto-shrink is on: scrolling down shrinks the player until you change its size by hand once.'
          : 'Auto-shrink is off for good: the player now changes size only when you tap the arrow.'}
      </span>
      <button type="button" className="unp-hint__close" onClick={() => setSizeHint(null)} aria-label="Dismiss">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );

  // ── Phones / tablets: the song actions tray (opened by ⋯) ──
  const tray = (
    <div
      id="unp-tray"
      ref={trayRef}
      className={`unp-tray ${trayOpen ? 'is-open' : ''}`}
      role="dialog"
      aria-label="Song actions"
      aria-hidden={!trayOpen}
      inert={!trayOpen}
    >
      <div className="unp-blend" aria-hidden="true"><span className="unp-blend__art" /><span className="unp-blend__scrim" /></div>
      <div className="unp-tray__body">
        <div className="unp-tray__head">
          <span className="unp-tray__kicker">Song actions</span>
          <span className="unp-tray__status">{queueCount > 0 ? `${queueCount} in queue` : 'Live session'}</span>
        </div>
        <div className="unp-tray__vote-row">
          <button type="button" className="unp-vote" onClick={handleVoteClick}>
            {voteIcon}<span>Vote for this song</span>
          </button>
          <button
            type="button"
            className={`unp-tray__like ${isLiked ? 'is-on' : ''}`}
            onClick={handleLike}
            aria-pressed={isLiked}
            aria-label={isLiked ? 'Liked, tap to unlike' : 'Like this song'}
          >
            <Heart size={20} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        </div>
        <div className="unp-tray__grid">
          <button type="button" className="unp-tile" onClick={handleAddToPlaylist}>Add</button>
          {!isVideo ? (
            <button type="button" className="unp-tile" onClick={toggleLyrics}>Lyrics</button>
          ) : (
            <button type="button" className="unp-tile" onClick={handleOpenComments}>Comments</button>
          )}
          <button type="button" className={`unp-tile ${sleepActive ? 'is-on' : ''}`} onClick={openSleep} aria-pressed={sleepActive}>
            Sleep
          </button>
          <button
            type="button"
            className={`unp-tile ${trayMore ? 'is-open' : ''}`}
            onClick={() => setTrayMore((v) => !v)}
            aria-expanded={trayMore}
            aria-controls="unp-tray-more"
          >
            {trayMore ? 'Less' : 'More…'}
          </button>
        </div>
        {trayMore && (
          <div id="unp-tray-more" className="unp-tray__grid">
            <button type="button" className="unp-tile" onClick={handleDownload}>Download</button>
            {!isVideo && (
              <button type="button" className="unp-tile" onClick={handleOpenComments}>Comments</button>
            )}
            <button
              type="button"
              className={`unp-tile ${pocketLockEnabled ? 'is-on' : ''}`}
              onClick={handlePocketLockToggle}
              aria-pressed={pocketLockEnabled}
            >
              Lock
            </button>
            <button type="button" className="unp-tile" onClick={openPlaybackSettings}>Playback</button>
          </div>
        )}
      </div>
    </div>
  );

  // ── Computers: the dock ──
  const dock = (
    <div className="unp-dock" role="region" aria-label="Player">
      <div className="unp-surface__tint" aria-hidden="true" />
      <div className="unp-dock__row">
        <div className="unp-dock__left">
          <button type="button" className="unp-dock__art" onClick={() => openNowPlaying('main')} aria-label={`Open Now Playing: ${title}`}>
            <img src={artUrl} alt="" />
            {isVideo && <VideoMark />}
          </button>
          <div className="unp-dock__text">
            <button type="button" className="unp-link unp-dock__title" onClick={handleNavigateToSong}>{title}</button>
            <span className="unp-dock__sub">
              <button type="button" className="unp-link" onClick={handleNavigateToArtist}>{artist}</button>
              {jurisdiction && <> · <em className="unp-serif">{jurisdiction}</em></>}
            </span>
          </div>
          <button
            type="button"
            className={`unp-icon unp-like ${isLiked ? 'is-on' : ''}`}
            onClick={handleLike}
            aria-pressed={isLiked}
            aria-label={isLiked ? 'Unlike this song' : 'Like this song'}
          >
            <Heart size={19} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        </div>

        <div className="unp-dock__center">
          <span className="unp-time"><ClockText clock={clock} /></span>
          <button type="button" className="unp-vote unp-vote--sm" onClick={handleVoteClick}>
            <Vote size={16} aria-hidden="true" /><span>Vote</span>
          </button>
          <button type="button" className="unp-icon unp-skip" onClick={handlePrev} aria-label="Previous"><PrevIcon /></button>
          <button type="button" className="unp-play unp-play--md" onClick={handlePlayPause} aria-label={playLabel}>
            {isBuffering ? <Spinner /> : <PlayPauseGlyph playing={isPlaying} dark />}
          </button>
          <button type="button" className="unp-icon unp-skip" onClick={handleNext} aria-label="Next"><NextIcon /></button>
          <button type="button" className="unp-icon" onClick={handleAddToPlaylist} aria-label="Add to playlist or queue"><PlusIcon size={19} /></button>
          <span className="unp-time">{formatTime(duration)}</span>
        </div>

        <div className="unp-dock__right">
          {!isVideo && (
            <button
              type="button"
              className={`unp-icon ${showLyrics ? 'is-on' : ''}`}
              onClick={toggleLyrics}
              aria-label="Lyrics"
              aria-pressed={showLyrics}
            >
              <Mic2 size={18} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className={`unp-icon ${isExpanded && npMode === 'queue' ? 'is-on' : ''}`}
            onClick={() => openNowPlaying('queue')}
            aria-label={`Queue${queueCount ? `, ${queueCount} songs` : ''}`}
            aria-pressed={isExpanded && npMode === 'queue'}
          >
            <ListMusic size={19} aria-hidden="true" />
            {queueCount > 0 && <span className="unp-badge">{queueCount}</span>}
          </button>
          <button type="button" className="unp-icon" onClick={handleDownload} aria-label="Download"><DownloadIcon size={18} /></button>
          <button
            type="button"
            className={`unp-icon ${sleepActive ? 'is-on' : ''}`}
            onClick={openSleep}
            aria-label={sleepActive ? 'Sleep timer on' : 'Sleep timer'}
            aria-pressed={sleepActive}
          >
            <Moon size={18} fill={sleepActive ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="unp-icon"
            onClick={() => setVolume(volume === 0 ? 0.7 : 0)}
            aria-label={volume === 0 ? 'Unmute' : 'Mute'}
          >
            <VolumeIcon level={volume} />
          </button>
          <input
            type="range"
            className="unp-range unp-volume"
            min="0"
            max="100"
            step="1"
            value={Math.round(volume * 100)}
            onChange={handleVolumeChange}
            aria-label="Volume"
            style={{ '--p': `${volume * 100}%` }}
          />
          <button type="button" className="unp-icon" onClick={() => openNowPlaying('main')} aria-label="Open full-screen player">
            <Maximize2 size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
      <SeekRange clock={clock} duration={duration} className="unp-range unp-range--theme unp-dock__seek" onSeek={handleSeek} />
    </div>
  );

  // ── Now Playing (★ Dec 2026 redesign) ──
  const upNextCount = Math.max(0, qLen - qIdx - 1);
  const commentCount = songComments.count;
  const rooms = [
    !isVideo && { id: 'lyrics', label: 'Lyrics', icon: <Mic2 size={18} aria-hidden="true" /> },
    { id: 'queue', label: upNextCount > 0 ? `Up next · ${upNextCount}` : 'Up next', icon: <ListMusic size={18} aria-hidden="true" /> },
    { id: 'comments', label: commentCount ? `Comments · ${compactCount(commentCount)}` : 'Comments', icon: <MessageCircle size={18} aria-hidden="true" /> },
  ].filter(Boolean);
  const panelTab = isVideo && deskTab === 'lyrics' ? 'queue' : deskTab;
  const activeRoom = isDesktop ? panelTab : npMode;
  const artOf = (m) => (m ? m.artwork || m.artworkUrl || null : null);
  const prevArt = artOf(prevItem);
  const nextArt = artOf(nextItem);
  const repeatLabel = repeatMode === 'one' ? 'Repeat: this song' : repeatMode === 'all' ? 'Repeat: the queue' : 'Repeat: off';

  const roomTabs = (
    <nav className="unp-np__tabs" aria-label="Now Playing views">
      {rooms.map((r) => (
        <button
          key={r.id}
          type="button"
          className={`unp-np__tab ${activeRoom === r.id ? 'is-on' : ''}`}
          aria-pressed={activeRoom === r.id}
          onClick={() => openRoom(r.id)}
        >
          {r.icon}<span>{r.label}</span>
        </button>
      ))}
    </nav>
  );

  const renderRoom = (room) => {
    if (room === 'lyrics' && !isVideo) {
      return (
        <div className="unp-np__lyrics">
          <WithClock clock={clock}>
            {(t) => (
              <LyricsView
                embedded
                media={currentMedia}
                mediaRef={audioRef}
                isPlaying={isPlaying}
                currentTime={t}
                duration={duration}
                onTogglePlay={lyricsTogglePlay}
                onPrev={() => prev()}
                onNext={() => next()}
                onSeek={lyricsSeek}
                onClose={() => setNpMode('main')}
              />
            )}
          </WithClock>
        </div>
      );
    }
    if (room === 'comments') {
      return (
        <div className="unp-np__comments">
          <CommentSection
            embedded
            {...(isVideo ? { videoId: songIdNow } : { songId: songIdNow })}
            userId={userId}
            songArtistId={currentMedia.artistId}
            momentsOn={moments && !isVideo}
            getMomentTime={() => clock.get()}
            onSeekMoment={(sec) => seekTo(sec)}
            onPosted={songComments.reload}
          />
        </div>
      );
    }
    return (
      <div className="unp-np__queue">
        <QueuePanel
          embedded
          hideModes
          open={isExpanded}
          onClose={closeNowPlaying}
          isLiked={isLiked}
          onToggleLike={handleLike}
        />
      </div>
    );
  };

  const likeButton = (size) => (
    <button
      type="button"
      className={`unp-np__like ${isLiked ? 'is-on' : ''}`}
      onClick={handleLike}
      aria-pressed={isLiked}
      aria-label={isLiked ? `Unlike this song, ${likeCount} likes` : `Like this song, ${likeCount} likes`}
    >
      <Heart size={size} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
      {size > 24 && <span>{compactCount(likeCount)}</span>}
    </button>
  );

  // Under the cover: the Unis Mix line during a mix; else a Moment when the
  // song reaches one; else the line being sung (phones) or, the first time,
  // the swipe hint. Always the same height, so nothing below it moves.
  const lyricLineEl = !isVideo && lyricLine && !isDesktop ? (
    <NowPlayingLyricLine media={currentMedia} mediaRef={audioRef} live={isExpanded} onOpen={() => openRoom('lyrics')} />
  ) : null;
  const hintEl = swipeHint && !isDesktop && (prevItem || nextItem) ? (
    <span className="unp-np__hint">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M8 12h8M5 9l-3 3 3 3M19 9l3 3-3 3" /></svg>
      Swipe the cover to change songs
    </span>
  ) : null;
  const lineSlot = mixShowingNow && !isVideo ? (
    <MixLine onOpen={() => setMixSheet(true)} />
  ) : (
    <MomentSlot clock={clock} moments={momentList} onOpen={() => openRoom('comments')}>
      {hintEl || lyricLineEl}
    </MomentSlot>
  );

  const actionRow = (
    <div className="unp-np__actions">
      <button type="button" className="unp-np__vote" onClick={handleVoteClick}>
        <Vote size={20} aria-hidden="true" /><span>Vote for this song</span>
      </button>
      <button type="button" className="unp-np__share" onClick={handleShare} aria-label="Share this song">
        <Share size={21} aria-hidden="true" />
      </button>
    </div>
  );

  const shuffleBtn = (
    <button
      type="button"
      className={`unp-np__mode ${isShuffled ? 'is-on' : ''}`}
      onClick={toggleShuffle}
      disabled={qLen < 2}
      aria-pressed={isShuffled}
      aria-label="Shuffle"
    >
      <Shuffle size={22} aria-hidden="true" />
    </button>
  );
  const repeatBtn = (
    <button type="button" className={`unp-np__mode ${repeatMode !== 'off' ? 'is-on' : ''}`} onClick={cycleRepeat} aria-label={repeatLabel}>
      {repeatMode === 'one' ? <Repeat1 size={22} aria-hidden="true" /> : <Repeat size={22} aria-hidden="true" />}
    </button>
  );
  const coreTransport = (
    <>
      <button type="button" className="unp-np__skip" onClick={handlePrev} aria-label="Previous"><PrevIcon /></button>
      <button type="button" className="unp-play unp-play--xl" onClick={handlePlayPause} aria-label={playLabel}>
        {isBuffering ? <Spinner /> : <PlayPauseGlyph playing={isPlaying} dark />}
      </button>
      <button type="button" className="unp-np__skip" onClick={handleNext} aria-label="Next"><NextIcon /></button>
    </>
  );

  const wave = (
    <NowPlayingWave
      clock={clock}
      duration={duration}
      songId={isVideo ? null : songIdNow}
      onSeek={seekTo}
      moments={momentList}
      onMoment={(m) => seekTo(m.at)}
    />
  );

  const coverSection = (
    <section className="unp-np__main" aria-label="Now playing">
      {/* The stage stays mounted in every room: it may hold the video element. */}
      <div className="unp-np__stage" {...(isDesktop ? {} : stageGestures)}>
        {isVideo ? (
          <video ref={audioRef} crossOrigin="anonymous" playsInline className="unp-np__video">
            <source src={currentMedia.url} type="video/mp4" />
          </video>
        ) : (
          <div
            className={`unp-np__strip ${swipe.anim ? 'is-settling' : ''}`}
            style={{ '--np-swipe': `${swipe.dx}px` }}
            onTransitionEnd={() => { if (swipe.anim && swipe.dx === 0) setSwipe({ dx: 0, anim: false }); }}
          >
            <div className="unp-np__slot" aria-hidden="true">
              {prevArt && <img className="unp-np__peek" src={prevArt} alt="" draggable={false} />}
            </div>
            <div className="unp-np__cover">
              {/* ★ Pulse: the halo and the cover breathe on the kick (utils/lightPulse.js). */}
              <span className="unp-np__halo" data-pulse aria-hidden="true" />
              <img ref={artRef} className="unp-np__art" src={artUrl} alt={`Artwork for ${title}`} data-pulse draggable={false} />
              {motionLive && isDesktop && (
                <span className="unp-np__motion-card" aria-hidden="true">
                  <MotionCover songId={motionSongId} active={isPlaying} onShow={setMotionShown} />
                </span>
              )}
              <MixArtFade />
            </div>
            <div className="unp-np__slot" aria-hidden="true">
              {nextArt && <img className="unp-np__peek" src={nextArt} alt="" draggable={false} />}
            </div>
          </div>
        )}
      </div>

      <div className="unp-np__line">{lineSlot}</div>

      <div className="unp-np__meta">
        <div className="unp-np__names">
          <button type="button" className="unp-link unp-np__title" onClick={handleNavigateToSong}>{title}</button>
          <span className="unp-np__artist">
            <button type="button" className="unp-link" onClick={handleNavigateToArtist}>{artist}</button>
            {jurisdiction && <> · <em className="unp-serif">{jurisdiction}</em></>}
          </span>
          <MixFromLine />
        </div>
        {likeButton(26)}
      </div>

      {isDesktop && actionRow}
    </section>
  );

  const npRoot = [
    'unp-np',
    isDesktop ? 'unp-np--desk' : npMode === 'main' ? 'unp-np--main' : `unp-np--room unp-np--${npMode}`,
    isExpanded ? 'is-open' : '',
    motionShown && motionLive ? 'has-motion' : '',
    lean ? 'is-lean' : '',
    momentList ? 'has-moments' : '',
    pull.dy > 0 ? 'is-pulling' : '',
  ].filter(Boolean).join(' ');

  const nowPlaying = (
    <div
      ref={npRootRef}
      className={npRoot}
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
      aria-hidden={!isExpanded}
      inert={!isExpanded}
      style={pull.dy > 0 || pull.anim ? { transform: `translateY(${pull.dy}px)`, transition: pull.anim ? 'transform 0.35s cubic-bezier(0.2, 0.9, 0.25, 1)' : 'none' } : undefined}
      onTransitionEnd={(e) => { if (e.target === e.currentTarget && pull.anim) setPull({ dy: 0, anim: false }); }}
      onPointerDownCapture={wakeNp}
      onWheelCapture={wakeNp}
      onFocusCapture={wakeNp}
    >
      <div className="unp-np__ambient" aria-hidden="true"><span className="unp-np__blob" data-pulse /></div>
      {motionLive && !isDesktop && (
        <div className="unp-np__motion" aria-hidden="true">
          <MotionCover songId={motionSongId} active={isPlaying} onShow={setMotionShown} />
        </div>
      )}
      <div className="unp-np__scrim" aria-hidden="true" />

      <div className="unp-np__frame">
        <header className="unp-np__top" {...(isDesktop ? {} : pullGestures)}>
          <button ref={npCloseRef} type="button" className="unp-icon unp-icon--lg unp-np__close" onClick={closeNowPlaying} aria-label="Close Now Playing">
            <ChevronDown size={26} aria-hidden="true" />
          </button>
          <div className="unp-np__brand">
            {/* The wordmark at 20px letters, the same size as the header's. */}
            <span className="unp-np__logo">
              <UnisWordmark height={20} />
            </span>
            {fromCaption && <span className="unp-np__caption">{fromCaption}</span>}
          </div>
          <div className="unp-np__top-end">
            {motionCover.motion && !motionCover.systemOff && (
              <button
                type="button"
                className={`unp-icon unp-icon--lg unp-np__motion-btn ${motionCover.setting ? 'is-on' : ''}`}
                onClick={toggleMotionCovers}
                aria-label="Motion cover"
                aria-pressed={motionCover.setting}
                title={motionCover.setting ? 'Turn motion covers off' : 'Turn motion covers on'}
              >
                <MotionIcon off={!motionCover.setting} />
              </button>
            )}
            <button
              type="button"
              className={`unp-icon unp-icon--lg unp-np__morebtn ${sleepActive ? 'has-dot' : ''}`}
              onClick={() => setNpMore(true)}
              aria-label={sleepActive ? 'More options (sleep timer on)' : 'More options'}
              aria-haspopup="dialog"
              aria-expanded={npMore}
            >
              <MoreHorizontal size={24} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="unp-np__body">
          {coverSection}

          {isDesktop ? (
            <section className="unp-np__panel" aria-label="Lyrics, up next and comments">
              <div className="unp-np__paneltabs">{roomTabs}</div>
              <div className="unp-np__panelbody" key={panelTab}>{renderRoom(panelTab)}</div>
            </section>
          ) : npMode !== 'main' && (
            <section className="unp-np__room" aria-label={rooms.find((r) => r.id === npMode)?.label || 'Now Playing'}>
              <div className="unp-np__roomhead" {...pullGestures}>
                <button type="button" className="unp-np__roomart" onClick={() => setNpMode('main')} aria-label="Back to the cover">
                  <img src={artUrl} alt="" />
                </button>
                <div className="unp-np__roomtext">
                  <button type="button" className="unp-link unp-np__roomtitle" onClick={handleNavigateToSong}>{title}</button>
                  <span className="unp-np__roomartist">
                    <button type="button" className="unp-link" onClick={handleNavigateToArtist}>{artist}</button>
                    {jurisdiction && <> · <em className="unp-serif">{jurisdiction}</em></>}
                  </span>
                </div>
                {likeButton(22)}
              </div>
              <div className="unp-np__roombody" key={npMode}>{renderRoom(npMode)}</div>
            </section>
          )}
        </div>

        {isDesktop ? (
          <div className="unp-np__deck unp-np__deck--desk">
            {wave}
            <div className="unp-np__deckrow">
              <div className="unp-np__deckside">
                {shuffleBtn}
                {repeatBtn}
                <span className="unp-np__keys">Space pause · L lyrics · Q up next · ← → seek</span>
              </div>
              <div className="unp-np__transport">{coreTransport}</div>
              <div className="unp-np__deckside unp-np__deckside--end">
                <SleepChip className="unp-np__sleep" />
                <button type="button" className={`unp-np__mode ${sleepActive ? 'is-on' : ''}`} onClick={openSleep} aria-label="Sleep timer">
                  <Moon size={20} fill={sleepActive ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
                <label className="unp-np__vol">
                  <VolumeIcon level={volume} />
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(volume * 100)}
                    onChange={handleVolumeChange}
                    aria-label="Volume"
                    style={{ '--unp-progress': `${Math.round(volume * 100)}%` }}
                  />
                </label>
              </div>
            </div>
          </div>
        ) : (
          <div className="unp-np__deck">
            {wave}
            <div className="unp-np__transport">
              {shuffleBtn}
              {coreTransport}
              {repeatBtn}
            </div>
            {actionRow}
            {roomTabs}
          </div>
        )}
      </div>

      {lean && <ProgressLine clock={clock} duration={duration} />}

      {mixSheet && (
        <div className="unp-more">
          <button type="button" className="unp-more__backdrop" onClick={() => setMixSheet(false)} aria-label="Close Unis Mix" />
          <div className="unp-more__sheet unp-mixsheet" role="dialog" aria-label="Unis Mix">
            <NowPlayingMix onOpenSettings={openPlaybackSettings} live={isExpanded} />
          </div>
        </div>
      )}

      {npMore && (
        <div className="unp-more">
          <button type="button" className="unp-more__backdrop" onClick={() => setNpMore(false)} aria-label="Close options" />
          {/* ★ The card wears the listener's theme colour. */}
          <div className="unp-more__sheet unp-more__sheet--theme" role="dialog" aria-label="More options">
            <div className="unp-more__head">
              <img src={artUrl} alt="" />
              <div>
                <strong>{title}</strong>
                <span>{artist}</span>
              </div>
            </div>
            <div className="unp-more__list">
              <button type="button" className="unp-more__row" onClick={handleAddToPlaylist}>
                <PlusIcon size={21} /><span>Add to playlist</span>
              </button>
              <button type="button" className="unp-more__row" onClick={handleDownload}>
                <DownloadIcon size={20} /><span>Download</span>
              </button>
              <button type="button" className="unp-more__row" onClick={handleNavigateToSong}>
                <Disc3 size={21} aria-hidden="true" /><span>Go to song page</span>
              </button>
              <button type="button" className="unp-more__row" onClick={handleNavigateToArtist}>
                <UserRound size={21} aria-hidden="true" /><span>Go to artist page</span>
              </button>
              <button type="button" className={`unp-more__row ${sleepActive ? 'is-on' : ''}`} onClick={openSleep} aria-pressed={sleepActive}>
                <Moon size={21} fill={sleepActive ? 'currentColor' : 'none'} aria-hidden="true" /><span>{sleepActive ? 'Sleep timer · on' : 'Sleep timer'}</span>
              </button>
              <button type="button" className={`unp-more__row ${pocketLockEnabled ? 'is-on' : ''}`} onClick={handlePocketLockToggle} aria-pressed={pocketLockEnabled}>
                <Lock size={21} aria-hidden="true" /><span>{pocketLockEnabled ? 'Pocket Lock on' : 'Pocket Lock'}</span>
              </button>
            </div>
            {sleepActive && <SleepChip className="unp-more__sleep" />}
            <div className="unp-more__switches">
              {!isVideo && (
                <div className="unp-more__switch">
                  <label className="unp-more__switch-text" htmlFor="unp-sw-line">
                    <strong>Lyrics under the cover</strong>
                    <span>The line being sung, under the cover.</span>
                  </label>
                  <button id="unp-sw-line" type="button" role="switch" className="unp-more__toggle" aria-checked={lyricLine} onClick={toggleLyricLine} />
                </div>
              )}
              <div className="unp-more__switch">
                <label className="unp-more__switch-text" htmlFor="unp-sw-motion">
                  <strong>Motion covers</strong>
                  <span>{motionCover.systemOff ? 'Off while your device asks for less motion.' : 'Moving art, when the artist adds it.'}</span>
                </label>
                <button
                  id="unp-sw-motion"
                  type="button"
                  role="switch"
                  className="unp-more__toggle"
                  aria-checked={!!motionCover.setting && !motionCover.systemOff}
                  disabled={motionCover.systemOff}
                  onClick={toggleMotionCovers}
                />
              </div>
              {!isVideo && (
                <div className="unp-more__switch">
                  <label className="unp-more__switch-text" htmlFor="unp-sw-moments">
                    <strong>Moments</strong>
                    <span>Comments pinned to the second they were written. They show on the waveform and under the cover.</span>
                  </label>
                  <button id="unp-sw-moments" type="button" role="switch" className="unp-more__toggle" aria-checked={moments} onClick={toggleMoments} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // Song is playing → render the player + modals
  const rootClass = [
    'player',
    'unp',
    isExpanded ? 'expanded' : '',
    glass ? 'is-glass' : '',
    isPlaying ? 'is-playing' : 'is-paused',
    trayOpen ? 'is-tray-open' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={rootClass} style={paletteVars}>
      {!isVideo && (
        <audio ref={audioRef} crossOrigin="anonymous" className="hidden-media" style={{ display: 'none' }}>
          <source src={currentMedia.url} type="audio/mpeg" />
        </audio>
      )}

      {showLyrics && isDesktop && !isExpanded && !isVideo && (
        <div className="unp-layer unp-layer--lyrics">
          <WithClock clock={clock}>
            {(t) => (
              <LyricsView
                media={currentMedia}
                mediaRef={audioRef}
                isPlaying={isPlaying}
                currentTime={t}
                duration={duration}
                full={false}
                onTogglePlay={lyricsTogglePlay}
                onPrev={() => prev()}
                onNext={() => next()}
                onSeek={lyricsSeek}
                onClose={closeLyrics}
              />
            )}
          </WithClock>
        </div>
      )}

      {isDesktop ? dock : mini}
      {!isDesktop && miniDrag && (
        <div className="unp-spots" aria-hidden="true">
          {MINI_SPOTS.map((k) => (
            <span key={k} className={`unp-spot at-${k} ${nearestMiniSpot(miniDrag.x, miniDrag.y) === k ? 'is-near' : ''}`} />
          ))}
        </div>
      )}
      {!isDesktop && tray}
      {!isDesktop && !isExpanded && sizeNotice}
      {nowPlaying}

      {/* --- WIZARDS & PANELS --- */}
      {modalsAndPanels}
    </div>
  );
};

export default Player;

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useDragControls } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { apiCall } from './components/axiosInstance';
import { useReward, formatScore } from './context/RewardContext';
import { useAuth } from './context/AuthContext';
import { useFeedback } from './context/FeedbackContext';
import { drawVoteCard, voteCardBlob, voteCardFileName } from './utils/voteCard'; // ★ share image
import { GENRE_IDS, GENRE_NAMES, JURISDICTION_IDS, INTERVAL_IDS } from './utils/idMappings';
// Points + interval list come from the help center's shared constants, so the
// wizard and the help page can never quote different numbers (helpContent
// rule #2). VOTE_POINTS mirrors ScoreUpdateService.onVote on the backend.
import { VOTE_POINTS, INTERVAL_WEIGHTS } from './data/helpContent';
import { buildUrl } from './utils/buildUrl';
import { PERIODS, periodOf, normalizeBallot } from './utils/ballot';
import { normalizeBoard } from './utils/standings';
import useArtworkPalette from './hooks/useArtworkPalette';
import useModalA11y from './hooks/useModalA11y';
import HoldToVote from './components/HoldToVote';
import PhoneVerificationModal from './phoneVerificationModal';
// The app's standard "no artwork" image — the song and artist pages use the
// same one, so a nominee with no photo looks the same here as everywhere else.
import fallbackArtwork from './assets/theQuiet.jpg';
import './votingWizard.scss';

// The downloadable vote card still draws the old logo picture files until
// the share images are redone, so these imports stay for now.
import logoblue from './assets/unisLogoThree.svg';
import logoorange from './assets/logo-orange.png';
import logored from './assets/logo-red.png';
import logogreen from './assets/logo-green.png';
import logopurple from './assets/logo-purple.png';
import logoyellow from './assets/logo-gold.png';
import logodianna from './assets/logo-dianna.png';
import { nameOf } from './utils/displayName';

const LOGO_MAP = {
  blue: logoblue,
  orange: logoorange,
  red: logored,
  green: logogreen,
  purple: logopurple,
  yellow: logoyellow,
  dianna: logodianna,
};

// -------------------------------------------------------------------------
// Artwork.
//
// WHY THE IMAGE ONLY "SOMETIMES" APPEARED — three separate causes:
//   1. The artist page opened the wizard with NO image field at all, so artist
//      votes from /artist/:id never had a picture.
//   2. Every value was run through buildUrl, which prefixes relative paths with
//      the API origin. The app's own bundled placeholder ("/assets/theQuiet-…
//      .jpg", used by the song page when a song has no artwork) was rewritten
//      to the backend and 404'd — so the image vanished for exactly those songs.
//   3. Only the FIRST field found was ever tried. If it failed, nothing else was.
//
// Now: collect every candidate URL (nominee fields → fetched details → the
// standard placeholder), try them in order, and only render an image once one
// has actually loaded. The image always appears.
// -------------------------------------------------------------------------
const ARTWORK_KEYS = [
  'imageUrl',
  'artworkUrl',
  'photoUrl',
  'artwork',
  'image',
  'coverUrl',
  'cover',
  'thumbnailUrl',
  'pictureUrl',
];

const APP_BASE = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';

// Images the app ships itself (Vite assets, inlined data URIs, blob previews).
// These are already valid as-is and must never be sent through buildUrl.
function isAppAsset(url) {
  return (
    /^(data:|blob:)/i.test(url) ||
    url.startsWith(`${APP_BASE}assets/`) ||
    url.startsWith('/src/') ||
    url.startsWith('/@fs/') ||
    url.startsWith('/node_modules/')
  );
}

function toImageSrc(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;
  if (isAppAsset(value)) return value;
  // buildUrl handles the server's media: private R2 → public CDN, public URLs
  // pass through encoded, relative /uploads/ paths get the API origin.
  try {
    return buildUrl(value) || null;
  } catch {
    return value;
  }
}

function collectArtwork(obj, out) {
  if (!obj || typeof obj !== 'object') return;
  for (const k of ARTWORK_KEYS) {
    const src = toImageSrc(obj[k]);
    if (src && !out.includes(src)) out.push(src);
  }
}

function artworkCandidatesFor(n) {
  const out = [];
  if (!n) return out;
  collectArtwork(n, out);
  collectArtwork(n.song || n.track || n.artistProfile || n.user, out);
  return out;
}

// -------------------------------------------------------------------------
// Intervals — built from the help center's definition (INTERVAL_WEIGHTS) so
// every defined interval is offered. Midterm was missing before: opening the
// wizard from a Midterm leaderboard showed "Day" in the dropdown while the
// vote was actually sent as Midterm.
// -------------------------------------------------------------------------
const INTERVAL_ALIASES = {
  day: 'daily',
  week: 'weekly',
  month: 'monthly',
  quarter: 'quarterly',
  'semi-annual': 'midterm',
  year: 'annual',
  yearly: 'annual',
};

function normalizeInterval(value) {
  const k = String(value || '').toLowerCase();
  const key = INTERVAL_ALIASES[k] || k;
  return INTERVAL_IDS[key] ? key : 'daily';
}

// Interval → the noun the copy reads naturally with ("for the week").
const INTERVAL_NOUN = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
  quarterly: 'quarter',
  midterm: 'half-year',
  annual: 'year',
};

// The nominee's home jurisdiction UUID, from whatever shape the page passed.
function nomineeHomeJurisdictionId(n) {
  if (!n) return null;
  if (n.jurisdictionId) return n.jurisdictionId;
  if (n.jurisdiction && typeof n.jurisdiction === 'object' && n.jurisdiction.jurisdictionId) {
    return n.jurisdiction.jurisdictionId;
  }
  if (typeof n.jurisdiction === 'string') {
    const slug = n.jurisdiction.toLowerCase().trim().replace(/\s+/g, '-');
    return JURISDICTION_IDS[slug] || null;
  }
  return null;
}

const formatText = (str) =>
  str ? String(str).replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '';

const readThemePrimary = () => {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--unis-primary').trim();
    return v || '#163387';
  } catch {
    return '#163387';
  }
};

// ★ When a race's results come in, in words, on the race's own clock.
// closesAt (from /v1/awards/standings) is the instant the period ends — the
// local midnight after its last day — so a minute before it is that last day.
//   same day → "tonight at midnight", this week → "Sunday at midnight",
//   further out → "Dec 31 at midnight".
const RESULTS_FALLBACK = {
  daily: 'tonight at midnight',
  weekly: 'Sunday at midnight',
};
function closeLabel(closesAt, timeZone, intervalKey) {
  const fallback = RESULTS_FALLBACK[intervalKey] || `when the ${INTERVAL_NOUN[intervalKey] || 'period'} ends`;
  if (!closesAt) return fallback;
  try {
    const end = new Date(new Date(closesAt).getTime() - 60 * 1000);
    if (Number.isNaN(end.getTime())) return fallback;
    const opt = timeZone ? { timeZone } : {};
    const dayKey = (d) => d.toLocaleDateString('en-CA', opt);
    if (dayKey(end) === dayKey(new Date())) return 'tonight at midnight';
    const daysAway = (end.getTime() - Date.now()) / 86400000;
    if (daysAway < 6.5) return `${end.toLocaleDateString('en-US', { ...opt, weekday: 'long' })} at midnight`;
    return `${end.toLocaleDateString('en-US', { ...opt, month: 'short', day: 'numeric' })} at midnight`;
  } catch {
    return fallback;
  }
}

// --- ANIMATION -----------------------------------------------------------

const overlayVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.15, ease: 'easeIn' } },
};

const sheetVariants = {
  hidden: { y: 40, opacity: 0 },
  visible: { y: 0, opacity: 1, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } },
  exit: { y: 30, opacity: 0, transition: { duration: 0.18, ease: 'easeIn' } },
};

// "A, B and C"
const joinPlaces = (names) => {
  const list = names.filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
};

const ICON_PATHS = {
  phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  guest: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  area: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 7v4M12 13.5h.01',
  load: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4',
  duplicate: 'M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  error: 'M12 8v5M12 16.5h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
};

// --- COMPONENT ------------------------------------------------------------

const EMPTY_EXTRAS = { genreId: null, artwork: null, pending: false };

// A phone-sized screen: the sheet sits at the bottom and can be pulled down.
const isPhoneScreen = () => {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 767px)')?.matches;
  } catch {
    return false;
  }
};

// The vote sheet (Dec 2026 redesign: Scout, Sketch, Ship; Master Craftsmanship
// pass Dec 16 2026).
//
// One sheet: the nominee's cover runs across the top and fades into its own
// colours (the "poster", read with hooks/useArtworkPalette like the song page
// and the player), then the race, every place the vote counts, what each side
// gets, and one button you press and hold for a second. Then a full-screen
// "your vote is in" in the same colours, with when the results come in.
//
// Colour rule: the art's colours where the art is; everywhere else the user's
// theme colour, never a plain grey.
//
// Opened from the Vote tab (filters.fromBallot) the race is the one on
// screen. Opened anywhere else (song page, artist page, the player) the six
// races show as a grid, with the ones you've already used marked "Voted".
//
// Before anything is sent, problems get their own sheet, still under the
// nominee's poster: signed out, phone not verified, a nominee outside every
// race the voter is part of (refused: you vote where you live), or a race
// that couldn't load.
const VotingWizard = ({ show, onClose, onVoteSuccess, nominee, userId, filters }) => {
  const [currentFilters, setCurrentFilters] = useState({
    selectedGenre: 'rap',
    selectedType: 'artist',
    selectedInterval: 'daily',
  });
  const { setScoreTotal, displayedScore } = useReward();
  const { theme, user, isGuest, refreshUser } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const shareCardLogo = LOGO_MAP[theme] || logoblue; // vote card image (old art, for now)

  const [submitting, setSubmitting] = useState(false);
  // Synchronous guard — state updates are async, so a fast double hold could
  // otherwise fire two submits.
  const submittingRef = useRef(false);

  // Where the vote counts = the nominee's chain ∩ where THIS user can vote.
  //   loading → ready | unresolved (couldn't load) | none (no overlap)
  const [jurisdictionOptions, setJurisdictionOptions] = useState([]);
  const [jurisdictionStatus, setJurisdictionStatus] = useState('loading');
  const [reloadKey, setReloadKey] = useState(0);

  const [nomineeExtras, setNomineeExtras] = useState(EMPTY_EXTRAS);
  const [voteResult, setVoteResult] = useState({ status: 'idle', message: '', details: '' });
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [armed, setArmed] = useState(false);
  // Your ballot (which races you've already used), when opened outside the Vote tab.
  const [ballot, setBallot] = useState(null);
  // Where the nominee stands once your vote is in: { rank, place }.
  const [standing, setStanding] = useState(null);
  const feedback = useFeedback();

  // The artwork URL that actually LOADED (null until one does), and its colours.
  const [artworkSrc, setArtworkSrc] = useState(null);
  const palette = useArtworkPalette(artworkSrc);

  const sheetRef = useRef(null);
  const dragControls = useDragControls();
  const [canDrag, setCanDrag] = useState(false);

  const prevShowRef = useRef(false);
  const latestRef = useRef({ nominee, filters });
  latestRef.current = { nominee, filters };

  const selectedNominee = nominee;
  const nomineeName = (selectedNominee?.name || '').trim();
  const fromBallot = Boolean(filters?.fromBallot);

  // --- RESET STATE ONLY ON OPEN TRANSITION --------------------------------
  useEffect(() => {
    if (show && !prevShowRef.current) {
      const { nominee: n, filters: f } = latestRef.current;
      setVoteResult({ status: 'idle', message: '', details: '' });
      setSharing(false);
      setSubmitting(false);
      submittingRef.current = false;
      setShowPhoneModal(false);
      setArtworkSrc(null);
      setBallot(null);
      setStanding(null);
      setCanDrag(isPhoneScreen());
      setJurisdictionOptions([]);
      setJurisdictionStatus('loading');
      setCurrentFilters({
        selectedGenre: n?.genreKey || f?.selectedGenre || 'rap',
        selectedType: n?.type || f?.selectedType || 'artist',
        selectedInterval: normalizeInterval(f?.selectedInterval),
      });
    }
    prevShowRef.current = show;
  }, [show]); // ← only `show` — DO NOT add `nominee` or `filters` here

  // --- RESOLVE NOMINEE CONTEXT + WHERE THE VOTE COUNTS --------------------
  // 1. If the page didn't hand us the nominee's jurisdiction, genre, or any
  //    image, fetch the nominee itself (one request) to fill the gaps.
  // 2. Load the nominee's jurisdiction chain AND the voter's eligible list in
  //    parallel; the vote counts in the overlap, most local first.
  useEffect(() => {
    if (!show || !nominee) return undefined;

    let cancelled = false;

    const run = async () => {
      setJurisdictionStatus('loading');

      let homeId = nomineeHomeJurisdictionId(nominee);
      const hasArtwork = artworkCandidatesFor(nominee).length > 0;
      const canFetchDetails =
        Boolean(nominee.id) && (nominee.type === 'artist' || nominee.type === 'song');
      const needDetails = canFetchDetails && (!homeId || !nominee.genreId || !hasArtwork);

      setNomineeExtras({ ...EMPTY_EXTRAS, pending: needDetails });

      if (needDetails) {
        try {
          const url =
            nominee.type === 'artist'
              ? `/v1/users/profile/${nominee.id}`
              : `/v1/media/song/${nominee.id}`;
          const res = await apiCall({ method: 'get', url });
          if (cancelled) return;
          const d = res?.data || {};
          homeId = homeId || d.jurisdiction?.jurisdictionId || null;
          setNomineeExtras({
            genreId: d.genre?.genreId || null,
            artwork: toImageSrc(nominee.type === 'artist' ? d.photoUrl : d.artworkUrl),
            pending: false,
          });
        } catch (err) {
          if (cancelled) return;
          console.error('[VotingWizard] Could not load nominee details:', { nomineeId: nominee.id, err });
          setNomineeExtras(EMPTY_EXTRAS);
        }
      }

      if (!homeId) {
        console.error('[VotingWizard] Nominee jurisdiction unresolved — refusing to guess.', {
          nomineeId: nominee.id,
          type: nominee.type,
        });
        setJurisdictionOptions([]);
        setJurisdictionStatus('unresolved');
        return;
      }

      const [crumbRes, eligibleRes] = await Promise.allSettled([
        apiCall({ method: 'get', url: `/v1/jurisdictions/${homeId}/breadcrumb` }),
        apiCall({ method: 'get', url: '/v1/vote/eligible-jurisdictions' }),
      ]);
      if (cancelled) return;

      if (crumbRes.status !== 'fulfilled') {
        console.error('[VotingWizard] Failed to load nominee jurisdiction chain:', crumbRes.reason);
        setJurisdictionOptions([]);
        setJurisdictionStatus('unresolved');
        return;
      }

      // Breadcrumb is root → leaf; show most local first.
      const chain = (Array.isArray(crumbRes.value?.data) ? crumbRes.value.data : [])
        .filter((j) => j && j.jurisdictionId && j.votingEnabled !== false)
        .map((j) => ({ jurisdictionId: j.jurisdictionId, name: j.name }))
        .reverse();

      let options = chain;
      if (eligibleRes.status === 'fulfilled' && Array.isArray(eligibleRes.value?.data)) {
        const eligible = new Set(
          eligibleRes.value.data.map((j) => j?.jurisdictionId).filter(Boolean)
        );
        options = chain.filter((o) => eligible.has(o.jurisdictionId));
      } else {
        // Degraded mode: show the nominee's chain; the server still validates
        // and returns a clear reason if this voter can't vote there.
        console.warn(
          '[VotingWizard] Could not load your eligible jurisdictions; server will validate.',
          eligibleRes.reason
        );
      }

      if (options.length === 0) {
        setJurisdictionOptions([]);
        setJurisdictionStatus(chain.length > 0 ? 'none' : 'unresolved');
        return;
      }

      setJurisdictionOptions(options);
      setJurisdictionStatus('ready');
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [show, nominee?.id, nominee?.type, reloadKey]);

  // --- YOUR BALLOT (outside the Vote tab) ----------------------------------
  // So a race you've already used shows "Voted" before you hold anything,
  // instead of "You already voted" after. Same rule as the Vote tab.
  useEffect(() => {
    if (!show || fromBallot || !user || isGuest) return undefined;
    let cancelled = false;
    apiCall({ method: 'get', url: '/v1/vote/ballot', useCache: false })
      .then((res) => { if (!cancelled) setBallot(normalizeBallot(res.data)); })
      .catch((err) => {
        console.warn('[VotingWizard] ballot unavailable (no "Voted" marks):', err?.response?.status, err?.message);
        if (!cancelled) setBallot(null);
      });
    return () => { cancelled = true; };
  }, [show, fromBallot, user, isGuest]);

  // --- ARTWORK: TRY EACH CANDIDATE UNTIL ONE LOADS ------------------------
  const artCandidates = useMemo(() => {
    const list = artworkCandidatesFor(selectedNominee);
    if (nomineeExtras.artwork && !list.includes(nomineeExtras.artwork)) {
      list.push(nomineeExtras.artwork);
    }
    // Hold the placeholder back while the details fetch might still find the
    // real image, so the user doesn't see the placeholder flash first.
    if (!nomineeExtras.pending && !list.includes(fallbackArtwork)) {
      list.push(fallbackArtwork);
    }
    return list;
  }, [selectedNominee, nomineeExtras.artwork, nomineeExtras.pending]);

  const artKey = JSON.stringify(artCandidates);

  useEffect(() => {
    if (!show) return undefined;

    let active = true;
    const list = JSON.parse(artKey);
    let i = 0;

    const tryNext = () => {
      if (!active) return;
      if (i >= list.length) {
        setArtworkSrc(null);
        return;
      }
      const src = list[i];
      i += 1;
      const img = new Image();
      img.onload = () => {
        if (!active) return;
        setArtworkSrc(src);
      };
      img.onerror = () => {
        if (!active) return;
        if (src !== fallbackArtwork) {
          console.warn('[VotingWizard] Artwork failed to load, trying next source:', src);
        }
        tryNext();
      };
      img.src = src;
    };

    tryNext();
    return () => {
      active = false;
    };
  }, [show, artKey]);

  // --- CLOSE (never mid-submit) -------------------------------------------
  // Closing while the request is in flight would hide the result — the vote
  // could count with the user never knowing, then a retry hits "Already voted".
  const handleClose = () => {
    if (submittingRef.current) return;
    onClose?.();
  };
  // A stable close for the focus trap (a new function each render would
  // re-run its effect and pull focus back to the top on every render).
  const closeRef = useRef(handleClose);
  closeRef.current = handleClose;
  const stableClose = useCallback(() => closeRef.current?.(), []);

  // Focus moves into the sheet, Tab stays inside it, Escape closes it, and
  // focus goes back where it was afterwards. Paused while the phone sheet is up.
  useModalA11y({ active: Boolean(show) && !showPhoneModal, onClose: stableClose, modalRef: sheetRef });
  // Start on the sheet itself (screen readers announce "Vote for …"), not on
  // its first button; Tab then moves through it.
  useEffect(() => {
    if (show && !showPhoneModal) sheetRef.current?.focus({ preventScroll: true });
  }, [show, showPhoneModal]);

  // --- DERIVED ------------------------------------------------------------
  // Genre: the nominee's real UUID first, then fetched details, then the
  // page's filter. The label is derived from the SAME id that gets submitted.
  const resolvedGenreId =
    selectedNominee?.genreId ||
    nomineeExtras.genreId ||
    GENRE_IDS[currentFilters.selectedGenre] ||
    GENRE_IDS[String(currentFilters.selectedGenre || '').toLowerCase()] ||
    null;
  const genreLabel = formatText(GENRE_NAMES[resolvedGenreId] || currentFilters.selectedGenre);

  const voteType = currentFilters.selectedType;
  const isSongVote = voteType === 'song';
  const typeWord = formatText(voteType); // "Song"
  const intervalKey = currentFilters.selectedInterval;
  const period = periodOf(intervalKey);
  const intervalNoun = INTERVAL_NOUN[intervalKey] || formatText(intervalKey);
  const category = `${typeWord} of the ${period.race}`; // "Song of the Day"
  const weight = (INTERVAL_WEIGHTS.find((w) => w.key === intervalKey) || {}).weight || null;

  // ONE VOTE, COUNTED UP THE CHAIN. The voter doesn't pick a jurisdiction:
  // the vote counts once in every open race the voter and the nominee share
  // (most local first). The server decides this itself.
  const chainNames = jurisdictionOptions.map((o) => o.name);
  const raceJurisdiction = jurisdictionOptions[0] || null;
  // Someone from outside the nominee's area (a visitor too) shares only the
  // Unis-wide race with them. The sheet says so before the vote is held.
  const unisOnly = chainNames.length === 1 && chainNames[0] === 'Unis';

  const pickArtist = isSongVote
    ? (selectedNominee?.artistName || nameOf(selectedNominee?.artist)
      || (typeof selectedNominee?.artist === 'string' ? selectedNominee.artist : null))
    : null;

  // "by Dre Malik · #2 in Harlem · 296 pts", or "by Dre Malik · Harlem".
  const nomineeLine = (() => {
    const pts = Number(selectedNominee?.points);
    const place = selectedNominee?.jurisdiction && typeof selectedNominee.jurisdiction === 'string'
      ? selectedNominee.jurisdiction
      : selectedNominee?.jurisdiction?.name || '';
    const bits = [];
    if (isSongVote && pickArtist) bits.push(`by ${pickArtist}`);
    if (selectedNominee?.rank && pts > 0) {
      bits.push(`#${selectedNominee.rank}${place ? ` in ${place}` : ''} · ${pts.toLocaleString('en-US')} pts`);
    } else if (place) {
      bits.push(place);
    }
    return bits.join(' · ');
  })();

  // Which races you've already used (Vote tab rule: one per type, per genre).
  const usedRace = (key) => {
    const votes = ballot?.[key]?.votes || [];
    return votes.some((v) => v.targetType === voteType && (!v.genreId || !resolvedGenreId || v.genreId === resolvedGenreId));
  };
  const usedHere = !fromBallot && usedRace(intervalKey);

  // Problems the voter should learn about before holding anything.
  let issue = null;
  if (isGuest) {
    issue = {
      kind: 'guest',
      title: `Sign in to vote for ${nomineeName || 'this nominee'}`,
      body: 'Votes decide who wins in Harlem. Join free with an invite code, or sign in.',
      actionLabel: 'Create an account',
      onAction: () => { onClose?.(); navigate('/login?signup=1'); },
      secondaryLabel: 'I have an account',
      onSecondary: () => { onClose?.(); navigate('/login'); },
    };
  } else if (user && !user.phoneVerified) {
    issue = {
      kind: 'phone',
      title: 'Verify your phone to vote',
      body: 'One person, one vote. A quick text code keeps races fair, and it takes about a minute. Your pick stays saved.',
      actionLabel: 'Verify my phone',
      onAction: () => setShowPhoneModal(true),
    };
  } else if (jurisdictionStatus === 'unresolved') {
    issue = {
      kind: 'load',
      title: 'Couldn’t load this race',
      body: `We couldn’t confirm where ${nomineeName || 'this nominee'} can be voted on, so we won’t guess. Check your connection and try again.`,
      actionLabel: 'Try again',
      onAction: () => setReloadKey((k) => k + 1),
    };
  } else if (jurisdictionStatus === 'none') {
    issue = {
      kind: 'area',
      title: 'You can’t vote in this race',
      body: `You vote in your own neighborhood’s races. ${nomineeName || 'This nominee'} isn’t in any race you’re part of.`,
      actionLabel: 'See races near you',
      onAction: () => {
        onClose?.();
        if (!pathname.startsWith('/voteawards')) navigate('/voteawards');
      },
    };
  }

  const canVote =
    !issue &&
    !usedHere &&
    Boolean(user) &&
    jurisdictionStatus === 'ready' &&
    Boolean(resolvedGenreId) &&
    Boolean(INTERVAL_IDS[intervalKey]);

  const showArtwork = Boolean(artworkSrc);

  // --- SUBMIT -------------------------------------------------------------
  const castVote = async () => {
    if (submittingRef.current) return;
    setVoteResult({ status: 'idle', message: '' });

    if (!user?.phoneVerified) {
      setVoteResult({
        status: 'ineligible',
        message: isGuest ? 'Sign in to vote' : 'Verify your phone to vote',
        details: isGuest ? 'Sign in to vote.' : 'Verify your phone number to vote.',
      });
      return;
    }

    // Resolve every ID up front and refuse to send a doomed request.
    const genreId = resolvedGenreId;
    const jurisdictionId = raceJurisdiction?.jurisdictionId || null;
    const intervalId = INTERVAL_IDS[intervalKey];

    const missing =
      (!genreId && 'genre') || (!jurisdictionId && 'jurisdiction') || (!intervalId && 'interval');
    if (missing) {
      console.error(`[VotingWizard] Vote blocked — unresolved ${missing}:`, {
        genreId, jurisdictionId, intervalId, filters: currentFilters, nomineeId: selectedNominee?.id,
      });
      setVoteResult({
        status: 'error',
        message: 'Your vote wasn’t sent',
        details: `We couldn't identify this vote's ${missing}. Close this and try again — if it keeps happening, contact support.`,
      });
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const voteData = {
        userId,
        targetType: voteType,
        targetId: selectedNominee.id,
        genreId,
        jurisdictionId,
        intervalId,
        // No voteDate — the server stamps the date on the voter's own clock.
      };

      await apiCall({ method: 'post', url: '/v1/vote/submit', data: voteData });

      // The EXACT running score for the takeover (before → after).
      const rawBefore =
        displayedScore ??
        user?.score ??
        user?.totalScore ??
        user?.points ??
        null;

      let scoreBefore = null;
      let scoreAfter = null;
      if (rawBefore != null && Number.isFinite(Number(rawBefore))) {
        scoreBefore = Number(rawBefore);
        scoreAfter = scoreBefore + VOTE_POINTS;
        setScoreTotal(scoreAfter); // keep the app-wide running total in sync
      }

      console.info('[VotingWizard] Vote recorded', {
        targetType: voteData.targetType,
        targetId: voteData.targetId,
        jurisdictionId,
        intervalId,
      });

      setVoteResult({
        status: 'success',
        message: 'Vote recorded',
        points: VOTE_POINTS,
        scoreBefore,
        scoreAfter,
      });

      // Where the nominee stands now, in the most local race (best effort:
      // the done screen simply leaves the line out if this fails).
      const params = new URLSearchParams({
        type: voteType,
        jurisdictionId,
        intervalId,
        limit: '50',
        offset: '0',
      });
      params.set('genreId', genreId);
      apiCall({ method: 'get', url: `/v1/awards/standings?${params.toString()}`, useCache: false })
        .then((res) => {
          const me = normalizeBoard(res.data).entries.find((e) => e.id === selectedNominee.id);
          if (me?.rank) setStanding({ rank: me.rank, place: raceJurisdiction?.name || '' });
        })
        .catch((err) => console.warn('[VotingWizard] standing after vote unavailable:', err?.message));
    } catch (err) {
      const resp = err.response;
      const status = resp?.status;
      const data = resp?.data;
      // The backend sends {code, message} JSON; plain-string bodies are
      // accepted too so no message is ever lost.
      const serverMsg =
        (data && typeof data === 'object' && (data.message || data.error))
        || (typeof data === 'string' && data.trim() ? data.trim() : '');

      console.error('Vote submission failed:', { status, serverMsg, data, err });

      if (!resp) {
        // ONLY a request that never reached the server is a connection problem.
        setVoteResult({
          status: 'network',
          message: 'Couldn’t reach Unis',
          details: 'Check your connection and try again. Your vote was not counted.',
        });
      } else if (status === 409) {
        setVoteResult({
          status: 'duplicate',
          message: 'You already voted in this race',
          details: serverMsg || `It's one ${voteType} vote per genre for ${intervalNoun === 'day' ? 'today' : `this ${intervalNoun}`}, and votes can't be changed.`,
        });
      } else if (status === 403) {
        setVoteResult({
          status: 'ineligible',
          message: 'This vote wasn’t accepted',
          details: serverMsg || 'You are not eligible to cast this vote.',
        });
      } else if (status >= 400 && status < 500) {
        setVoteResult({
          status: 'error',
          message: 'This vote wasn’t accepted',
          details: serverMsg || `The server turned this vote down (code ${status}). Close this and try again.`,
        });
      } else {
        setVoteResult({
          status: 'error',
          message: 'Your vote wasn’t sent',
          details: serverMsg
            ? `${serverMsg} — your vote was not counted.`
            : `Something went wrong on our end (code ${status}). Your vote was not counted — please try again.`,
        });
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // --- SHARE --------------------------------------------------------------
  const shareMyPick = async () => {
    if (sharing) return;
    setSharing(true);
    const place = raceJurisdiction?.name || '';
    const resultsWhen = closeLabel(null, null, intervalKey);
    const vote = {
      kind: isSongVote ? 'song' : 'artist',
      name: nomineeName,
      artistName: pickArtist,
      award: category,
      place,
      genre: genreLabel,
      closes: `Voting for this ${intervalNoun} closes ${resultsWhen}`,
      artworkUrl: artworkSrc,
      themeColor: readThemePrimary(),
      logoSrc: shareCardLogo,
    };

    // The link carries the voter's referral code, so anyone who joins from
    // the share is credited to them.
    let link = `${window.location.origin}/${isSongVote ? 'song' : 'artist'}/${selectedNominee?.id}`;
    try {
      if (userId) {
        const res = await apiCall({ method: 'get', url: `/v1/users/profile-summary/${userId}` });
        const code = res.data?.referralCode;
        if (code) link += `?ref=${encodeURIComponent(code)}`;
      }
    } catch (err) {
      console.warn('[VotingWizard] referral code unavailable for share link:', err?.message);
    }
    const text = `I voted for ${nomineeName}${pickArtist ? ` by ${pickArtist}` : ''} for ${category}${place ? ` in ${place}` : ''} on Unis. Cast yours:`;

    let file = null;
    try {
      const canvas = document.createElement('canvas');
      await drawVoteCard(canvas, vote);
      const blob = await voteCardBlob(canvas);
      if (blob) file = new File([blob], voteCardFileName(vote), { type: 'image/png' });
    } catch (err) {
      console.error('[VotingWizard] share image failed, sharing the link instead:', err?.message);
    }

    try {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `My vote for ${category}`, text: `${text} ${link}` });
      } else if (navigator.share) {
        await navigator.share({ title: `My vote for ${category}`, text, url: link });
      } else {
        // Desktop browsers without a share sheet: save the image, copy the link.
        if (file) {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(file);
          a.download = file.name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        }
        try {
          await navigator.clipboard.writeText(`${text} ${link}`);
          feedback.success(file ? 'Image saved and link copied' : 'Link copied');
        } catch {
          feedback.success(file ? 'Image saved' : `Copy this link: ${link}`);
        }
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error('[VotingWizard] share failed:', err?.message);
        feedback.error("Couldn't open sharing. Try again.");
      }
    } finally {
      setSharing(false);
    }
  };

  // --- PIECES -------------------------------------------------------------

  // Pulling the top of the sheet down closes it (phones only; the hold
  // button below is never part of the drag).
  const startDrag = (e) => {
    if (!canDrag || submitting) return;
    dragControls.start(e);
  };

  // The poster: the cover across the top of the sheet, fading into its own
  // colours, with the race and the nominee set on it.
  const poster = (compact = false) => (
    <div className={`vw-poster${compact ? ' vw-poster--compact' : ''}`} onPointerDown={startDrag}>
      {showArtwork && (
        <img
          className={`vw-poster__art${isSongVote ? '' : ' is-person'}`}
          src={artworkSrc}
          alt=""
          draggable="false"
        />
      )}
      <span className="vw-poster__fade" aria-hidden="true" />
      <span className="vw-grabber" aria-hidden="true" />
      <div className="vw-poster__words">
        <p className="vw-race">
          {typeWord} <em>of the {period.race}</em>
          {genreLabel && <span className="vw-race__genre"> · {genreLabel}</span>}
        </p>
        <h2 className="vw-name" id="vw-name">{nomineeName}</h2>
        {nomineeLine && <p className="vw-line">{nomineeLine}</p>}
      </div>
    </div>
  );

  const cover = (size) => (
    <span
      className={`vw-cover ${isSongVote ? 'vw-cover--song' : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {showArtwork ? <img src={artworkSrc} alt="" /> : null}
    </span>
  );

  const iconTile = (kind) => (
    <span className="vw-icon" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d={ICON_PATHS[kind] || ICON_PATHS.error} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );

  // Every problem keeps the nominee's poster on top, so it's clear what the
  // problem is about.
  const renderProblem = ({ kind, title, body, primary, secondary, role = 'status' }) => (
    <>
      {poster(true)}
      <div className="vw-body vw-problem" role={role}>
        <div className="vw-problem__head">
          {iconTile(kind)}
          <h3 className="vw-problem__title">{title}</h3>
        </div>
        <p className="vw-problem__body">{body}</p>
        <button type="button" className="vw-btn vw-btn--primary" onClick={primary.onClick}>{primary.label}</button>
        {secondary && (
          <button type="button" className="vw-btn vw-btn--text" onClick={secondary.onClick}>{secondary.label}</button>
        )}
      </div>
    </>
  );

  const renderIssue = () => renderProblem({
    kind: issue.kind,
    title: issue.title,
    body: issue.body,
    primary: { label: issue.actionLabel, onClick: issue.onAction },
    secondary: { label: issue.secondaryLabel || 'Not now', onClick: issue.onSecondary || handleClose },
  });

  const renderError = () => {
    const { status, message, details } = voteResult;
    const retry = status === 'network' || status === 'error';
    return renderProblem({
      kind: status === 'duplicate' ? 'duplicate' : 'error',
      title: message,
      body: details,
      role: 'alert',
      primary: retry
        ? { label: 'Try again', onClick: () => setVoteResult({ status: 'idle' }) }
        : { label: 'Close', onClick: handleClose },
      secondary: retry ? { label: 'Not now', onClick: handleClose } : null,
    });
  };

  const holdHint = (() => {
    if (jurisdictionStatus === 'loading') return 'Checking where your vote counts…';
    if (usedHere) return 'Pick a race you haven’t used yet';
    if (armed) return 'Tap again to confirm';
    return 'Press and hold for one second';
  })();

  const renderMain = () => (
    <>
      {poster(false)}
      <div className="vw-body">
        {!fromBallot && (
          <div className="vw-periods" role="group" aria-label="Which race">
            {PERIODS.map((p) => {
              const selected = p.key === intervalKey;
              const used = usedRace(p.key);
              return (
                <button
                  key={p.key}
                  type="button"
                  className={`vw-period${selected ? ' is-selected' : ''}${used ? ' is-used' : ''}`}
                  aria-pressed={selected}
                  aria-label={used ? `${p.chip}: you already voted` : p.chip}
                  onClick={() => setCurrentFilters((f) => ({ ...f, selectedInterval: p.key }))}
                  disabled={submitting}
                >
                  <span className="vw-period__name">{p.chip}</span>
                  {used && <span className="vw-period__mark">Voted</span>}
                </button>
              );
            })}
          </div>
        )}

        <div className="vw-counts">
          <p className="vw-label" id="vw-counts-label">Your vote counts in</p>
          {jurisdictionStatus === 'loading' ? (
            <div className="vw-chain vw-chain--loading" aria-live="polite">
              <span className="vw-sk" aria-hidden="true" />
              <span className="vw-sk" aria-hidden="true" />
              <span className="vw-sk" aria-hidden="true" />
              <span className="vw-sr">Loading where your vote counts</span>
            </div>
          ) : (
            <ol className="vw-chain" aria-labelledby="vw-counts-label">
              {chainNames.map((name) => (
                <li key={name} className="vw-chain__stop">
                  <span className="vw-chain__dot" aria-hidden="true" />
                  <span className="vw-chain__name">{name}</span>
                </li>
              ))}
            </ol>
          )}
          {jurisdictionStatus === 'ready' && unisOnly && (
            <p className="vw-fine">
              {nomineeName || 'This nominee'} is from outside your area, so your vote counts in the Unis race
              and not in their local one.
            </p>
          )}
        </div>

        <div className="vw-facts">
          <div className="vw-fact">
            <p className="vw-fact__label">{nomineeName || 'They'} gets</p>
            <p className="vw-fact__value">{weight ? `+${weight}` : '+1 vote'}</p>
            <p className="vw-fact__sub">toward {category}</p>
          </div>
          <div className="vw-fact">
            <p className="vw-fact__label">You get</p>
            <p className="vw-fact__value">+{VOTE_POINTS}</p>
            <p className="vw-fact__sub">points for you</p>
          </div>
        </div>

        <p className={`vw-fine${usedHere ? ' is-used' : ''}`}>
          {usedHere
            ? `You already used your ${voteType} vote for ${period.noun}. Pick another race above.`
            : `This is your one ${voteType} vote for ${period.noun}. It can’t be changed once it’s in.`}
        </p>

        <HoldToVote
          label="Hold to vote"
          name={nomineeName}
          onConfirm={castVote}
          disabled={!canVote}
          busy={submitting}
          hintId="vw-hold-hint"
          onArmedChange={setArmed}
        />
        <p id="vw-hold-hint" className="vw-hint">{holdHint}</p>
        <button type="button" className="vw-btn vw-btn--text" onClick={handleClose} disabled={submitting}>
          Not now
        </button>
      </div>
    </>
  );

  const renderDone = () => {
    const { points = VOTE_POINTS, scoreAfter } = voteResult;
    const hasScore = typeof scoreAfter === 'number';
    const where = chainNames.length ? joinPlaces(chainNames) : '';
    const resultsWhen = closeLabel(null, null, intervalKey);
    return (
      <div className="vw-done" role="status" aria-live="polite">
        <button type="button" className="vw-done__close" onClick={handleClose} aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
        <div className="vw-done__stage">
          <div className="vw-done__pic">
            {cover('var(--vw-done-art)')}
            <span className="vw-done__check" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
        </div>
        <div className="vw-done__words">
          <p className="vw-done__eyebrow">
            {typeWord} <em>of the {period.race}</em>{raceJurisdiction?.name ? ` · ${raceJurisdiction.name}` : ''}
          </p>
          <h2 className="vw-done__head">Your vote is in for <em>{nomineeName}</em></h2>
          <p className="vw-done__line">
            {where ? `Counted in ${where}. ` : ''}
            {hasScore
              ? <>You’re at <strong>{formatScore(scoreAfter)} points</strong> (+{points}).</>
              : <>You get <strong>+{points} points</strong>.</>}
          </p>
          <div className="vw-done__race">
            {standing && (
              <span className="vw-done__pill">
                <strong>#{standing.rank}</strong>{standing.place ? ` in ${standing.place}` : ''} right now
              </span>
            )}
            <span className="vw-done__pill">Results {resultsWhen}</span>
          </div>
          <div className="vw-done__actions">
            <button type="button" className="vw-btn vw-btn--ghost" onClick={shareMyPick} disabled={sharing}>
              {sharing ? 'Making image…' : 'Share my vote'}
            </button>
            <button type="button" className="vw-btn vw-btn--solid" onClick={() => onVoteSuccess?.(selectedNominee?.id)}>
              Done
            </button>
          </div>
        </div>
      </div>
    );
  };

  const done = voteResult.status === 'success';
  const failed = voteResult.status !== 'idle' && !done;
  // The art's colours (falls back to the theme in the stylesheet until they arrive).
  const artStyle = palette.ready
    ? { '--vw-glow': palette.glow, '--vw-deep': palette.deep, '--vw-rest': palette.rest1 }
    : undefined;

  // Drawn straight into #root, over the bottom bar and the player
  // (votingWizard.scss: #root > .vw-overlay), from whichever page opened it.
  const portalTarget = (typeof document !== 'undefined' && document.getElementById('root')) || null;
  const dragOn = canDrag && !done;

  const sheet = (
    <AnimatePresence>
      {show && (
        <motion.div
          className={`vw-overlay ${done ? 'vw-overlay--done' : ''}`}
          key="vw-overlay"
          variants={overlayVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={done ? undefined : handleClose}
        >
          <motion.section
            ref={sheetRef}
            tabIndex={-1}
            className={`vw-sheet ${done ? 'vw-sheet--done' : ''}${palette.ready ? ' has-art' : ''}`}
            style={artStyle}
            variants={sheetVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            drag={dragOn ? 'y' : false}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.85 }}
            dragSnapToOrigin
            onDragEnd={(e, info) => {
              if (info.offset.y > 110 || info.velocity.y > 650) handleClose();
            }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={nomineeName ? `Vote for ${nomineeName}` : 'Vote'}
          >
            {done ? renderDone() : failed ? renderError() : issue ? renderIssue() : renderMain()}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      {portalTarget ? createPortal(sheet, portalTarget) : sheet}

      {/* Rendered OUTSIDE the animated sheet: its transform would otherwise
          trap this fixed-position sheet inside the vote sheet's box. */}
      <PhoneVerificationModal
        show={showPhoneModal}
        onClose={() => setShowPhoneModal(false)}
        onVerified={async () => {
          setShowPhoneModal(false);
          try {
            await refreshUser?.();
          } catch (e) {
            console.error('[VotingWizard] refreshUser after phone verification failed:', e);
          }
        }}
      />
    </>
  );
};

export default VotingWizard;

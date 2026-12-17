// src/homePage.jsx — Home (/), Nov 2026
//
// Scout → Sketch → Ship (canvas "Unis Home & bottom bar"). The Feed keeps its
// own page at /feed; Home is short and about you:
//   1. What's [your area] playing — today's song race, top 3, live, with Vote
//      right under it. The card takes the #1 song's artwork colours.
//   2. Jump back in — your playlists and the ones you saved.
//   3. New from artists you follow (signed in, when there are any).
//   4. New in [your area].
//   5. Artists near you — this week's top artists.
//   6. One ad.
// Signed out: the race, a card to sign in or join, New in [area], Artists.
//
// Taps (same everywhere in Unis, Nov 30 2026): a cover or title opens the
// song page and the cover flies there (utils/morph.js); ▶ plays; ⋮, a
// long-press or a right-click opens the song menu.
//
// Rules from the research: one tile size per row, nothing plays by itself,
// no sections Unis doesn't have. Every section uses data the app already
// loads elsewhere (live standings, vote history, PlayerContext playlists,
// following drops, new releases), so Home needs no backend work.
//
// ★ Dec 2026, the race card:
//   • It takes the #1 song's artwork colours, nothing else (Scout, Sketch,
//     Ship "Unis home polish", option A: the Apollo photo is gone).
//   • It always shows three cards. With one or two songs in the race, the
//     open spots fill with: the artist behind the #1 song, then (one song
//     only) either yesterday's winner or the newest song in the area, picked
//     at random on each visit. Fallbacks: the other of those two, this
//     week's top artist, and last of all the "spot is open" card.
//   • Each card (and each phone row) takes the colour of its own artwork,
//     with the play buttons in the theme colour. No points: just the names.
//   • "Jump back in" tiles take the colour of their playlist covers.
//
// ★ Dec 2026, four more sections, in the shapes listeners know from Spotify,
//   Apple Music and SoundCloud. Each is left out when it has nothing in it:
//   • Top songs this week — 12 songs in a list grid (Apple's Best New Songs).
//   • The playlist spotlight — the area's most followed community playlist
//     (else its most followed public one) as a big card in its cover's
//     colours with its first five songs (SoundCloud's editor's pick).
//   • Playlists from [area] — /v1/playlists/place/{id}, the same list as
//     Discover, minus the one in the spotlight.
//   • Charts — tiles that open the Charts page on a place and period.

import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ALERTS_CHANGED, fetchAlertSummary } from './utils/releaseAlerts';
import './releaseAlerts.scss';
import Layout from './layout';
import AdSlot from './components/AdSlot';
import { PlayerContext } from './context/playercontext';
import { useAuth } from './context/AuthContext';
import { useFeedback } from './context/FeedbackContext';
import LastWonNotification from './LastWonNotification';
import AuthGateSheet, { useAuthGate, incrementGateSongCount } from './AuthGateSheet';
import SongMenu, { KebabIcon, anchorFromEvent, useSongMenuGestures, hasSongMenu } from './SongMenu'; // ★ the one song menu
import { apiCall } from './components/axiosInstance';
import RewindBanner from './components/RewindBanner';
import { buildUrl } from './utils/buildUrl';
import { fetchStandings, formatCloseTime, describeBoard, playEntry } from './utils/standings';
import { toLocalISO } from './utils/periodBounds';
import { JURISDICTION_NAMES, INTERVAL_IDS } from './utils/idMappings';
import './homePage.scss';
import { nameOf } from './utils/displayName';

// Launch area for signed-out visitors and accounts without one yet.
const DEFAULT_JURISDICTION = { id: '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3', name: 'Harlem' };

const PlayIcon = ({ size = 18 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="currentColor">
    <path d="M8.6 6.32v11.36a1.3 1.3 0 001.97 1.11l9.27-5.68a1.3 1.3 0 000-2.22L10.57 5.21A1.3 1.3 0 008.6 6.32z" />
  </svg>
);
const VoteGlyph = () => (
  <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="4.5" width="16" height="15" rx="3.4" />
    <path d="M8.4 12l2.4 2.4L15.6 9.4" />
  </svg>
);
const CheckGlyph = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const ChevronGlyph = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 5l7 7-7 7" />
  </svg>
);
const PersonGlyph = ({ size = 22 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="8.5" r="3.6" />
    <path d="M5 20c.9-3.6 3.6-5.6 7-5.6s6.1 2 7 5.6" />
  </svg>
);
const TrophyGlyph = ({ size = 18 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 4.5h8v5a4 4 0 0 1-8 0v-5zM8 6.5H5.2a2.6 2.6 0 0 0 2.9 3.6M16 6.5h2.8a2.6 2.6 0 0 1-2.9 3.6M12 13.5v3.5M8.5 20h7M9.5 17h5" />
  </svg>
);
const SparkGlyph = ({ size = 18 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1-5.1-1.9 5.1-1.9L12 3.5zM18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z" />
  </svg>
);
const NoteGlyph = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);

// Media rows (new releases, following drops) → what Home renders and plays.
const toSong = (item) => ({
  id: item.songId || item.id,
  songId: item.songId || item.id,
  type: 'song',
  title: item.title || 'Untitled',
  artist: nameOf(item.artist) || item.artistName || 'Unknown artist',
  artistId: item.artist?.userId || item.artistId || null,
  artwork: buildUrl(item.artworkUrl),
  artworkUrl: buildUrl(item.artworkUrl),
  url: buildUrl(item.fileUrl),
  fileUrl: buildUrl(item.fileUrl),
  createdAt: item.createdAt || null,
});

// ── Race card fillers ──
const toApiDate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// A day in New York time (awards are dated in Eastern time), as YYYY-MM-DD.
const estDay = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
};

const shortDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// Awards are made per genre, so one day can have several Song of the Day
// rows. Keep the newest day, and that day's biggest winner.
const newestWinner = (awards) => awards.reduce((best, a) => {
  if (!a?.awardDate) return best;
  if (!best || a.awardDate > best.awardDate) return a;
  if (a.awardDate < best.awardDate) return best;
  const weight = (x) => (x?.totalPoints ?? x?.weightedPoints ?? x?.votesCount ?? 0);
  return weight(a) > weight(best) ? a : best;
}, null);

// The first sentence (or line) of a bio, for the artist card.
const firstLine = (bio) => {
  const text = String(bio || '').trim();
  if (!text) return '';
  const line = text.split(/\n+/)[0];
  const sentence = line.match(/^.*?[.!?](\s|$)/);
  return (sentence ? sentence[0] : line).trim();
};

// 215 → "3:35"
const clock = (secs) => {
  const v = Math.round(Number(secs) || 0);
  if (v <= 0) return '';
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

// A standings entry → the song shape Home plays and the song menu reads.
const entryToSong = (e) => ({
  id: e.id,
  songId: e.id,
  type: 'song',
  title: e.name,
  artist: e.artistName || 'Unknown artist',
  artistId: e.artistId || null,
  artwork: e.artwork,
  artworkUrl: e.artwork,
  url: e.fileUrl,
  fileUrl: e.fileUrl,
});

// A playlist track → what requestPlayCollection takes.
const toTrack = (t) => ({
  ...t,
  id: t.songId || t.id,
  songId: t.songId || t.id,
  type: 'song',
  title: t.title || 'Untitled',
  artist: t.artistName || t.artist || 'Unknown artist',
  artistName: t.artistName || t.artist || 'Unknown artist',
  artwork: buildUrl(t.artworkUrl),
  artworkUrl: buildUrl(t.artworkUrl),
  url: buildUrl(t.fileUrl),
  fileUrl: buildUrl(t.fileUrl),
});

// The Charts tiles: a place and a period each, in the theme palette's colours.
const CHART_COLOURS = ['#B51C24', '#4A1A8C', '#0F7A3E', '#163387', '#C44B0A'];
const chartTiles = (area, placeKey) => {
  const tiles = [
    { place: area.name, placeKey, period: 'daily', label: 'today' },
    { place: area.name, placeKey, period: 'weekly', label: 'this week' },
    { place: area.name, placeKey, period: 'monthly', label: 'this month' },
  ];
  if (placeKey !== 'harlem') {
    tiles.push({ place: 'All of Harlem', placeKey: 'harlem', period: 'weekly', label: 'this week' });
    tiles.push({ place: 'All of Harlem', placeKey: 'harlem', period: 'annual', label: 'this year' });
  } else {
    tiles.push({ place: area.name, placeKey, period: 'annual', label: 'this year' });
  }
  return tiles.map((t, i) => ({ ...t, colour: CHART_COLOURS[i % CHART_COLOURS.length] }));
};

const followersLine = (n) => (n == null ? '' : `${Number(n).toLocaleString('en-US')} follower${Number(n) === 1 ? '' : 's'}`);

// A playlist's cover: its own image, else the first song's artwork.
const playlistCover = (pl) => buildUrl(pl.coverImageUrl) || buildUrl((pl.firstFourArtworks || []).find(Boolean)) || null;

// ★ A song card. Cover or title → song page (the cover flies there),
//   ▶ → plays, ⋮ / long-press / right-click → the song menu.
const HomeSongCard = ({ song: s, onOpen, onPlay, onArtist, onMenu, menuOpen }) => {
  const gestures = useSongMenuGestures(s, onMenu);
  return (
    <div className="hm-card" {...gestures}>
      <div className="hm-card__art">
        <button type="button" className="hm-card__open" onClick={() => onOpen(s)} aria-label={`Open ${s.title} by ${s.artist}`}>
          {s.artwork
            ? <img src={s.artwork} alt="" loading="lazy" data-morph={`song:${s.id}`} />
            : <span className="hm-card__empty"><NoteGlyph /></span>}
          {s.isNew && <span className="hm-card__new">New</span>}
        </button>
        <button type="button" className="hm-card__play" onClick={() => onPlay(s)} aria-label={`Play ${s.title} by ${s.artist}`}>
          <PlayIcon size={18} />
        </button>
      </div>
      <div className="hm-card__meta">
        <button type="button" className="hm-card__title" onClick={() => onOpen(s)}>{s.title}</button>
        {hasSongMenu(s) && (
          <button
            type="button"
            className={`hm-card__more ${menuOpen ? 'is-open' : ''}`}
            aria-label={`More options for ${s.title}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onMenu(s, anchorFromEvent(e)); }}
          >
            <KebabIcon />
          </button>
        )}
      </div>
      <button type="button" className="hm-card__sub" onClick={() => onArtist(s)}>{s.artist}</button>
    </div>
  );
};

const HomePage = () => {
  const navigate = useNavigate();
  const { user, isGuest } = useAuth();
  const { requestPlay, requestPlayCollection, playlists = [], followedPlaylists = [] } = useContext(PlayerContext) || {};
  const feedback = useFeedback();
  const { triggerGate, gateProps } = useAuthGate();

  const signedIn = !!user && !isGuest;
  const userId = user?.userId;
  const area = user?.jurisdiction?.jurisdictionId
    ? { id: user.jurisdiction.jurisdictionId, name: user.jurisdiction.name || DEFAULT_JURISDICTION.name }
    : DEFAULT_JURISDICTION;
  const placeKey = JURISDICTION_NAMES[area.id] || 'harlem';

  const [race, setRace] = useState(null);          // today's song board
  const [raceFailed, setRaceFailed] = useState(false);
  const [artists, setArtists] = useState([]);      // this week's top artists
  const [fresh, setFresh] = useState([]);          // new in the area
  const [following, setFollowing] = useState([]);  // new from artists you follow
  const [weekTop, setWeekTop] = useState([]);      // ★ top songs this week
  const [placeLists, setPlaceLists] = useState([]); // ★ public playlists from the area
  const [spotlight, setSpotlight] = useState(null); // ★ { playlist, tracks }
  // ★ Release alerts: songs newer than the last look at New releases get NEW.
  const [alertSeen, setAlertSeen] = useState({ on: false, seenAt: null });
  const [voteHistory, setVoteHistory] = useState([]);
  // Race card fillers (loaded when the race has fewer than three songs,
  // including a day when nobody has scored at all).
  const [leadArtist, setLeadArtist] = useState({ forId: null, status: 'idle', data: null });
  const [lastWinner, setLastWinner] = useState({ areaId: null, status: 'idle', song: null });
  // Which extra comes first when there's room for one: yesterday's winner or
  // the newest song. Decided once per visit.
  const [winnerFirst] = useState(() => Math.random() < 0.5);

  // ── Today's race (top 3) ──
  useEffect(() => {
    let alive = true;
    setRace(null);
    setRaceFailed(false);
    fetchStandings({ type: 'song', jurisdictionId: area.id, genre: 'all', period: 'daily', limit: 3 })
      .then((board) => { if (alive) setRace(board); })
      .catch((err) => {
        console.error('[Home] race load failed:', err?.message || err);
        if (alive) setRaceFailed(true);
      });
    return () => { alive = false; };
  }, [area.id]);

  // Songs with points, top 3. With fewer than three, the card fills the rest.
  // Until someone scores today the backend sends yesterday's final instead
  // (state PREVIOUS_FINAL), so zero songs means yesterday was empty too: then
  // all three spots fill with the latest Song of the Day, the newest song and
  // this week's top artist, instead of an empty card.
  const entries = (race?.entries || []).filter((e) => e.points > 0).slice(0, 3);
  const short = !!race && entries.length < 3;
  const leadArtistId = short && entries.length > 0 ? entries[0].artistId || null : null;
  const leadArtistName = short && entries.length > 0 ? entries[0].artistName || '' : '';

  // ── The artist behind the #1 song ──
  useEffect(() => {
    if (!leadArtistId) return undefined;
    let alive = true;
    setLeadArtist({ forId: leadArtistId, status: 'loading', data: null });
    Promise.all([
      apiCall({ method: 'get', url: `/v1/users/profile/${leadArtistId}` }),
      apiCall({ method: 'get', url: `/v1/users/${leadArtistId}/followers/count` }).catch(() => ({ data: { count: null } })),
    ])
      .then(([profileRes, followersRes]) => {
        if (!alive) return;
        const a = profileRes?.data || {};
        setLeadArtist({
          forId: leadArtistId,
          status: 'ready',
          data: {
            id: leadArtistId,
            name: a.username || leadArtistName || 'Artist',
            photo: a.photoUrl ? buildUrl(a.photoUrl) : null,
            area: a.jurisdiction?.name || '',
            bio: firstLine(a.bio),
            followers: followersRes?.data?.count ?? null,
          },
        });
      })
      .catch((err) => {
        console.error('[Home] #1 artist load failed (card skipped):', err?.message || err);
        if (alive) setLeadArtist({ forId: leadArtistId, status: 'failed', data: null });
      });
    return () => { alive = false; };
  }, [leadArtistId, leadArtistName]);

  // ── The latest Song of the Day (usually yesterday's winner) ──
  useEffect(() => {
    if (!short) return undefined;
    let alive = true;
    setLastWinner({ areaId: area.id, status: 'loading', song: null });
    const from = new Date();
    from.setDate(from.getDate() - 7);
    apiCall({
      method: 'get',
      url: `/v1/awards/past?type=song&startDate=${toApiDate(from)}&endDate=${toApiDate(new Date())}&jurisdictionId=${area.id}&intervalId=${INTERVAL_IDS.daily}`,
    })
      .then((res) => {
        if (!alive) return;
        const today = estDay(0);
        const award = newestWinner((Array.isArray(res.data) ? res.data : []).filter((a) => a?.song
          && !a.song.removed && !a.song.deletedAt
          && (!a.awardDate || a.awardDate <= today)));
        setLastWinner({
          areaId: area.id,
          status: 'ready',
          song: award
            ? { ...toSong({ ...award.song, songId: award.song.songId || award.targetId }), awardDate: award.awardDate }
            : null,
        });
      })
      .catch((err) => {
        console.error('[Home] last winner load failed (card skipped):', err?.message || err);
        if (alive) setLastWinner({ areaId: area.id, status: 'failed', song: null });
      });
    return () => { alive = false; };
  }, [short, area.id]);

  // ── Artists near you + new in the area ──
  useEffect(() => {
    let alive = true;
    fetchStandings({ type: 'artist', jurisdictionId: area.id, genre: 'all', period: 'weekly', limit: 8 })
      .then((board) => { if (alive) setArtists(board.entries); })
      .catch((err) => {
        console.error('[Home] top artists load failed (row hidden):', err?.message || err);
        if (alive) setArtists([]);
      });
    // ★ Top songs this week (songs with points only).
    fetchStandings({ type: 'song', jurisdictionId: area.id, genre: 'all', period: 'weekly', limit: 12 })
      .then((board) => { if (alive) setWeekTop(board.entries.filter((e) => e.points > 0).map((e) => ({ ...entryToSong(e), rank: e.rank }))); })
      .catch((err) => {
        console.error('[Home] top songs this week load failed (section hidden):', err?.message || err);
        if (alive) setWeekTop([]);
      });
    // ★ Public playlists from the area (community ones set to it, and public
    //   ones made by people who live there), most followed first.
    apiCall({ method: 'get', url: `/v1/playlists/place/${area.id}?limit=12` })
      .then((res) => { if (alive) setPlaceLists((Array.isArray(res.data) ? res.data : []).filter((p) => p?.playlistId && p.songCount > 0)); })
      .catch((err) => {
        console.error('[Home] playlists from the area load failed (sections hidden):', err?.message || err);
        if (alive) setPlaceLists([]);
      });
    apiCall({ method: 'get', url: `/v1/media/new?jurisdictionId=${area.id}&limit=8` })
      .then((res) => { if (alive) setFresh((Array.isArray(res.data) ? res.data : []).map(toSong)); })
      .catch((err) => {
        console.error('[Home] new releases load failed (row hidden):', err?.message || err);
        if (alive) setFresh([]);
      });
    return () => { alive = false; };
  }, [area.id]);

  // ── ★ The playlist spotlight: the most followed community playlist in the
  //   area, else the most followed public one. Its songs come from the
  //   playlist itself; a playlist with nothing playable isn't shown.
  const spotlightPick = useMemo(
    () => placeLists.find((p) => p.type === 'community') || placeLists[0] || null,
    [placeLists],
  );
  useEffect(() => {
    if (!spotlightPick) { setSpotlight(null); return undefined; }
    let alive = true;
    apiCall({ method: 'get', url: `/v1/playlists/${spotlightPick.playlistId}` })
      .then((res) => {
        if (!alive) return;
        const data = res.data || {};
        const tracks = (data.tracks || [])
          .filter((t) => (t.status || 'active') === 'active')
          .map(toTrack)
          .filter((t) => t.url);
        setSpotlight(tracks.length ? { playlist: { ...data, ...spotlightPick }, tracks } : null);
      })
      .catch((err) => {
        console.error('[Home] playlist spotlight load failed (section hidden):', err?.message || err);
        if (alive) setSpotlight(null);
      });
    return () => { alive = false; };
  }, [spotlightPick]);

  // ── Signed in: what you voted today, and new songs from people you follow ──
  useEffect(() => {
    if (!signedIn) { setVoteHistory([]); setFollowing([]); return undefined; }
    let alive = true;
    apiCall({ method: 'get', url: '/v1/vote/history?limit=20', useCache: false })
      .then((res) => { if (alive) setVoteHistory(Array.isArray(res.data) ? res.data : []); })
      .catch((err) => {
        console.error('[Home] vote history load failed:', err?.message || err);
        if (alive) setVoteHistory([]);
      });
    apiCall({ method: 'get', url: '/v1/media/following/new?days=7&limit=12', useCache: false })
      .then((res) => { if (alive) setFollowing((Array.isArray(res.data) ? res.data : []).map(toSong)); })
      .catch((err) => {
        console.error('[Home] following drops load failed (row hidden):', err?.message || err);
        if (alive) setFollowing([]);
      });
    const loadSeen = () => fetchAlertSummary()
      .then((sum) => { if (alive) setAlertSeen({ on: !!sum?.inApp, seenAt: sum?.seenAt || null }); })
      .catch((err) => console.error('[Home] release alert summary failed (no NEW tags):', err?.message || err));
    loadSeen();
    window.addEventListener(ALERTS_CHANGED, loadSeen);
    return () => { alive = false; window.removeEventListener(ALERTS_CHANGED, loadSeen); };
  }, [signedIn, userId]);

  const isNewToYou = (s) => {
    if (!alertSeen.on || !s.createdAt) return false;
    if (!alertSeen.seenAt) return true;
    const made = Date.parse(s.createdAt);
    const seen = Date.parse(alertSeen.seenAt);
    return !Number.isNaN(made) && !Number.isNaN(seen) && made > seen;
  };

  // Same rule as the feed: a daily song vote cast today, in this area.
  const votedToday = useMemo(() => {
    const today = toLocalISO(new Date());
    return voteHistory.some((v) => v?.voteDate === today
      && /^(dai|day)/i.test(v?.interval || 'day')
      && String(v?.targetType || '').toLowerCase() === 'song'
      && (!v?.jurisdictionId || v.jurisdictionId === area.id));
  }, [voteHistory, area.id]);

  // Your playlists first, then saved ones, never twice.
  const library = useMemo(() => {
    const seen = new Set();
    const out = [];
    [...(playlists || []), ...(followedPlaylists || [])].forEach((pl) => {
      const id = pl?.playlistId || pl?.id;
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({ ...pl, id });
    });
    return out.slice(0, 8);
  }, [playlists, followedPlaylists]);

  // ── Actions ──
  const play = useCallback((song) => {
    if (isGuest) incrementGateSongCount();
    if (!song?.url) { feedback.info('This song is unavailable right now'); return; }
    requestPlay(song);
  }, [isGuest, requestPlay, feedback]);

  const playRaceEntry = useCallback(async (entry) => {
    if (isGuest) incrementGateSongCount();
    const ok = await playEntry(entry, requestPlay, 'home');
    if (!ok) feedback.info('This song is unavailable right now');
  }, [isGuest, requestPlay, feedback]);

  // ★ Song menu (⋮). Pressing the same ⋮ again closes it.
  const [songMenu, setSongMenu] = useState(null); // { song, anchor, key }
  const openSongMenu = useCallback((song, anchor) => {
    setSongMenu((current) => (
      current && current.song.id === song.id && anchor && anchor.left !== anchor.right
        && current.anchor?.trigger === anchor.trigger
        ? null
        : { song, anchor, key: Date.now() }
    ));
  }, []);
  const closeSongMenu = useCallback(() => setSongMenu(null), []);
  const requireAccount = useCallback(() => triggerGate('generic'), [triggerGate]);
  const openSong = useCallback((s) => navigate(`/song/${s.id}`), [navigate]);
  const openArtist = useCallback((s) => { if (s.artistId) navigate(`/artist/${s.artistId}`); }, [navigate]);

  const vote = () => {
    if (isGuest || !user) { triggerGate('vote'); return; }
    navigate('/voteawards');
  };

  const openRace = () => navigate(`/charts?type=song&period=daily&genre=all&place=${placeKey}`);
  const openChart = (key, period) => navigate(`/charts?type=song&period=${period}&genre=all&place=${key}`);

  // ★ Plays the spotlight playlist from a song (0 = from the top).
  const playSpotlight = (index = 0) => {
    if (!spotlight) return;
    if (isGuest) incrementGateSongCount();
    const pl = spotlight.playlist;
    requestPlayCollection?.({
      tracks: spotlight.tracks,
      playlist: { playlistId: pl.playlistId, id: pl.playlistId, name: pl.name },
      startIndex: index,
    });
  };

  // ── Race card words ──
  const leadArt = entries[0]?.artwork || null;
  let liveLine = 'Live today';
  if (race) {
    if (race.state === 'LIVE') {
      const t = formatCloseTime(race.closesAt);
      liveLine = t ? `Live · closes ${/^12:00\s?AM$/i.test(t) ? 'at midnight' : `at ${t}`}` : 'Live today';
    } else {
      liveLine = describeBoard(race).title;
    }
  }

  // Each race card (and each "Jump back in" tile) takes the colour of its own
  // artwork: a soft, blurred copy behind it, the same as the race card itself
  // and the player.
  const washOf = (art, cls = 'hm-entry__wash') => (art
    ? <span className={cls} style={{ backgroundImage: `url("${art}")` }} aria-hidden="true" />
    : null);

  // ── Race card fillers: what goes in the open spots ──
  const need = short ? 3 - entries.length : 0;
  const fillersLoading = need > 0 && (
    (leadArtistId && (leadArtist.forId !== leadArtistId || leadArtist.status === 'loading'))
    || lastWinner.areaId !== area.id || lastWinner.status === 'loading');
  let fillers = [];
  if (need > 0 && !fillersLoading) {
    const shown = new Set(entries.map((e) => String(e.id)));
    const pool = [];
    if (leadArtist.forId === leadArtistId && leadArtist.data) {
      pool.push({ kind: 'artist', key: `artist-${leadArtist.data.id}`, tag: 'Behind the #1', artist: leadArtist.data });
    }
    const w = lastWinner.song && !shown.has(String(lastWinner.song.id)) ? lastWinner.song : null;
    const winner = w && {
      kind: 'winner',
      key: `winner-${w.id}`,
      tag: w.awardDate === estDay(-1) ? 'Yesterday’s winner' : `Song of the Day · ${shortDate(w.awardDate)}`,
      song: w,
    };
    const d = fresh.find((s) => !shown.has(String(s.id)) && String(s.id) !== String(w?.id));
    const drop = d && { kind: 'drop', key: `drop-${d.id}`, tag: `Just dropped in ${area.name}`, song: d };
    pool.push(...(winnerFirst ? [winner, drop] : [drop, winner]).filter(Boolean));
    const top = artists.find((a) => a.id && String(a.id) !== String(entries[0]?.artistId));
    if (top) {
      pool.push({
        kind: 'artist',
        key: `top-${top.id}`,
        tag: 'Top artist this week',
        artist: { id: top.id, name: top.name, photo: top.artwork, area: top.homeJurisdictionName || '', bio: '', followers: null },
      });
    }
    fillers = pool.slice(0, need);
  }
  const openSpots = need > 0 && !fillersLoading ? need - fillers.length : 0;

  const fillerCard = (f) => {
    if (f.kind === 'artist') {
      const a = f.artist;
      const sub = [a.area, followersLine(a.followers)].filter(Boolean).join(' · ') || 'Artist';
      return (
        <li key={f.key} className={`hm-entry hm-entry--artist ${a.photo ? 'has-wash' : ''}`}>
          {washOf(a.photo)}
          <span className="hm-entry__rank hm-entry__rank--glyph" aria-hidden="true"><PersonGlyph size={18} /></span>
          <button type="button" className="hm-entry__art hm-entry__art--artist" onClick={() => navigate(`/artist/${a.id}`)} aria-label={`${f.tag}: ${a.name}. Open their page`}>
            {a.photo ? <img src={a.photo} alt="" /> : <span className="hm-card__empty"><PersonGlyph /></span>}
            <span className="hm-entry__tag" aria-hidden="true">{f.tag}</span>
            {a.bio && <span className="hm-entry__bio" aria-hidden="true">{a.bio}</span>}
          </button>
          <button type="button" className="hm-entry__text" onClick={() => navigate(`/artist/${a.id}`)}>
            <span className="hm-entry__label">{f.tag}</span>
            <span className="hm-entry__name">{a.name}</span>
            <span className="hm-entry__sub">{sub}</span>
          </button>
        </li>
      );
    }
    const s = f.song;
    return (
      <li key={f.key} className={`hm-entry hm-entry--extra hm-entry--${f.kind} ${s.artwork ? 'has-wash' : ''}`}>
        {washOf(s.artwork)}
        <span className="hm-entry__rank hm-entry__rank--glyph" aria-hidden="true">{f.kind === 'winner' ? <TrophyGlyph /> : <SparkGlyph />}</span>
        <button type="button" className="hm-entry__art" onClick={() => openSong(s)} aria-label={`${f.tag}: ${s.title} by ${s.artist}. Open the song`}>
          {s.artwork ? <img src={s.artwork} alt="" data-morph={`song:${s.id}`} /> : <span className="hm-card__empty"><NoteGlyph /></span>}
          <span className="hm-entry__tag" aria-hidden="true">{f.tag}</span>
        </button>
        <button type="button" className="hm-entry__text" onClick={() => openSong(s)}>
          <span className="hm-entry__label">{f.tag}</span>
          <span className="hm-entry__name">{s.title}</span>
          <span className="hm-entry__sub">{s.artist}</span>
        </button>
        <button type="button" className="hm-entry__play" onClick={() => play(s)} aria-label={`Play ${s.title} by ${s.artist}`}>
          <PlayIcon size={18} />
        </button>
      </li>
    );
  };

  const songCard = (s) => (
    <HomeSongCard
      key={s.id}
      song={s}
      onOpen={openSong}
      onPlay={play}
      onArtist={openArtist}
      onMenu={openSongMenu}
      menuOpen={songMenu?.song?.id === s.id}
    />
  );

  return (
    <Layout>
      <div className="hm">
        <RewindBanner /> {/* ★ Dec 1 – Jan 15 only */}

        {/* ── WHAT'S [AREA] PLAYING ── */}
        <section className={`hm-race ${entries.length ? '' : 'is-quiet'}`} aria-label="Today's race">
          {leadArt && <div className="hm-race__wash" style={{ backgroundImage: `url("${leadArt}")` }} aria-hidden="true" />}
          <div className="hm-race__shade" aria-hidden="true" />

          <div className="hm-race__intro">
            <div className="hm-live"><span className="hm-live__dot" aria-hidden="true" />{liveLine}</div>
            <h1 className="hm-race__title">What&rsquo;s <em>{area.name}</em> playing</h1>
            <p className="hm-race__lede">
              {race && entries.length === 0
                ? 'Nobody has scored today yet. Your vote could put the first song on the board.'
                : race?.state === 'PREVIOUS_FINAL'
                  ? 'Yesterday’s final. Today’s race starts with the first play, like or vote.'
                  : race?.state === 'PREVIOUS_CLOSING'
                    ? 'Yesterday’s race is wrapping up. Today’s starts with the first play, like or vote.'
                    : 'Today’s song race, live. One vote a day decides who tops it at midnight.'}
            </p>
          </div>

          {!race && !raceFailed ? (
            <ol className="hm-race__list" aria-busy="true">
              {[0, 1, 2].map((i) => <li key={i} className="hm-entry hm-entry--ghost" />)}
            </ol>
          ) : race ? (
            <ol className="hm-race__list">
              {entries.map((e, i) => (
                <li key={e.id} className={`hm-entry ${e.artwork ? 'has-wash' : ''}`}>
                  {washOf(e.artwork)}
                  <span className={`hm-entry__rank ${i === 0 ? 'is-first' : ''}`}>{i + 1}</span>
                  <button type="button" className="hm-entry__art" onClick={() => navigate(`/song/${e.id}`)} aria-label={`Open ${e.name}`}>
                    {e.artwork ? <img src={e.artwork} alt="" data-morph={`song:${e.id}`} /> : <span className="hm-card__empty"><NoteGlyph /></span>}
                    <span className="hm-entry__big" aria-hidden="true">{i + 1}</span>
                  </button>
                  <button type="button" className="hm-entry__text" onClick={() => navigate(`/song/${e.id}`)}>
                    <span className="hm-entry__name">{e.name}</span>
                    <span className="hm-entry__sub">{e.artistName}</span>
                  </button>
                  <button type="button" className="hm-entry__play" onClick={() => playRaceEntry(e)} aria-label={`Play ${e.name}`}>
                    <PlayIcon size={18} />
                  </button>
                </li>
              ))}
              {/* Fewer than three songs: the open spots fill with the artist
                  behind the #1, then yesterday's winner or the newest song,
                  then this week's top artist. */}
              {fillersLoading && Array.from({ length: need }, (_, i) => (
                <li key={`fill-${i}`} className="hm-entry hm-entry--ghost" aria-hidden="true" />
              ))}
              {fillers.map(fillerCard)}
              {/* Last resort, when there was nothing to fill a spot with.
                  Desktop only; phones get the note below. */}
              {openSpots > 0 && (
                <li className="hm-entry hm-entry--open" style={{ flexGrow: openSpots }}>
                  <span className="hm-entry--open__rank" aria-hidden="true">{3 - openSpots + 1}</span>
                  <span className="hm-entry--open__title">
                    {openSpots === 1 ? 'This spot is open' : 'These spots are open'}
                  </span>
                  <span className="hm-entry--open__text">
                    {entries.length === 0
                      ? 'Nobody has scored today yet. Your vote could put the first song here.'
                      : `Only ${entries.length === 1 ? 'one song has' : 'two songs have'} points so far today. Your vote could put a new song here.`}
                  </span>
                </li>
              )}
            </ol>
          ) : null}

          {/* Phones only: desktop says this in the line under the title, or in
              the open spot of the list. */}
          {race && (entries.length === 0 || openSpots > 0) && (
            <p className="hm-race__note is-phone-only">
              {entries.length === 0
                ? 'Nobody has scored today yet. Your vote could put the first song on the board.'
                : `Only ${entries.length === 1 ? 'one song has' : 'two songs have'} points so far today. Your vote could put a new song on this list.`}
            </p>
          )}
          {raceFailed && <p className="hm-race__note">Today&rsquo;s race couldn&rsquo;t load. The full race is one tap away.</p>}

          <div className="hm-race__cta">
            {signedIn && votedToday ? (
              <div className="hm-voted" role="status">
                <span className="hm-voted__tick" aria-hidden="true"><CheckGlyph /></span>
                You voted today · next race at midnight
              </div>
            ) : (
              <button type="button" className="hm-vote" onClick={vote}>
                <VoteGlyph />
                {signedIn ? 'Vote in today’s race' : 'Sign in to vote'}
              </button>
            )}
            <button type="button" className="hm-race__more" onClick={openRace}>
              See the full race <ChevronGlyph />
            </button>
          </div>
        </section>

        {/* ── SIGNED OUT: join ── */}
        {!signedIn && (
          <section className="hm-join">
            <h2>Your city, your charts</h2>
            <p>Sign in to vote, save playlists and follow artists near you.</p>
            <button type="button" onClick={() => navigate('/login')}>Sign in or join</button>
          </section>
        )}

        {/* ── JUMP BACK IN ── */}
        {signedIn && library.length > 0 && (
          <section aria-labelledby="hm-jump">
            <h2 className="hm-h2" id="hm-jump">Jump back in</h2>
            <div className="hm-jump">
              {library.map((pl) => {
                const cover = playlistCover(pl);
                return (
                  <button key={pl.id} type="button" className={`hm-tile ${cover ? 'has-wash' : ''}`} onClick={() => navigate(`/playlist/${pl.id}`)}>
                    {washOf(cover, 'hm-tile__wash')}
                    <span className="hm-tile__cover">{cover ? <img src={cover} alt="" loading="lazy" data-morph={`playlist:${pl.id}`} /> : <NoteGlyph />}</span>
                    <span className="hm-tile__name">{pl.name || 'Playlist'}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ── NEW FROM ARTISTS YOU FOLLOW ── */}
        {signedIn && following.length > 0 && (
          <section aria-labelledby="hm-follow">
            <h2 className="hm-h2" id="hm-follow">New from artists you follow</h2>
            <div className="hm-shelf">{following.map((s) => songCard({ ...s, isNew: isNewToYou(s) }))}</div>
          </section>
        )}

        {/* ── ★ TOP SONGS THIS WEEK ── */}
        {weekTop.length > 0 && (
          <section aria-labelledby="hm-week">
            <div className="hm-head">
              <h2 className="hm-h2" id="hm-week">Top songs this week</h2>
              <button type="button" className="hm-seeall" onClick={() => openChart(placeKey, 'weekly')}>See all</button>
            </div>
            <ol className="hm-top">
              {weekTop.map((s) => (
                <li key={s.id} className="hm-top__row">
                  <button type="button" className="hm-top__art" onClick={() => play(s)} aria-label={`Play ${s.title} by ${s.artist}`}>
                    {s.artwork ? <img src={s.artwork} alt="" loading="lazy" data-morph={`song:${s.id}`} /> : <span className="hm-card__empty"><NoteGlyph /></span>}
                    <span className="hm-top__play" aria-hidden="true"><PlayIcon size={16} /></span>
                  </button>
                  <span className="hm-top__rank" aria-hidden="true">{s.rank}</span>
                  <span className="hm-top__text">
                    <button type="button" className="hm-top__title" onClick={() => openSong(s)}>{s.title}</button>
                    <button type="button" className="hm-top__artist" onClick={() => openArtist(s)}>{s.artist}</button>
                  </span>
                  {hasSongMenu(s) && (
                    <button
                      type="button"
                      className={`hm-top__more ${songMenu?.song?.id === s.id ? 'is-open' : ''}`}
                      aria-label={`More options for ${s.title}`}
                      aria-haspopup="menu"
                      aria-expanded={songMenu?.song?.id === s.id}
                      onClick={(e) => { e.stopPropagation(); openSongMenu(s, anchorFromEvent(e)); }}
                    >
                      <KebabIcon />
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* ── NEW IN [AREA] ── */}
        {fresh.length > 0 && (
          <section aria-labelledby="hm-fresh">
            <h2 className="hm-h2" id="hm-fresh">New in <em>{area.name}</em></h2>
            <div className="hm-shelf">{fresh.map(songCard)}</div>
          </section>
        )}

        {/* ── ★ THE PLAYLIST SPOTLIGHT ── */}
        {spotlight && (() => {
          const pl = spotlight.playlist;
          const cover = playlistCover(pl);
          const community = pl.type === 'community';
          const meta = [community ? 'Community playlist' : 'Playlist', pl.followerCount > 0 ? followersLine(pl.followerCount) : null].filter(Boolean).join(' · ');
          return (
            <section className="hm-spot" aria-labelledby="hm-spot-name">
              {cover && <span className="hm-spot__wash" style={{ backgroundImage: `url("${cover}")` }} aria-hidden="true" />}
              <div className="hm-spot__cover">
                <button type="button" className="hm-spot__open" onClick={() => navigate(`/playlist/${pl.playlistId}`)} aria-label={`Open ${pl.name}`}>
                  {cover ? <img src={cover} alt="" data-morph={`playlist:${pl.playlistId}`} /> : <span className="hm-card__empty"><NoteGlyph /></span>}
                </button>
                <button type="button" className="hm-spot__play" onClick={() => playSpotlight(0)} aria-label={`Play ${pl.name}`}>
                  <PlayIcon size={26} />
                </button>
              </div>
              <div className="hm-spot__body">
                <p className="hm-spot__eyebrow">{community ? `The ${area.name} community’s pick` : `Popular in ${area.name}`}</p>
                <h2 className="hm-spot__name" id="hm-spot-name">{pl.name}</h2>
                <p className="hm-spot__meta">
                  {[meta, pl.creatorName && !community ? `by ${pl.creatorName}` : null, `${pl.songCount || spotlight.tracks.length} song${(pl.songCount || spotlight.tracks.length) === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
                </p>
                <ol className="hm-spot__list">
                  {spotlight.tracks.slice(0, 5).map((t, i) => (
                    <li key={`${t.id}-${i}`}>
                      <button type="button" className="hm-spot__row" onClick={() => playSpotlight(i)} aria-label={`Play ${t.title} by ${t.artist}`}>
                        <span className="hm-spot__num" aria-hidden="true">{i + 1}</span>
                        <span className="hm-spot__song"><b>{t.title}</b> · {t.artist}</span>
                        {clock(t.duration) && <span className="hm-spot__time">{clock(t.duration)}</span>}
                      </button>
                    </li>
                  ))}
                </ol>
                <button type="button" className="hm-spot__go" onClick={() => navigate(`/playlist/${pl.playlistId}`)}>Go to playlist</button>
              </div>
            </section>
          );
        })()}

        {/* ── ★ PLAYLISTS FROM [AREA] ── */}
        {placeLists.filter((p) => p.playlistId !== spotlight?.playlist?.playlistId).length > 0 && (
          <section aria-labelledby="hm-lists">
            <div className="hm-head">
              <h2 className="hm-h2" id="hm-lists">Playlists from <em>{area.name}</em></h2>
              <button type="button" className="hm-seeall" onClick={() => navigate(`/discover?type=playlist&jid=${area.id}`)}>See all</button>
            </div>
            <div className="hm-shelf">
              {placeLists.filter((p) => p.playlistId !== spotlight?.playlist?.playlistId).map((p) => {
                const arts = (p.firstFourArtworks || []).map(buildUrl).filter(Boolean);
                const own = buildUrl(p.coverImageUrl);
                return (
                  <button key={p.playlistId} type="button" className="hm-plist" onClick={() => navigate(`/playlist/${p.playlistId}`)}>
                    <span className={`hm-plist__cover ${!own && arts.length >= 2 ? 'is-mosaic' : ''}`}>
                      {own
                        ? <img src={own} alt="" loading="lazy" data-morph={`playlist:${p.playlistId}`} />
                        : arts.length >= 2
                          ? [0, 1, 2, 3].map((i) => (arts[i] ? <img key={i} src={arts[i]} alt="" loading="lazy" /> : <span key={i} />))
                          : arts[0] ? <img src={arts[0]} alt="" loading="lazy" /> : <span className="hm-card__empty"><NoteGlyph /></span>}
                    </span>
                    <span className="hm-plist__name">{p.name}</span>
                    <span className="hm-plist__sub">{[p.creatorName, `${p.songCount} song${p.songCount === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ── ★ CHARTS ── */}
        <section aria-labelledby="hm-charts">
          <h2 className="hm-h2" id="hm-charts">Charts</h2>
          <div className="hm-shelf hm-shelf--charts">
            {chartTiles(area, placeKey).map((c) => (
              <button
                key={`${c.placeKey}-${c.period}`}
                type="button"
                className="hm-chart"
                style={{ '--hm-chart': c.colour }}
                onClick={() => openChart(c.placeKey, c.period)}
              >
                <span className="hm-chart__place">{c.place}</span>
                <span className="hm-chart__title">Top songs<br />{c.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* ── ARTISTS NEAR YOU ── */}
        {artists.length > 0 && (
          <section aria-labelledby="hm-near">
            <h2 className="hm-h2" id="hm-near">Artists near you</h2>
            <div className="hm-shelf hm-shelf--artists">
              {artists.map((a) => (
                <button key={a.id} type="button" className="hm-artist" onClick={() => navigate(`/artist/${a.id}`)}>
                  <span className="hm-artist__photo">
                    {a.artwork ? <img src={a.artwork} alt="" loading="lazy" data-morph={`artist:${a.id}`} /> : <span>{(a.name || '?').charAt(0).toUpperCase()}</span>}
                  </span>
                  <span className="hm-artist__name">{a.name}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* ── AD SPACE (none for Unis Plus) ── */}
        <div className="hm-ad"><AdSlot placement="feed" /></div>
      </div>
      {/* Yesterday's winner, announced once per award */}
      {signedIn && <LastWonNotification />}
      <AuthGateSheet {...gateProps} />
      {songMenu && (
        <SongMenu
          key={songMenu.key}
          song={songMenu.song}
          anchor={songMenu.anchor}
          onClose={closeSongMenu}
          onPlayNow={play}
          isGuest={isGuest}
          onRequireAccount={requireAccount}
        />
      )}
    </Layout>
  );
};

export default HomePage;

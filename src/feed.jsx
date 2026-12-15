import React, { useState, useContext, useEffect, useCallback } from 'react';
import { PlayerContext } from './context/playercontext'; 
import { useNavigate } from 'react-router-dom';
import { apiCall } from './components/axiosInstance';
import { useAuth } from './context/AuthContext';
import { buildUrl } from './utils/buildUrl';
import Layout from './layout';
import { JumpBackIn } from './LibraryLists';
import UnisLoader from './components/UnisLoader';
import AdSlot from './components/AdSlot';
import AuthGateSheet, { useAuthGate, incrementGateSongCount } from './AuthGateSheet';
import randomRapper from './assets/randomrapper.jpeg';
import song1 from './assets/tonyfadd_paranoidbuy1get1free.mp3';
import song2 from './assets/sdboomin_waitedallnight.mp3';
import video1 from './assets/badVideo.mp4';
import songArtOne from './assets/songartworkONe.jpeg';
import songArtTwo from './assets/songartworktwo.jpeg';
import songArtThree from './assets/songartworkthree.jpeg';
import songArtFour from './assets/songartworkfour.jpeg';
import songArtFive from './assets/songartfive.jpg';
import songArtSix from './assets/songarteight.png';
import songArtNine from './assets/albumartnine.jpg';
import songArtTen from './assets/albumartten.jpeg';
import songArtEleven from './assets/rapperphotoOne.jpg';
import { JURISDICTION_NAMES, INTERVAL_IDS } from './utils/idMappings';
import LastWonNotification from './LastWonNotification';
import RankMove from './components/RankMove';
import { fetchStandings, playEntry } from './utils/standings';
import { toLocalISO } from './utils/periodBounds';
import { useReward } from './context/RewardContext';
import { useFeedback } from './context/FeedbackContext';
// ★ Dec 2026: the fresh feed (canvas "Unis feed, fresh draft"): two tabs, one race card,
// no lenses. The sections live in feedSections.jsx.
import {
  FeedHeadline, FeedTabs, RaceCard, MovingToday, NewShelf, WinnerTiles,
  WeekChart, PlaylistShelf, FollowingStream, CaughtUp,
} from './feedSections';
import { SplashHold } from './boot/bootSplash';
import SongMenu, { anchorFromEvent } from './SongMenu'; // ★ song ⋮ menu
import './feed.scss';
import { nameOf } from './utils/displayName';

// ═══════════════════════════════════════════════════════════════════
//  MODULE-SCOPE HELPERS & COMPONENTS
//
//  IMPORTANT: everything below MUST stay at module scope. Components
//  defined inside the Feed function get a new identity on every
//  render, which forces React to unmount and remount their entire
//  subtree on every state change — replaying entrance animations,
//  reloading images, and dropping focus. That was the cause of the
//  "page refreshes on every action" bug.
// ═══════════════════════════════════════════════════════════════════

// Awards are computed per jurisdiction PER GENRE, so one week produces one
// "Song of the Week" row for every genre — several rows sharing an award_date.
// /v1/awards/past is called without a genreId, so all of them come back, and
// taking the first N off the top produced two winners both dated Sept 27.
//
// This collapses the list to one row per award_date. The row kept is the one
// with the highest totalPoints (the figure awards are now decided on), falling
// back to votesCount for rows written before composite scoring.
const bestPerAwardDate = (awards) => {
  const byDate = new Map();
  awards.forEach((a) => {
    const key = a?.awardDate;
    if (!key) return;
    const held = byDate.get(key);
    if (!held) { byDate.set(key, a); return; }
    const weight = (x) => (x?.totalPoints ?? x?.weightedPoints ?? x?.votesCount ?? 0);
    if (weight(a) > weight(held)) byDate.set(key, a);
  });
  return Array.from(byDate.values())
    .sort((a, b) => (a.awardDate < b.awardDate ? 1 : -1));
};

const pickPhoto = (obj) => {
  if (!obj) return null;
  const candidate = obj.photoUrl
    || obj.imageUrl
    || obj.profilePhotoUrl
    || obj.avatarUrl
    || obj.pictureUrl
    || obj.photo
    || obj.profilePhoto
    || obj.avatar
    || obj.picture;
  return candidate ? buildUrl(candidate) : null;
};

const toApiDate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const todayInEst = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());

// ─── Active jurisdictions (matches backend hardcoded list) ───
const ACTIVE_JURISDICTIONS = [
  { id: '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3', name: 'Harlem' },
  { id: '52740de0-e4e9-4c9e-b68e-1e170f6788c4', name: 'Uptown Harlem' },
  { id: '4b09eaa2-03bc-4778-b7c2-db8b42c9e732', name: 'Downtown Harlem' },
];

// Default jurisdiction for guests (Harlem — launch market)
const DEFAULT_JURISDICTION_ID = '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3';

// ─── Dummies (module scope — fallback content) ───
const getDummyTrending = () => [
  { id: 'dummy1', title: 'Tony Fadd - Paranoid', artistData: { userId: '1', username: 'Tony Fadd' }, artworkUrl: songArtOne, mediaUrl: song1, type: 'song', score: 100, createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(), duration: 180000, explicit: false, playsToday: 45 },
  { id: 'dummy2', title: 'SD Boomin - Waited All Night', artistData: { userId: '2', username: 'SD Boomin' }, artworkUrl: songArtTwo, mediaUrl: song2, type: 'song', score: 80, createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(), duration: 210000, explicit: true, playsToday: 32 },
  { id: 'dummy3', title: 'Bad Video', artistData: { userId: '3', username: 'some guy' }, artworkUrl: songArtThree, mediaUrl: video1, type: 'video', score: 60, createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(), duration: 120000, explicit: false, playsToday: 18 },
  { id: 'dummy4', title: 'Song 4', artistData: { userId: '4', username: 'Artist 4' }, artworkUrl: songArtFour, mediaUrl: song1, type: 'song', score: 50, createdAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString(), duration: 195000, explicit: true, playsToday: 12 },
  { id: 'dummy5', title: 'Song 5', artistData: { userId: '5', username: 'Artist 5' }, artworkUrl: songArtFive, mediaUrl: song2, type: 'song', score: 40, createdAt: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString(), duration: 240000, explicit: false, playsToday: 8 }
].slice(0, 10);

const getDummyNew = () => [
  { id: 'dummy6', title: 'The Outside', artistData: { userId: '6', username: 'Artist Six' }, artworkUrl: songArtSix, mediaUrl: song1, type: 'song', score: 30, createdAt: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(), duration: 155000, explicit: false },
  { id: 'dummy7', title: 'Original Man', artistData: { userId: '7', username: 'Artist Seven' }, artworkUrl: songArtNine, mediaUrl: song2, type: 'song', score: 25, createdAt: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(), duration: 205000, explicit: true },
  { id: 'dummy8', title: 'flavorfall', artistData: { userId: '8', username: 'Artist Eight' }, artworkUrl: songArtTen, mediaUrl: song1, type: 'song', score: 20, createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(), duration: 175000, explicit: false },
  { id: 'dummy9', title: 'Golden Son', artistData: { userId: '9', username: 'Artist Nine' }, artworkUrl: songArtEleven, mediaUrl: song2, type: 'song', score: 15, createdAt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString(), duration: 188000, explicit: false },
  { id: 'dummy10', title: 'New Track', artistData: { userId: '10', username: 'Artist Ten' }, artworkUrl: songArtOne, mediaUrl: song1, type: 'song', score: 10, createdAt: new Date().toISOString(), duration: 220000, explicit: true }
].slice(0, 5);



// ═══════════════════════════════════════════════════════════════════
//  FEED
// ═══════════════════════════════════════════════════════════════════

const Feed = () => {
  const { requestPlay, requestPlayCollection } = useContext(PlayerContext);
  const { user, isGuest } = useAuth();
  const navigate = useNavigate();
  const { triggerGate, gateProps } = useAuthGate();

  const [trendingToday, setTrendingToday] = useState([]);
  const [newMedia, setNewMedia] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // ─── ★ Tabs: the place, or the artists you follow ───
  const [tab, setTab] = useState('place');
  // ─── ★ This week's chart: artists first, songs one tap away ───
  const [chartType, setChartType] = useState('artist');

  // ─── Awards-derived: timeline + artist of the week ───
  const [weeklyWinners, setWeeklyWinners] = useState([]); // up to 4 distinct weeks, newest first
  const [artistOfWeek, setArtistOfWeek] = useState(null);
  const lastWinner = weeklyWinners.length ? weeklyWinners[0] : null;

  // ─── Charts lens ───
  // A standings board (utils/standings.js): this week's songs, ranked by the
  // same formula that decides awards. Replaces the old plays-only chart.
  const [chart, setChart] = useState(null);

  // ─── Top 5 artists this week (All lens) ───
  const [topFive, setTopFive] = useState(null);
  // ★ feed #7: playlist opened as an overlay (no /playlist/:id route exists)
  const [chartLoading, setChartLoading] = useState(false);

  // ─── Playlists lens ───
  const [featuredPlaylist, setFeaturedPlaylist] = useState(null);
  const [communityPlaylists, setCommunityPlaylists] = useState([]);

  // ─── Fresh lens: upcoming (hidden until scheduling exists on backend) ───
  const [upcoming, setUpcoming] = useState([]);

  // ─── FOMO-style cards (spotlight + race + tiles + movers + drops) ───
  // Daily boards use the same standings formula as everything else.
  const [dailySongBoard, setDailySongBoard] = useState(null);
  const [dailyArtistBoard, setDailyArtistBoard] = useState(null);
  const [raceCategory, setRaceCategory] = useState('song');
  const [voteHistory, setVoteHistory] = useState([]);
  const [followingDrops, setFollowingDrops] = useState([]);
  const [likedIds, setLikedIds] = useState(() => new Set());
  const { displayedScore } = useReward() || {};
  const feedback = useFeedback();

  // ★ Song ⋮ menu — one for the whole page. `key` gives each opening a fresh menu.
  const [songMenu, setSongMenu] = useState(null); // { song, anchor, key }

  const userId = user?.userId;
  const userJurisdictionId = user?.jurisdiction?.jurisdictionId || DEFAULT_JURISDICTION_ID;

  // ─── Jurisdiction selector state ───
  const [selectedJurisdictionId, setSelectedJurisdictionId] = useState(userJurisdictionId);

  // No ad-view tracking here any more. Earnings come from the monthly
  // Community Share, which follows listening, never ad views (Google's ad
  // rules forbid paying anyone because ads were seen).

  // Update selected jurisdiction when user data loads
  useEffect(() => {
    if (userJurisdictionId) {
      setSelectedJurisdictionId(userJurisdictionId);
    }
  }, [userJurisdictionId]);

  const selectedJurisdictionName = ACTIVE_JURISDICTIONS.find(
    (j) => j.id === selectedJurisdictionId
  )?.name || 'Your Area';

  const normalizeMedia = useCallback((items) => (items || []).map(item => ({
    id: item.songId || item.videoId,
    title: item.title,
    artist: nameOf(item.artist) || 'Unknown',
    artistData: item.artist || { userId: 'unknown', username: 'Unknown' },
    artworkUrl: buildUrl(item.artworkUrl),
    mediaUrl: buildUrl(item.fileUrl),
    url: buildUrl(item.fileUrl),
    artwork: buildUrl(item.artworkUrl),
    type: item.songId ? 'song' : 'video',
    score: item.score || 0,
    artistId: item.artist?.userId || 'unknown',
    duration: item.duration || null,
    createdAt: item.createdAt || null,
    explicit: item.explicit || false,
    playsToday: item.playsToday || 0,
    playCount: item.playCount || 0
  })), []);

  // ─── Fetch last 3 Song of the Week winners (timeline + hero) ───
  // ─── plus Artist of the Week — fires on jurisdiction change ───
  useEffect(() => {
    if (!selectedJurisdictionId) return;

    const fetchAwardsData = async () => {
      const today = new Date();
      today.setDate(today.getDate() - 1);
      const sixtyDaysAgo = new Date(today);
      sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

      const baseParams = `startDate=${toApiDate(sixtyDaysAgo)}&endDate=${toApiDate(today)}&jurisdictionId=${selectedJurisdictionId}&intervalId=${INTERVAL_IDS['weekly']}`;

      // Same defensive filter LastWonNotification uses — reject future-dated
      // awards that leak through from the UTC-midnight cron.
      const cutoff = todayInEst();

      try {
        const [songAwardsRes, artistAwardsRes] = await Promise.all([
          apiCall({ method: 'get', url: `/v1/awards/past?type=song&${baseParams}` }),
          apiCall({ method: 'get', url: `/v1/awards/past?type=artist&${baseParams}` }),
        ]);

        // ── Songs of the week timeline (up to 4 distinct weeks, newest first) ──
        const songAwards = bestPerAwardDate(
          (songAwardsRes.data || [])
            .filter((a) => !a?.awardDate || a.awardDate <= cutoff)
            .filter((a) => a?.song)
        );

        setWeeklyWinners(
          songAwards.slice(0, 4).map((award) => ({
            awardId: award.awardId,
            awardDate: award.awardDate,
            songId: award.song.songId || award.targetId,
            title: award.song.title || 'Unknown',
            artworkUrl: buildUrl(award.song.artworkUrl),
            artistName: nameOf(award.song.artist) || 'Unknown',
            artistId: award.song.artist?.userId,
            fileUrl: buildUrl(award.song.fileUrl),
          }))
        );

        // ── Artist of the week (most recent week's leading artist) ──
        // Same genre-fan-out problem: without the collapse, [0] was whichever
        // genre's winner happened to sort first for the latest date.
        const artistAwards = bestPerAwardDate(
          (artistAwardsRes.data || [])
            .filter((a) => !a?.awardDate || a.awardDate <= cutoff)
            .filter((a) => a?.user)
        );

        if (artistAwards.length) {
          const award = artistAwards[0];
          setArtistOfWeek({
            awardId: award.awardId,
            userId: award.user.userId || award.targetId,
            username: award.user.username || 'Unknown',
            photoUrl: pickPhoto(award.user),
            votesCount: award.votesCount || 0,
            awardDate: award.awardDate,
          });
        } else {
          setArtistOfWeek(null);
        }
      } catch (err) {
        // Hero falls back to particles, timeline/artist sections hide
        console.error('[Feed] awards fetch failed (timeline + artist of week hidden):', err);
        setWeeklyWinners([]);
        setArtistOfWeek(null);
      }
    };

    fetchAwardsData();
  }, [selectedJurisdictionId]);

  // ─── Fetch main feed data — fires on mount AND when jurisdiction changes ───
  // No longer requires userId — guests get feed with default jurisdiction
  useEffect(() => {
    if (!selectedJurisdictionId) return;

    const fetchMediaData = async () => {
      setLoading(true);
      setError('');
      try {
        const jId = selectedJurisdictionId;

        // The two /v1/awards/leaderboards calls that used to be in this list
        // were removed: nothing on the feed shows their result, and when the
        // backend was slow to answer them (over axios's 10s limit) this whole
        // Promise.all failed and the feed dropped to demo content. Winners on
        // the feed come from /v1/awards/past above.
        const [trendingTodayRes, newRes] = await Promise.all([
          apiCall({ method: 'get', url: `/v1/media/trending/today?jurisdictionId=${jId}&limit=10` }),
          apiCall({ method: 'get', url: `/v1/media/new?jurisdictionId=${jId}&limit=5` }),
        ]);

        setTrendingToday(normalizeMedia(trendingTodayRes.data || []));
        setNewMedia(normalizeMedia(newRes.data || []));

      } catch (err) {
        console.error('Media load error:', err);
        setError('Feed unavailable—showing demo content.');
      } finally {
        setLoading(false);
      }
    };

    fetchMediaData();
  }, [selectedJurisdictionId, normalizeMedia]);

  // ─── This week's song chart — lazy, when the chart flips to Songs ───
  // chartFetchedFor caches per jurisdiction so flipping back and forth
  // never refires the request.
  const chartFetchedFor = React.useRef(null);
  useEffect(() => {
    if (chartType !== 'song' || !selectedJurisdictionId) return;
    if (chartFetchedFor.current === selectedJurisdictionId) return;

    const fetchChart = async () => {
      setChartLoading(true);
      try {
        const board = await fetchStandings({
          type: 'song',
          jurisdictionId: selectedJurisdictionId,
          genre: 'all',
          period: 'weekly',
          limit: 10,
        });
        setChart(board);
        chartFetchedFor.current = selectedJurisdictionId;
        console.info(`[Feed] chart loaded: ${board.entries.length} entries, state=${board.state}`);
      } catch (err) {
        console.error('[Feed] chart fetch failed (empty state shown):', err);
        setChart(null);
        chartFetchedFor.current = selectedJurisdictionId; // don't hammer a failing endpoint
      } finally {
        setChartLoading(false);
      }
    };

    fetchChart();
  }, [chartType, selectedJurisdictionId]);

  // ─── Top 5 artists this week — kept out of the main Promise.all so a slow
  //     ranking query can never drop the whole feed to demo content.
  useEffect(() => {
    if (!selectedJurisdictionId) return undefined;
    let cancelled = false;
    fetchStandings({ type: 'artist', jurisdictionId: selectedJurisdictionId, genre: 'all', period: 'weekly', limit: 5 })
      .then((board) => { if (!cancelled) setTopFive(board); })
      .catch((err) => {
        console.error('[Feed] top five fetch failed (section hidden):', err?.message || err);
        if (!cancelled) setTopFive(null);
      });
    return () => { cancelled = true; };
  }, [selectedJurisdictionId]);

  // ─── Today's song race — feeds the spotlight leader, the race bubbles,
  //     the countdown tile and the "Today" movers. Its own effect so a slow
  //     ranking query never holds up the rest of the feed.
  useEffect(() => {
    if (!selectedJurisdictionId) return undefined;
    let cancelled = false;
    setDailySongBoard(null);
    fetchStandings({ type: 'song', jurisdictionId: selectedJurisdictionId, genre: 'all', period: 'daily', limit: 50 })
      .then((board) => {
        if (cancelled) return;
        setDailySongBoard(board);
        console.info(`[Feed] daily song race loaded: ${board.entries.length} entries, state=${board.state}`);
      })
      .catch((err) => {
        console.error('[Feed] daily song race fetch failed (race shows empty):', err?.message || err);
        if (!cancelled) setDailySongBoard({ state: 'LIVE', entries: [], closesAt: null });
      });
    return () => { cancelled = true; };
  }, [selectedJurisdictionId]);

  // ─── Today's artist race — only once someone flips the race to Artists ───
  useEffect(() => {
    if (raceCategory !== 'artist' || !selectedJurisdictionId) return undefined;
    let cancelled = false;
    setDailyArtistBoard(null);
    fetchStandings({ type: 'artist', jurisdictionId: selectedJurisdictionId, genre: 'all', period: 'daily', limit: 50 })
      .then((board) => { if (!cancelled) setDailyArtistBoard(board); })
      .catch((err) => {
        console.error('[Feed] daily artist race fetch failed (race shows empty):', err?.message || err);
        if (!cancelled) setDailyArtistBoard({ state: 'LIVE', entries: [], closesAt: null });
      });
    return () => { cancelled = true; };
  }, [raceCategory, selectedJurisdictionId]);

  // ─── Your votes — marks "Your vote" in the race and fills the votes tile ───
  useEffect(() => {
    if (!userId) { setVoteHistory([]); return undefined; }
    let cancelled = false;
    apiCall({ method: 'get', url: '/v1/vote/history?limit=20', useCache: false })
      .then((res) => { if (!cancelled) setVoteHistory(Array.isArray(res.data) ? res.data : []); })
      .catch((err) => {
        console.error('[Feed] vote history fetch failed (vote marks hidden):', err?.message || err);
        if (!cancelled) setVoteHistory([]);
      });
    return () => { cancelled = true; };
  }, [userId]);

  // ─── New songs from artists you follow (last 7 days, newest per artist) ───
  useEffect(() => {
    if (!userId) { setFollowingDrops([]); return undefined; }
    let cancelled = false;
    apiCall({ method: 'get', url: '/v1/media/following/new?days=7&limit=12', useCache: false })
      .then((res) => {
        if (cancelled) return;
        const raw = Array.isArray(res.data) ? res.data : [];
        const songs = normalizeMedia(raw).map((song, i) => ({ ...song, artistPhoto: pickPhoto(raw[i]?.artist) }));
        setFollowingDrops(songs);
      })
      .catch((err) => {
        console.error('[Feed] following drops fetch failed (row hidden):', err?.message || err);
        if (!cancelled) setFollowingDrops([]);
      });
    return () => { cancelled = true; };
  }, [userId, normalizeMedia]);

  // ─── Playlists rising (official + community) ───
  const playlistsFetchedFor = React.useRef(null);
  useEffect(() => {
    if (!selectedJurisdictionId) return;
    if (playlistsFetchedFor.current === selectedJurisdictionId) return;

    const fetchPlaylists = async () => {
      try {
        const [officialRes, communityRes] = await Promise.all([
          apiCall({ method: 'get', url: `/v1/playlists/official` }),
          apiCall({ method: 'get', url: `/v1/playlists/community/${selectedJurisdictionId}` }),
        ]);

        const official = officialRes.data || [];
        const community = (communityRes.data || [])
          .slice()
          .sort((a, b) => (b.followerCount || 0) - (a.followerCount || 0));

        // Featured = latest official (curated) playlist, else top community
        setFeaturedPlaylist(official.length ? official[0] : (community.length ? community[0] : null));
        setCommunityPlaylists(
          official.length ? community : community.slice(1)
        );
        playlistsFetchedFor.current = selectedJurisdictionId;
        console.info(`[Feed] playlists loaded: ${official.length} official, ${community.length} community`);
      } catch (err) {
        console.error('[Feed] playlists fetch failed (empty state shown):', err);
        setFeaturedPlaylist(null);
        setCommunityPlaylists([]);
        playlistsFetchedFor.current = selectedJurisdictionId;
      }
    };

    fetchPlaylists();
  }, [selectedJurisdictionId]);

  // ─── Upcoming releases ("Drops Fri" in New in [place]) ───
  // Backend endpoint doesn't exist yet; section stays hidden until it does.
  const upcomingFetchedFor = React.useRef(null);
  useEffect(() => {
    if (!selectedJurisdictionId) return;
    if (upcomingFetchedFor.current === selectedJurisdictionId) return;

    const fetchUpcoming = async () => {
      try {
        const res = await apiCall({
          method: 'get',
          url: `/v1/media/upcoming?jurisdictionId=${selectedJurisdictionId}&limit=5`,
        });
        setUpcoming(Array.isArray(res.data) ? res.data : []);
      } catch {
        // Expected until song scheduling ships on the backend
        console.warn('[Feed] /v1/media/upcoming unavailable (Dropping Soon hidden)');
        setUpcoming([]);
      } finally {
        upcomingFetchedFor.current = selectedJurisdictionId;
      }
    };

    fetchUpcoming();
  }, [selectedJurisdictionId]);

  // ─── ★ Which Following songs you've already liked (only once the tab opens) ───
  useEffect(() => {
    if (tab !== 'following' || !userId || !followingDrops.length) return undefined;
    let cancelled = false;
    Promise.all(followingDrops.map((d) => apiCall({
      method: 'get', url: `/v1/media/song/${d.id}/is-liked?userId=${userId}`, useCache: false,
    }).then((res) => (res.data?.isLiked ? d.id : null)).catch(() => null)))
      .then((ids) => { if (!cancelled) setLikedIds(new Set(ids.filter(Boolean))); });
    return () => { cancelled = true; };
  }, [tab, userId, followingDrops]);

  const handleSongNav = useCallback((mediaId, type = 'song') => navigate(`/${type}/${mediaId}`), [navigate]);
  const handleArtistNav = useCallback((artistId) => navigate(`/artist/${artistId}`), [navigate]);
  // Playlists open their own page. (Feed #7's blank screen came from this
  // route not existing yet — /playlist/:playlistId is now a real page.)
  const handlePlaylistNav = useCallback((playlistId) => navigate(`/playlist/${playlistId}`), [navigate]);

  const handlePlayMedia = useCallback(async (e, media) => {
    e.stopPropagation();

    // Track guest listening for the AuthGateSheet nudge.
    // Real logged-in play tracking now happens inside Player.jsx after
    // the listener reaches the playback threshold.
    if (isGuest) {
      incrementGateSongCount();
    }

    let playMediaObj = media;

    if (media.type === 'artist') {
      try {
        const defaultRes = await apiCall({
          method: 'get',
          url: `/v1/users/${media.artistData.userId}/default-song`,
        });

        playMediaObj = {
          type: 'song',
          id: defaultRes.data.songId,
          songId: defaultRes.data.songId,
          url: buildUrl(defaultRes.data.fileUrl) || song1,
          fileUrl: buildUrl(defaultRes.data.fileUrl) || song1,
          title: defaultRes.data.title || 'Default Track',
          artist: nameOf(media.artistData) || media.artist,
          artistId: media.artistData?.userId,
          artwork: buildUrl(defaultRes.data.artworkUrl) || media.artworkUrl,
          artworkUrl: buildUrl(defaultRes.data.artworkUrl) || media.artworkUrl,
        };
      } catch (err) {
        console.error('Default song fetch error:', err);
        // Nothing to play: say so rather than starting the placeholder track,
        // which sounded like a bug ("why is this not their song?").
        feedback.info(`${nameOf(media.artistData) || media.artist || 'This artist'} hasn\u2019t picked a song to feature yet`);
        return;
      }
    }

    requestPlay(playMediaObj);
  }, [isGuest, requestPlay, feedback]);

  // Play a board entry (song, or an artist's default song). Plays are counted
  // by the Player after real listening, never here.
  // ★ ⋮ on a card: opens its menu; pressing the same ⋮ again closes it.
  const openSongMenu = useCallback((song, anchor) => {
    setSongMenu((current) => (
      current && current.song.id === song.id && anchor && anchor.left !== anchor.right
        && current.anchor?.trigger === anchor.trigger
        ? null
        : { song, anchor, key: Date.now() }
    ));
  }, []);
  const closeSongMenu = useCallback(() => setSongMenu(null), []);

  // ★ "Play next" / "Add to queue" with nothing queued: just play it.
  const playFromMenu = useCallback((song) => {
    if (isGuest) {
      incrementGateSongCount();
    }
    requestPlay(song);
  }, [isGuest, requestPlay]);
  const requireAccount = useCallback(() => triggerGate('generic'), [triggerGate]);
  const menuSongId = songMenu?.song?.id;

  const handlePlayChartEntry = useCallback(async (e, entry) => {
    e.stopPropagation();
    if (isGuest) {
      incrementGateSongCount();
    }
    const played = await playEntry(entry, requestPlay, 'feed');
    if (!played) {
      feedback.info(`${entry?.name || 'This artist'} hasn\u2019t picked a song to feature yet`);
    }
  }, [isGuest, requestPlay, feedback]);

  // ★ The place picker in the headline (FeedSpotlight) changes the whole feed.
  const handlePlaceChange = useCallback((id) => {
    if (id) setSelectedJurisdictionId(id);
  }, []);

  // ★ This week's winners: play the Song of the Week.
  const handlePlayWinner = useCallback(async (w) => {
    if (isGuest) incrementGateSongCount();
    let fileUrl = w.fileUrl;
    if (!fileUrl) {
      try {
        const res = await apiCall({ method: 'get', url: `/v1/media/song/${w.songId}` });
        fileUrl = buildUrl(res.data?.fileUrl);
      } catch (err) {
        console.error('[Feed] winner song load failed:', err?.message || err);
      }
    }
    const played = await playEntry({
      type: 'song', id: w.songId, name: w.title, artistName: w.artistName, artistId: w.artistId,
      artwork: w.artworkUrl, fileUrl,
    }, requestPlay, 'feed');
    if (!played) feedback.info(`${w.title} is unavailable right now`);
  }, [isGuest, requestPlay, feedback]);

  // Vote CTA — gates for guests
  const handleVoteClick = useCallback((e) => {
    e.stopPropagation();
    if (isGuest) {
      triggerGate('vote');
      return;
    }
    navigate('/voteawards');
  }, [isGuest, triggerGate, navigate]);

  // ★ Song ⋮ menu from a list row, and the Following tab's + (opens on "Save to playlist").
  const handleRowMenu = useCallback((e, item) => {
    e.stopPropagation();
    openSongMenu(item, anchorFromEvent(e));
  }, [openSongMenu]);
  const handleAddToPlaylist = useCallback((e, item) => {
    e.stopPropagation();
    if (isGuest) { triggerGate('generic'); return; }
    setSongMenu({ song: item, anchor: anchorFromEvent(e), key: Date.now(), view: 'playlist' });
  }, [isGuest, triggerGate]);

  // ★ Like a song from the Following tab.
  const handleLike = useCallback(async (song) => {
    if (isGuest || !userId) { triggerGate('generic'); return; }
    const was = likedIds.has(song.id);
    const flip = (on) => setLikedIds((cur) => {
      const next = new Set(cur);
      if (on) next.add(song.id); else next.delete(song.id);
      return next;
    });
    flip(!was);
    try {
      await apiCall({ method: was ? 'delete' : 'post', url: `/v1/media/song/${song.id}/like?userId=${userId}` });
      feedback.success(was ? `Removed ${song.title} from your likes` : `Added ${song.title} to Liked Songs`);
    } catch (err) {
      flip(was);
      console.error('[Feed] like failed:', err?.message || err);
      feedback.error('Couldn\u2019t update your likes. Try again.');
    }
  }, [isGuest, userId, likedIds, triggerGate, feedback]);

  const trendingTodayList = trendingToday.length ? trendingToday.slice(0, 10) : getDummyTrending();
  const newMediaList = newMedia.length ? newMedia.slice(0, 5) : getDummyNew();
  // ★ Moving today: trending (plays) with each song's move in today's race.
  const movingList = trendingTodayList.slice(0, 5);
  const movementFor = (id) => {
    const hit = (dailySongBoard?.entries || []).find((e) => e.id === id);
    return hit && (hit.movement || hit.isNew) ? { movement: hit.movement, isNew: hit.isNew } : null;
  };
  const playAllMoving = () => {
    const tracks = movingList.filter((i) => i.type === 'song' && i.url);
    if (!tracks.length) { feedback.info('Nothing to play yet'); return; }
    if (isGuest) incrementGateSongCount();
    requestPlayCollection?.({ tracks, title: `Moving today in ${selectedJurisdictionName}` });
  };
  // Charts NEVER fall back to demo content — an honest empty state
  // builds more trust at launch than fake rankings. Only entries that scored.
  const chartEntries = chart ? chart.entries.filter((e) => e.points > 0).slice(0, 5) : [];
  const topFiveEntries = topFive ? topFive.entries.filter((e) => e.points > 0).slice(0, 5) : [];
  const playlistList = [featuredPlaylist, ...communityPlaylists]
    .filter((p, i, all) => p && all.findIndex((q) => q?.playlistId === p.playlistId) === i)
    .slice(0, 6);
  const otherPlace = ACTIVE_JURISDICTIONS.find((j) => j.id !== selectedJurisdictionId);
  const newFollowing = followingDrops.filter((d) => d.createdAt && Date.now() - new Date(d.createdAt).getTime() < 86400000).length;
  const placeKey = JURISDICTION_NAMES[selectedJurisdictionId] || 'harlem';
  const openChart = (type) => navigate(`/charts?type=${type}&period=weekly&genre=all&place=${placeKey}`);

  // ─── Today's votes in this jurisdiction (daily races, voter's local day).
  //     Rows written before the history carried a jurisdiction count anywhere.
  const todayIso = toLocalISO(new Date());
  const todaysVotes = voteHistory.filter((v) =>
    v?.voteDate === todayIso
    && /^(dai|day)/i.test(v?.interval || 'day')
    && (!v?.jurisdictionId || v.jurisdictionId === selectedJurisdictionId));
  const isVoteType = (v, type) => String(v?.targetType || '').toLowerCase() === type;
  const votedSongToday = todaysVotes.some((v) => isVoteType(v, 'song'));
  const votedArtistToday = todaysVotes.some((v) => isVoteType(v, 'artist'));
  const openRaceEntry = (entry) => (
    raceCategory === 'artist' ? handleArtistNav(entry.id) : handleSongNav(entry.id, 'song')
  );
  const openStandings = () => navigate(`/charts?type=${raceCategory}&period=daily&genre=all&place=${placeKey}`);

  if (loading) return (
    <Layout backgroundImage={randomRapper}>
      <div className="feed-loading">
        {/* On a cold start the launch splash covers this and stays until the
            feed has its data, so the splash hands over to a full feed. */}
        <SplashHold />
        <UnisLoader label="Loading your feed..." />
      </div>
    </Layout>
  );

  return (
    <Layout backgroundImage={randomRapper}>
      <div className="feed-content-wrapper">
        {error && <div className="feed-error">{error}</div>}
        <main className="feed fs-page">
          <FeedHeadline
            placeName={selectedJurisdictionName}
            places={ACTIVE_JURISDICTIONS}
            placeId={selectedJurisdictionId}
            onPlaceChange={handlePlaceChange}
          >
            <FeedTabs tab={tab} onTab={setTab} placeName={selectedJurisdictionName} newCount={newFollowing} />
          </FeedHeadline>

          <div id="fs-panel" role="tabpanel" aria-labelledby={tab === 'place' ? 'fs-tab-place' : 'fs-tab-following'}>
            {tab === 'place' ? (
              <>
                {/* Today's race (songs and artists, plus your day) beside what's moving */}
                <div className="fs-pair">
                  <RaceCard
                    placeName={selectedJurisdictionName}
                    category={raceCategory}
                    onCategory={setRaceCategory}
                    board={raceCategory === 'artist' ? dailyArtistBoard : dailySongBoard}
                    votedSong={votedSongToday}
                    votedArtist={votedArtistToday}
                    isGuest={isGuest}
                    score={displayedScore ?? user?.score}
                    level={user?.level}
                    onVote={handleVoteClick}
                    onOpenEntry={openRaceEntry}
                    onStandings={openStandings}
                  />
                  <MovingToday
                    placeName={selectedJurisdictionName}
                    items={movingList}
                    movementFor={movementFor}
                    onPlayAll={playAllMoving}
                    onPlay={handlePlayMedia}
                    onOpen={(item) => handleSongNav(item.id, item.type)}
                    onMenu={handleRowMenu}
                    menuSongId={menuSongId}
                  />
                </div>

                <NewShelf
                  placeName={selectedJurisdictionName}
                  released={newMediaList}
                  upcoming={upcoming}
                  onOpen={(item) => handleSongNav(item.id, item.type)}
                  onPlay={handlePlayMedia}
                />

                {/* AD SPACE (none for Unis Plus) */}
                <AdSlot placement="feed" />

                <div className="fs-pair">
                  <WinnerTiles
                    placeName={selectedJurisdictionName}
                    song={lastWinner}
                    artist={artistOfWeek}
                    onSong={(id) => handleSongNav(id, 'song')}
                    onArtist={handleArtistNav}
                    onPlay={handlePlayWinner}
                    onAward={(id) => navigate(`/award/${id}`)}
                    onSeeAll={() => navigate(`/charts?tab=winners&type=song&period=weekly&genre=all&place=${placeKey}`)}
                  />
                  {topFiveEntries.length > 0 && (
                    <WeekChart
                      type={chartType}
                      onType={setChartType}
                      entries={chartType === 'artist' ? topFiveEntries : chartEntries}
                      loading={chartType === 'song' && chartLoading}
                      onOpen={(entry) => (chartType === 'artist' ? handleArtistNav(entry.id) : handleSongNav(entry.id, 'song'))}
                      onPlay={handlePlayChartEntry}
                      onFull={() => openChart(chartType)}
                    />
                  )}
                </div>

                <PlaylistShelf playlists={playlistList} onOpen={(p) => handlePlaylistNav(p.playlistId)} />

                <CaughtUp
                  check
                  title={`You\u2019re all caught up in ${selectedJurisdictionName}`}
                  text="New plays and votes update this page all day."
                  actions={[
                    ...(otherPlace ? [{ label: `Try ${otherPlace.name}`, onClick: () => handlePlaceChange(otherPlace.id) }] : []),
                    { label: 'Discover', onClick: () => navigate('/discover') },
                  ]}
                />
              </>
            ) : (
              <div className="fs-following">
                <FollowingStream
                  drops={followingDrops}
                  isGuest={isGuest}
                  likedIds={likedIds}
                  onSignUp={() => triggerGate('generic')}
                  onPlay={handlePlayMedia}
                  onOpen={(d) => handleSongNav(d.id, 'song')}
                  onArtist={handleArtistNav}
                  onLike={handleLike}
                  onAdd={handleAddToPlaylist}
                  onFind={() => navigate(`/discover?type=artist&jid=${selectedJurisdictionId}`)}
                >
                  {/* Jump back in: Liked Songs and what you played last */}
                  <JumpBackIn />
                </FollowingStream>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Only show LastWonNotification for logged-in users */}
      {!isGuest && <LastWonNotification />}

      {/* Auth gate bottom sheet — triggered when guest taps Vote */}

      <AuthGateSheet {...gateProps} />

      {/* ★ Song ⋮ menu (Play next · Add to queue · Save to playlist · Download · Share) */}
      {songMenu && (
        <SongMenu
          key={songMenu.key}
          song={songMenu.song}
          anchor={songMenu.anchor}
          onClose={closeSongMenu}
          onPlayNow={playFromMenu}
          isGuest={isGuest}
          onRequireAccount={requireAccount}
          initialView={songMenu.view || 'menu'}
        />
      )}
    </Layout>
  );
};

export default Feed;
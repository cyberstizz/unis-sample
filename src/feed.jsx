import React, { useState, useContext, useEffect, useCallback } from 'react';
import { PlayerContext } from './context/playercontext';
import { useNavigate } from 'react-router-dom';
import { apiCall } from './components/axiosInstance';
import { useAuth } from './context/AuthContext';
import { buildUrl } from './utils/buildUrl';
import Layout from './layout';
import { JumpBackIn } from './LibraryLists';
import AdSlot from './components/AdSlot';
import AuthGateSheet, { useAuthGate, incrementGateSongCount } from './AuthGateSheet';
import { JURISDICTION_NAMES, INTERVAL_IDS } from './utils/idMappings';
import LastWonNotification from './LastWonNotification';
import { fetchStandings, playEntry } from './utils/standings';
import { fetchRace } from './utils/raceView';
import { toLocalISO } from './utils/periodBounds';
import { useReward } from './context/RewardContext';
import { useFeedback } from './context/FeedbackContext';
// ★ Dec 2026: the "Music first" feed (canvas "Unis Home and Feed, music first").
// The headline is the tabs, the painted race opens the page, nothing is boxed.
// The sections live in feedSections.jsx; the race's rules in utils/raceView.js.
import {
  FeedHeadline, FeedSkeleton, RaceCard, MovingToday, NewShelf, Winners,
  WeekChart, PlaylistShelf, FollowingStream, FeedEnd,
} from './feedSections';
import { SplashHold } from './boot/bootSplash';
import SongMenu, { anchorFromEvent } from './SongMenu'; // ★ song ⋮ menu
import './feed.scss';
import { nameOf } from './utils/displayName';

// ═══════════════════════════════════════════════════════════════════
//  MODULE-SCOPE HELPERS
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

/** A standings entry (race, chart, yesterday's plays) as a playable song item. */
const entryToItem = (e) => ({
  id: e.id,
  songId: e.id,
  type: 'song',
  title: e.name,
  artist: e.artistName,
  artistId: e.artistId,
  artistData: { userId: e.artistId, username: e.artistName },
  artworkUrl: e.artwork,
  artwork: e.artwork,
  url: e.fileUrl || null,
  mediaUrl: e.fileUrl || null,
  fileUrl: e.fileUrl || null,
  source: 'feed',
});

// ─── Active jurisdictions (matches backend hardcoded list) ───
const ACTIVE_JURISDICTIONS = [
  { id: '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3', name: 'Harlem' },
  { id: '52740de0-e4e9-4c9e-b68e-1e170f6788c4', name: 'Uptown Harlem' },
  { id: '4b09eaa2-03bc-4778-b7c2-db8b42c9e732', name: 'Downtown Harlem' },
];

// Default jurisdiction for guests (Harlem — launch market)
const DEFAULT_JURISDICTION_ID = '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3';

// ═══════════════════════════════════════════════════════════════════
//  FEED
// ═══════════════════════════════════════════════════════════════════

const Feed = () => {
  const {
    requestPlay, requestPlayCollection, currentMedia, isPlaying, togglePlayPause, loadPlaylistDetails,
  } = useContext(PlayerContext);
  const { user, isGuest } = useAuth();
  const navigate = useNavigate();
  const { triggerGate, gateProps } = useAuthGate();

  const [trendingToday, setTrendingToday] = useState([]);
  const [newMedia, setNewMedia] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // ─── ★ Tabs: the place, or the artists you follow ───
  const [tab, setTab] = useState('place');
  // ─── ★ This week's chart: songs first, the same order as the race ───
  const [chartType, setChartType] = useState('song');

  // ─── Awards-derived: the latest Song and Artist of the Week ───
  const [weeklyWinners, setWeeklyWinners] = useState([]); // up to 4 distinct weeks, newest first
  const [artistOfWeek, setArtistOfWeek] = useState(null);
  const lastWinner = weeklyWinners.length ? weeklyWinners[0] : null;

  // ─── This week's chart: both boards, so the card only hides when BOTH are empty ───
  const [weekSongs, setWeekSongs] = useState(null);
  const [weekArtists, setWeekArtists] = useState(null);

  // ─── Playlists ───
  const [featuredPlaylist, setFeaturedPlaylist] = useState(null);
  const [communityPlaylists, setCommunityPlaylists] = useState([]);
  const [playlistBusy, setPlaylistBusy] = useState(null); // playlistId while its songs load

  // ─── Upcoming releases (hidden until scheduling exists on backend) ───
  const [upcoming, setUpcoming] = useState([]);

  // ─── Today's races (same standings formula as everything else) ───
  const [dailySongBoard, setDailySongBoard] = useState(null);
  const [dailyArtistBoard, setDailyArtistBoard] = useState(null);
  const [raceCategory, setRaceCategory] = useState('song');
  const [raceFailed, setRaceFailed] = useState({ song: false, artist: false });
  const [raceTry, setRaceTry] = useState(0);
  const [voteHistory, setVoteHistory] = useState([]);
  const [followingDrops, setFollowingDrops] = useState([]);
  const [likedIds, setLikedIds] = useState(() => new Set());
  const { displayedScore } = useReward() || {};
  const feedback = useFeedback();

  // ★ Song ⋮ menu — one for the whole page. `key` gives each opening a fresh menu.
  const [songMenu, setSongMenu] = useState(null); // { song, anchor, key }

  const userId = user?.userId;
  const userJurisdictionId = user?.jurisdiction?.jurisdictionId || DEFAULT_JURISDICTION_ID;

  // The song the player has right now: marked in every list on the page.
  const nowId = currentMedia?.id ?? currentMedia?.songId ?? null;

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

  // ─── The latest Song of the Week + Artist of the Week — fires on jurisdiction change ───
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
        console.error('[Feed] awards fetch failed (winners hidden):', err);
        setWeeklyWinners([]);
        setArtistOfWeek(null);
      }
    };

    fetchAwardsData();
  }, [selectedJurisdictionId]);

  // ─── Main feed data — fires on mount, on jurisdiction change, and on "Try again" ───
  // No longer requires userId — guests get feed with default jurisdiction.
  // A failure shows an honest notice with a retry. It never fills in demo songs.
  useEffect(() => {
    if (!selectedJurisdictionId) return;

    const fetchMediaData = async () => {
      setLoading(true);
      setLoadFailed(false);
      try {
        const jId = selectedJurisdictionId;

        // The two /v1/awards/leaderboards calls that used to be in this list
        // were removed: nothing on the feed shows their result, and when the
        // backend was slow to answer them (over axios's 10s limit) this whole
        // Promise.all failed. Winners on the feed come from /v1/awards/past above.
        const [trendingTodayRes, newRes] = await Promise.all([
          apiCall({ method: 'get', url: `/v1/media/trending/today?jurisdictionId=${jId}&limit=10` }),
          apiCall({ method: 'get', url: `/v1/media/new?jurisdictionId=${jId}&limit=5` }),
        ]);

        setTrendingToday(normalizeMedia(trendingTodayRes.data || []));
        setNewMedia(normalizeMedia(newRes.data || []));
      } catch (err) {
        console.error('[Feed] media load failed (notice + retry shown):', err?.message || err);
        setTrendingToday([]);
        setNewMedia([]);
        setLoadFailed(true);
      } finally {
        setLoading(false);
      }
    };

    fetchMediaData();
  }, [selectedJurisdictionId, normalizeMedia, reloadKey]);

  // ─── This week's chart: songs and artists. Kept out of the main load so a
  //     slow ranking query can never hold up the rest of the feed.
  useEffect(() => {
    if (!selectedJurisdictionId) return undefined;
    let cancelled = false;
    setWeekSongs(null);
    setWeekArtists(null);
    const load = (type, set) => fetchStandings({ type, jurisdictionId: selectedJurisdictionId, genre: 'all', period: 'weekly', limit: 5 })
      .then((board) => {
        if (cancelled) return;
        set(board);
        console.info(`[Feed] weekly ${type} chart loaded: ${board.entries.length} entries, state=${board.state}`);
      })
      .catch((err) => {
        console.error(`[Feed] weekly ${type} chart fetch failed (shown empty):`, err?.message || err);
        if (!cancelled) set({ state: 'LIVE', entries: [] });
      });
    load('song', setWeekSongs);
    load('artist', setWeekArtists);
    return () => { cancelled = true; };
  }, [selectedJurisdictionId]);

  const placeKey = JURISDICTION_NAMES[selectedJurisdictionId] || 'harlem';

  // ─── Today's song race — feeds the race and, before today's first play,
  //     "Yesterday's most played". Its own effect so a slow ranking query
  //     never holds up the rest of the feed. Until someone scores, the board
  //     is the last finished race; a place with no songs gets Harlem's.
  useEffect(() => {
    if (!selectedJurisdictionId) return undefined;
    let cancelled = false;
    setDailySongBoard(null);
    setRaceFailed((f) => ({ ...f, song: false }));
    fetchRace({ type: 'song', place: { id: selectedJurisdictionId, name: selectedJurisdictionName, key: placeKey } })
      .then((board) => {
        if (cancelled) return;
        setDailySongBoard(board);
        console.info(`[Feed] daily song race loaded: ${board.entries.length} entries, state=${board.state}`);
      })
      .catch((err) => {
        console.error('[Feed] daily song race fetch failed (retry shown):', err?.message || err);
        if (!cancelled) setRaceFailed((f) => ({ ...f, song: true }));
      });
    return () => { cancelled = true; };
  }, [selectedJurisdictionId, selectedJurisdictionName, placeKey, raceTry]);

  // ─── Today's artist race — only once someone flips the race to Artists ───
  useEffect(() => {
    if (raceCategory !== 'artist' || !selectedJurisdictionId) return undefined;
    let cancelled = false;
    setDailyArtistBoard(null);
    setRaceFailed((f) => ({ ...f, artist: false }));
    fetchRace({ type: 'artist', place: { id: selectedJurisdictionId, name: selectedJurisdictionName, key: placeKey } })
      .then((board) => { if (!cancelled) setDailyArtistBoard(board); })
      .catch((err) => {
        console.error('[Feed] daily artist race fetch failed (retry shown):', err?.message || err);
        if (!cancelled) setRaceFailed((f) => ({ ...f, artist: true }));
      });
    return () => { cancelled = true; };
  }, [raceCategory, selectedJurisdictionId, selectedJurisdictionName, placeKey, raceTry]);

  // ─── Your votes — "Your vote" in the race card and the votes-left line ───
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
        console.error('[Feed] playlists fetch failed (shelf hidden):', err);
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
  const handlePlaylistNav = useCallback((playlistId) => navigate(`/playlist/${playlistId}`), [navigate]);

  // ─── Playing. Plays are counted by the Player after real listening, never here.
  //     ▶ on the song that's already playing pauses or resumes it.
  const playSong = useCallback(async (item) => {
    if (!item?.id) return;
    if (nowId && item.id === nowId) { togglePlayPause(); return; }

    // Track guest listening for the AuthGateSheet nudge.
    if (isGuest) incrementGateSongCount();

    let media = item;
    if (!media.url && !media.mediaUrl && !media.fileUrl) {
      try {
        const res = await apiCall({ method: 'get', url: `/v1/media/song/${item.id}` });
        const url = buildUrl(res.data?.fileUrl);
        if (!url) throw new Error('song has no file');
        media = { ...item, url, mediaUrl: url, fileUrl: url };
      } catch (err) {
        console.error('[Feed] song load failed:', err?.message || err);
        feedback.info(`${item.title || 'This song'} is unavailable right now`);
        return;
      }
    }
    requestPlay(media);
  }, [nowId, togglePlayPause, isGuest, requestPlay, feedback]);

  const handlePlayMedia = useCallback((e, media) => {
    e?.stopPropagation?.();
    playSong(media);
  }, [playSong]);

  // A race or chart entry: songs play directly, an artist plays their default song.
  const handlePlayEntry = useCallback(async (e, entry) => {
    e?.stopPropagation?.();
    if (entry?.type === 'artist') {
      if (isGuest) incrementGateSongCount();
      const played = await playEntry(entry, requestPlay, 'feed');
      if (!played) feedback.info(`${entry?.name || 'This artist'} hasn’t picked a song to feature yet`);
      return;
    }
    playSong(entryToItem(entry));
  }, [isGuest, requestPlay, feedback, playSong]);

  // ★ This week's winners: play the Song of the Week.
  const handlePlayWinner = useCallback((w) => {
    playSong({
      id: w.songId, songId: w.songId, type: 'song', title: w.title, artist: w.artistName, artistId: w.artistId,
      artistData: { userId: w.artistId, username: w.artistName },
      artworkUrl: w.artworkUrl, artwork: w.artworkUrl,
      url: w.fileUrl || null, mediaUrl: w.fileUrl || null, fileUrl: w.fileUrl || null, source: 'feed',
    });
  }, [playSong]);

  // ★ ▶ on a playlist: load its songs and play them (the queue picks up after).
  const handlePlayPlaylist = useCallback(async (p) => {
    if (!p?.playlistId || playlistBusy) return;
    setPlaylistBusy(p.playlistId);
    try {
      const data = await loadPlaylistDetails?.(p.playlistId);
      if (!data) {
        feedback.error('Couldn’t load that playlist. Try again.');
        return;
      }
      const tracks = (data.tracks || []).filter((t) => (t.status || 'active') === 'active' && (t.url || t.fileUrl));
      if (!tracks.length) {
        feedback.info(`${p.name || 'This playlist'} has no songs to play yet`);
        return;
      }
      if (isGuest) incrementGateSongCount();
      const first = (p.firstFourArtworks || []).find(Boolean);
      requestPlayCollection({
        tracks,
        playlist: {
          playlistId: p.playlistId,
          name: p.name,
          coverUrl: p.coverImageUrl ? buildUrl(p.coverImageUrl) : (first ? buildUrl(first) : null),
        },
      });
    } catch (err) {
      console.error('[Feed] playlist play failed:', err?.message || err);
      feedback.error('Couldn’t load that playlist. Try again.');
    } finally {
      setPlaylistBusy(null);
    }
  }, [playlistBusy, loadPlaylistDetails, feedback, isGuest, requestPlayCollection]);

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

  // ★ The place picker in the headline changes the whole feed.
  const handlePlaceChange = useCallback((id) => {
    if (id) setSelectedJurisdictionId(id);
  }, []);

  // Vote CTA — gates for guests
  const handleVoteClick = useCallback((e) => {
    e.stopPropagation();
    if (isGuest) {
      triggerGate('vote');
      return;
    }
    navigate('/voteawards');
  }, [isGuest, triggerGate, navigate]);

  // ★ The Following tab's + (opens the song menu on "Save to playlist").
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
      feedback.error('Couldn’t update your likes. Try again.');
    }
  }, [isGuest, userId, likedIds, triggerGate, feedback]);

  // ─── Moving today: only songs actually played since midnight. Before the
  //     day's first play, yesterday's most played (from yesterday's final
  //     standings, shown until today's race has activity). Else hidden, and
  //     so is a list of one: a title never stands by itself.
  const todayMovers = trendingToday.filter((i) => i.type === 'song' && i.playsToday > 0).slice(0, 5);
  const yesterdayMovers = (!todayMovers.length && dailySongBoard && dailySongBoard.state !== 'LIVE'
    && dailySongBoard.place?.id === selectedJurisdictionId)
    ? dailySongBoard.entries.filter((e) => e.plays > 0).slice().sort((a, b) => b.plays - a.plays).slice(0, 5).map(entryToItem)
    : [];
  const movingMode = todayMovers.length ? 'today' : 'yesterday';
  const movingList = todayMovers.length ? todayMovers : yesterdayMovers;
  const playAllMoving = () => {
    const tracks = movingList.filter((i) => i.url);
    if (!tracks.length) { feedback.info('Nothing to play yet'); return; }
    if (isGuest) incrementGateSongCount();
    requestPlayCollection?.({
      tracks,
      title: movingMode === 'today'
        ? `Moving today in ${selectedJurisdictionName}`
        : `Yesterday’s most played in ${selectedJurisdictionName}`,
    });
  };

  const newMediaList = newMedia.slice(0, 5);

  // The chart is the board as the server ranks it. Before this week's first
  // point that is last week's final, so it only hides when a place has nobody
  // to rank at all. Never demo content.
  const chartBoard = chartType === 'artist' ? weekArtists : weekSongs;
  const chartLoaded = weekSongs !== null && weekArtists !== null;
  const showChart = !chartLoaded || weekSongs.entries.length > 1 || weekArtists.entries.length > 1;
  const showWinners = !!(lastWinner || artistOfWeek);

  const playlistList = [featuredPlaylist, ...communityPlaylists]
    .filter((p, i, all) => p && all.findIndex((q) => q?.playlistId === p.playlistId) === i)
    .slice(0, 6);
  const otherPlace = ACTIVE_JURISDICTIONS.find((j) => j.id !== selectedJurisdictionId);
  const newFollowing = followingDrops.filter((d) => d.createdAt && Date.now() - new Date(d.createdAt).getTime() < 86400000).length;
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
  // Who you voted for in the race on screen (vote history carries the name and picture).
  const myVoteRow = todaysVotes.find((v) => isVoteType(v, raceCategory));
  const myVote = myVoteRow ? {
    name: myVoteRow.nomineeName && myVoteRow.nomineeName !== 'Unknown' ? myVoteRow.nomineeName : null,
    image: myVoteRow.nomineeImage ? buildUrl(myVoteRow.nomineeImage) : null,
  } : null;
  const raceBoard = raceCategory === 'artist' ? dailyArtistBoard : dailySongBoard;
  const openStandings = () => navigate(`/charts?type=${raceCategory}&period=daily&genre=all&place=${raceBoard?.place?.key || placeKey}`);

  return (
    <Layout>
      <div className="feed-content-wrapper">
        <div className="feed fs-page mk-page">
          <FeedHeadline
            tab={tab}
            onTab={setTab}
            placeName={selectedJurisdictionName}
            places={ACTIVE_JURISDICTIONS}
            placeId={selectedJurisdictionId}
            onPlaceChange={handlePlaceChange}
            newCount={newFollowing}
          />

          <div id="fs-panel" role="tabpanel" aria-labelledby={tab === 'place' ? 'fs-tab-place' : 'fs-tab-following'}>
            {tab === 'place' && loading && (
              <>
                {/* On a cold start the launch splash covers this and stays until the
                    feed has its data, so the splash hands over to a full feed. */}
                <SplashHold />
                <FeedSkeleton />
              </>
            )}

            {tab === 'place' && !loading && (
              <>
                {/* Today's race (songs and artists), and your day under it */}
                <RaceCard
                  placeName={selectedJurisdictionName}
                  category={raceCategory}
                  onCategory={setRaceCategory}
                  board={raceBoard}
                  failed={raceFailed[raceCategory]}
                  onRetry={() => setRaceTry((n) => n + 1)}
                  votedSong={votedSongToday}
                  votedArtist={votedArtistToday}
                  myVote={myVote}
                  isGuest={isGuest}
                  score={displayedScore ?? user?.score}
                  onVote={handleVoteClick}
                  onOpenSong={(id) => handleSongNav(id, 'song')}
                  onOpenArtist={handleArtistNav}
                  onPlay={handlePlayEntry}
                  onStandings={openStandings}
                  nowId={nowId}
                  isPlaying={isPlaying}
                  onSongMenu={openSongMenu}
                />

                {loadFailed && (
                  <div className="feed-error fs-error" role="alert">
                    <span>Couldn&rsquo;t load what&rsquo;s new and moving in {selectedJurisdictionName}.</span>
                    <button type="button" onClick={() => setReloadKey((k) => k + 1)}>Try again</button>
                  </div>
                )}

                <MovingToday
                  placeName={selectedJurisdictionName}
                  mode={movingMode}
                  items={movingList}
                  onPlayAll={playAllMoving}
                  onPlay={handlePlayMedia}
                  onOpen={(item) => handleSongNav(item.id, 'song')}
                  onSongMenu={openSongMenu}
                  menuSongId={menuSongId}
                  nowId={nowId}
                  isPlaying={isPlaying}
                />

                <NewShelf
                  placeName={selectedJurisdictionName}
                  released={newMediaList}
                  upcoming={upcoming}
                  onOpen={(item) => handleSongNav(item.id, item.type)}
                  onArtist={handleArtistNav}
                  onPlay={handlePlayMedia}
                  nowId={nowId}
                  isPlaying={isPlaying}
                  onSongMenu={openSongMenu}
                  menuSongId={menuSongId}
                />

                {/* AD SPACE (none for Unis Plus) */}
                <AdSlot placement="feed" className="mk-ad" />

                {(showWinners || showChart) && (
                  <div className={`fs-week${showWinners && showChart ? '' : ' is-single'}`}>
                    <Winners
                      placeName={selectedJurisdictionName}
                      song={lastWinner}
                      artist={artistOfWeek}
                      onPlay={handlePlayWinner}
                      onPlayArtist={(a) => handlePlayEntry(null, { type: 'artist', id: a.userId, name: nameOf(a) })}
                      onAward={(id) => navigate(`/award/${id}`)}
                      onSeeAll={() => navigate(`/charts?tab=winners&type=song&period=weekly&genre=all&place=${placeKey}`)}
                      nowId={nowId}
                      isPlaying={isPlaying}
                      onSongMenu={openSongMenu}
                    />
                    {showChart && (
                      <WeekChart
                        type={chartType}
                        onType={setChartType}
                        board={chartBoard}
                        loading={chartBoard === null}
                        onOpen={(entry) => (chartType === 'artist' ? handleArtistNav(entry.id) : handleSongNav(entry.id, 'song'))}
                        onPlay={handlePlayEntry}
                        onFull={() => openChart(chartType)}
                        nowId={nowId}
                        isPlaying={isPlaying}
                        onSongMenu={openSongMenu}
                        menuSongId={menuSongId}
                      />
                    )}
                  </div>
                )}

                <PlaylistShelf
                  playlists={playlistList}
                  onOpen={(p) => handlePlaylistNav(p.playlistId)}
                  onPlay={handlePlayPlaylist}
                  busyId={playlistBusy}
                />

                <FeedEnd
                  title={<>You&rsquo;re all caught up in <em>{selectedJurisdictionName}</em></>}
                  text="New plays and votes update this page all day."
                  actions={[
                    ...(otherPlace ? [{ label: `Try ${otherPlace.name}`, onClick: () => handlePlaceChange(otherPlace.id) }] : []),
                    { label: 'Discover', onClick: () => navigate('/discover') },
                  ]}
                />
              </>
            )}

            {tab === 'following' && (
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
                nowId={nowId}
                isPlaying={isPlaying}
                onSongMenu={openSongMenu}
                menuSongId={menuSongId}
              >
                {/* Jump back in: Liked Songs and what you played last */}
                <JumpBackIn />
              </FollowingStream>
            )}
          </div>
        </div>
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

import React, { useState, useEffect, useContext, useCallback, useRef, Suspense } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, Upload, ExternalLink } from 'lucide-react';
import lazyWithRetry from './utils/lazyWithRetry';
import { lyricsTourSteps } from './tour/lyricsTourSteps';
import UploadWizard from './uploadWizard';
import ChangeDefaultSongWizard from './changeDefaultSongWizard';
import EditProfileWizard from './editProfileWizard';
import DeleteAccountWizard from './deleteAccountWizard';
import SupportedArtistPicker from './SupportedArtistPicker';
import ArtistHomeTab from './ArtistHomeTab';
import buildSetupSteps from './utils/artistSetupSteps';
import PhoneVerificationModal from './phoneVerificationModal';
import './artistDashboard.scss';
import Layout from './layout';
import UnisLoader from './components/UnisLoader';
import backimage from './assets/randomrapper.jpeg';
import { useAuth } from './context/AuthContext';
import { PlayerContext } from './context/playercontext';
import { apiCall } from './components/axiosInstance';
import { useFeedback } from './context/FeedbackContext';
import buildUrl from './utils/buildUrl';
import { jsPDF } from 'jspdf';
import ChangePasswordWizard from './changePasswordWizard';
import AuthGateSheet, { useAuthGate } from './AuthGateSheet';
import { useTeam } from './context/TeamContext';
import TeamSwitcher from './TeamSwitcher';
import NewReleaseWizard from './NewReleaseWizard';
import FansTab from './artistFans/FansTab';
import RacesTab from './artistRaces/RacesTab';
import EarningsTab from './artistMoney/EarningsTab';
import YourPage from './artistProfile/YourPage';
import SettingsSide from './artistProfile/SettingsSide';
import SongStudio from './songStudio/SongStudio';
import MusicCatalog from './songStudio/MusicCatalog';
import { STUDIO_TABS } from './songStudio/studioUtils';
import { nameOf, handleUnder } from './utils/displayName';
import './teamAndReleases.scss';
import './dashShell.scss';

// The lyric-timing tour uses the welcome tour's engine; it downloads only when opened.
const UnisTour = lazyWithRetry(() => import('./tour/UnisTour'));

// =============================================================================
// ArtistDashboard
//
// ★ Oct 2026 redesign (approved mockup "Unis artist dashboard redesign"):
//   one long scroll of 15 sections → six tabs.
//
//     Home      setup progress · this week · where you stand · featured song ·
//               share balance · supporters            (ArtistHomeTab.jsx)
//     Music     songs (stats, sales, edit, lyrics, motion cover, delete)
//               (full videos are off for now: no Videos section)
//     Fans      reach · supporters · places · listening   (artistFans/FansTab)
//     Races     the live race · ranks · wins · level   (artistRaces/RacesTab)
//     Earnings  the money picture · months · invites · withdrawals (artistMoney/)
//     Profile   Your page | Settings (artistProfile/). #settings opens the second.
//
//   The open tab lives in the URL hash (/artistDashboard#earnings), so any page
//   can link straight to a tab and Back returns to the previous tab.
//
// ★ Nov 2026 look (approved mockup "Dashboards & release alerts"): the same
//   frame as the listener page and the rest of the app — identity, round
//   view-page and settings buttons, underline tabs, glass cards with one
//   serif word, stat tiles (dashShell.scss). Home leads with the checklist,
//   this week, the latest release and its alert reach; Races opens on the
//   live Artist of the Day race; Settings gains Release alerts.
//
// ★ Dec 2026 craft pass, Drop 1 (canvas "Unis artist dashboard craft pass"):
//   the Music tab is a releases shelf plus one song table (songStudio/
//   MusicCatalog), and every song opens the Song studio (songStudio/
//   SongStudio): Overview, Details, Lyrics and Sales in one panel that slides
//   over the list. The studio replaces the stats, sales, edit and lyrics
//   pop-ups, which sat under the app's header and bars. The open song and tab
//   live in the hash too (#music/<songId>/<tab>), so Back closes the studio.
//
//   Fixes that came with it: the every-visit "Thank You!" pop-up is gone; the
//   dead "Fanbase" jump button went with the jump grid; "Verify" opens phone
//   verification instead of scrolling to Refer & earn; followers are shown;
//   the top numbers are this week vs last week; listener/account items moved
//   to Settings; links save once with a toast instead of an alert per field.
// =============================================================================

const TABS = [
  { id: 'home', label: 'Home' },
  { id: 'music', label: 'Music' },
  { id: 'fans', label: 'Fans' },
  { id: 'races', label: 'Races' },
  { id: 'earnings', label: 'Earnings' },
  { id: 'profile', label: 'Profile' },
];
const PANEL_IDS = [...TABS.map((t) => t.id), 'settings'];
const tabFromHash = (hash) => {
  const id = String(hash || '').replace(/^#/, '').split('/')[0];
  return PANEL_IDS.includes(id) ? id : 'home';
};

// #music/<songId>/<tab> → { songId, tab }, or null when no song is open.
const STUDIO_TAB_IDS = STUDIO_TABS.map((t) => t.id);
const studioFromHash = (hash) => {
  const [tab, songId, part] = String(hash || '').replace(/^#/, '').split('/');
  if (tab !== 'music' || !songId) return null;
  let id = songId;
  try {
    id = decodeURIComponent(songId);
  } catch {
    /* keep it as typed */
  }
  return { songId: id, tab: STUDIO_TAB_IDS.includes(part) ? part : 'overview' };
};


// The links the profile call saves together.
const LINK_KEYS = ['instagramUrl', 'tiktokUrl', 'twitterUrl', 'youtubeUrl', 'contactEmail'];

// ---------------------------------------------------------------------------
// Small inline loader / error shown per section while data is in flight
// ---------------------------------------------------------------------------
// Loading states use the shared Unis loader (components/UnisLoader.jsx).
const SectionLoader = ({ label = 'Loading...' }) => (
  <UnisLoader size="section" label={label} />
);

const SectionError = ({ message = 'Failed to load.', onRetry }) => (
  <div className="ad-loader ad-loader--error">
    <p>{message}</p>
    {onRetry && (
      <button onClick={onRetry} className="artist-btn artist-btn--ghost artist-btn--small" type="button">
        Retry
      </button>
    )}
  </div>
);

// ---------------------------------------------------------------------------
// Tab bar — ARIA tabs with arrow-key, Home and End support.
// ---------------------------------------------------------------------------
const DashboardTabs = ({ active, onSelect }) => {
  const refs = useRef({});
  const onKeyDown = (e, index) => {
    let next = null;
    if (e.key === 'ArrowRight') next = (index + 1) % TABS.length;
    if (e.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    e.preventDefault();
    const id = TABS[next].id;
    onSelect(id);
    refs.current[id]?.focus();
  };

  return (
    <div className="ad-tabs" role="tablist" aria-label="Dashboard sections">
      {TABS.map((tab, index) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[tab.id] = el;
            }}
            type="button"
            role="tab"
            id={`ad-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`ad-panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            className={`ad-tabs__tab ${selected ? 'is-active' : ''}`}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
};

const ArtistDashboard = () => {
  const { user: authUser, loading: authLoading, authLoaded, isGuest, refreshUser } = useAuth();
  const { triggerGate, gateProps } = useAuthGate();

  // ★ Artist teams: a manager or viewer works on the artist's page with their
  //   own account (context/TeamContext, utils/teamActing). Everything below
  //   reads `user` as the artist whose page is open; the backend runs the
  //   dashboard requests as that artist (TeamActAsFilter).
  const { acting, managing, loaded: teamLoaded, startActing } = useTeam();
  const user = acting && authUser
    ? { userId: acting.artistId, username: acting.username, photoUrl: acting.photoUrl, role: 'artist', phoneVerified: true, visitor: false }
    : authUser;
  const onTeam = !!(acting && authUser);
  const canEdit = !onTeam || acting.role === 'MANAGER';

  // A listener who only helps run other artists' pages lands on the first one.
  useEffect(() => {
    if (!authUser || acting || !teamLoaded) return;
    if (authUser.role !== 'artist' && managing.length > 0) startActing(managing[0]);
  }, [authUser, acting, teamLoaded, managing, startActing]);
  const location = useLocation();
  const navigate = useNavigate();

  // ★ ROOT-CAUSE FIX (stale-session bug): open the auth gate when the session
  //   has died (expired JWT → 401 → AuthContext clears `user`), instead of
  //   leaving the artist on a bare "Please log in to view dashboard." string.
  useEffect(() => {
    if (authLoaded && isGuest) triggerGate('profile');
  }, [authLoaded, isGuest, triggerGate]);
  const { requestPlay } = useContext(PlayerContext);

  // ---- Tabs (kept in the URL hash) ----------------------------------------
  const activeTab = tabFromHash(location.hash);
  const panelId = activeTab === 'settings' ? 'profile' : activeTab; // Settings is a side of Profile
  const goToTab = useCallback(
    (id) => {
      navigate({ hash: id === 'home' ? '' : `#${id}` });
      if (typeof window.scrollTo === 'function') {
        try {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch {
          /* jsdom and old browsers */
        }
      }
    },
    [navigate]
  );

  // ---- Song studio (#music/<songId>/<tab>) --------------------------------
  //   Opening adds a history entry, so Back closes it; switching its tabs
  //   replaces the entry. A link straight to a song closes back to #music.
  //   Every studio navigation carries preserveScroll, so ScrollToTop leaves
  //   the song list where it was under the panel.
  const studio = studioFromHash(location.hash);
  const studioSongId = studio?.songId || null;
  const studioState = location.state;
  const openStudio = useCallback(
    (song, tab = 'overview') => {
      const id = song?.songId || song?.id;
      if (!id) return;
      navigate({ hash: `#music/${encodeURIComponent(id)}/${tab}` }, { state: { studio: true, preserveScroll: true } });
    },
    [navigate]
  );
  const closeStudio = useCallback(() => {
    if (studioState?.studio) navigate(-1);
    else navigate({ hash: '#music' }, { replace: true, state: { preserveScroll: true } });
  }, [navigate, studioState]);
  const setStudioTab = useCallback(
    (tab) => {
      if (!studioSongId) return;
      navigate(
        { hash: `#music/${encodeURIComponent(studioSongId)}/${tab}` },
        { replace: true, state: { ...(studioState || {}), preserveScroll: true } }
      );
    },
    [navigate, studioSongId, studioState]
  );

  // ---- Toast --------------------------------------------------------------
  // Now the app-wide toast (context/FeedbackContext), so the dashboard looks
  // and behaves like every other page. The tone argument is kept so existing
  // calls read the same.
  const feedback = useFeedback();
  const showToast = useCallback((message, tone = 'info') => {
    if (tone === 'error') feedback.error(message);
    else if (tone === 'success') feedback.success(message);
    else feedback.info(message);
  }, [feedback]);

  // ---- Core data ---------------------------------------------------------
  const [userProfile, setUserProfile] = useState(null);
  const [songs, setSongs] = useState([]);
  const [defaultSong, setDefaultSong] = useState(null);
  const [coreLoading, setCoreLoading] = useState(true);
  const [coreError, setCoreError] = useState(null);

  // ---- Stats -------------------------------------------------------------
  const [supporters, setSupporters] = useState(0);
  const [followers, setFollowers] = useState(0);
  const [totalPlays, setTotalPlays] = useState(0);
  const [totalVotes, setTotalVotes] = useState(0);
  const [referralCode, setReferralCode] = useState(null);
  const [supportedArtist, setSupportedArtist] = useState(null);
  const [pendingSupportedArtist, setPendingSupportedArtist] = useState(null);
  // Settings → Announce my wins (from the profile summary's settings).
  const [announceWins, setAnnounceWins] = useState(true);
  const [earningsSummary, setEarningsSummary] = useState(null);
  const [stripeStatus, setStripeStatus] = useState(null);
  const [payoutHistory, setPayoutHistory] = useState([]);
  const [statsLoaded, setStatsLoaded] = useState(false);

  // ---- Awards ------------------------------------------------------------
  const [awards, setAwards] = useState([]);

  // ---- UI state ----------------------------------------------------------
  const [showUploadWizard, setShowUploadWizard] = useState(false);
  const [editProfile, setEditProfile] = useState(null); // 'photo' | 'bio'
  const [showDefaultSongWizard, setShowDefaultSongWizard] = useState(false);
  const [showDeleteWizard, setShowDeleteWizard] = useState(false);
  const [deletingSongId, setDeletingSongId] = useState(null);
  const [showLyricsTour, setShowLyricsTour] = useState(false); // "How timed lyrics work"
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showArtistPicker, setShowArtistPicker] = useState(false);
  const [cancellingPending, setCancellingPending] = useState(false);
  const [showPhoneVerify, setShowPhoneVerify] = useState(false);

  // ---- Releases (albums, EPs, mixtapes, singles) --------------------------
  const [releases, setReleases] = useState([]);
  const [releaseWizard, setReleaseWizard] = useState(null); // { release } | { release: null }

  // -----------------------------------------------------------------------
  // Fetch helpers
  // -----------------------------------------------------------------------
  const fetchCore = useCallback(async (userId) => {
    setCoreLoading(true);
    setCoreError(null);

    try {
      const [summaryRes, songsRes, defaultSongRes] = await Promise.all([
        apiCall({ url: `/v1/users/profile-summary/${userId}`, method: 'get', useCache: false }),
        apiCall({ url: `/v1/media/songs/artist/${userId}`, method: 'get', useCache: false }),
        apiCall({ url: `/v1/users/${userId}/default-song`, method: 'get', useCache: false }).catch(() => ({ data: null })),
      ]);

      const summary = summaryRes.data;
      const profile = summary?.profile;

      if (!profile) {
        throw new Error('Profile summary did not include a profile payload.');
      }

      setUserProfile(profile);
      setReferralCode(summary?.referralCode || null);
      setSupportedArtist(summary?.supportedArtist || null);
      setPendingSupportedArtist(summary?.pendingSupportedArtist || null);
      setAnnounceWins(summary?.settings?.announceWins !== false);
      setSongs(songsRes.data || []);
      setDefaultSong(defaultSongRes.data);

      setTotalPlays(profile.totalPlays || 0);
      setTotalVotes(profile.totalVotes || summary?.voteHistory?.totalCount || 0);
    } catch (err) {
      console.error('Core data fetch failed:', err);
      setCoreError('Failed to load your dashboard. Please try again.');
    } finally {
      setCoreLoading(false);
    }
  }, []);

  const fetchStats = useCallback(async (userId) => {
    try {
      const [supportersRes, followersRes, totalPlaysRes, totalVotesRes, earningsRes, stripeRes, payoutsRes] =
        await Promise.all([
          apiCall({ url: `/v1/users/${userId}/supporters/count`, method: 'get', useCache: false }).catch(() => ({ data: { count: 0 } })),
          apiCall({ url: `/v1/users/${userId}/followers/count`, method: 'get', useCache: false }).catch(() => ({ data: { count: 0 } })),
          apiCall({ url: `/v1/users/${userId}/total-plays`, method: 'get', useCache: false }).catch(() => ({ data: { totalPlays: 0 } })),
          apiCall({ url: `/v1/users/${userId}/total-votes`, method: 'get', useCache: false }).catch(() => ({ data: { totalVotes: 0 } })),
          apiCall({ url: '/v1/earnings/my-summary', method: 'get', useCache: false }).catch(() => ({ data: null })),
          apiCall({ url: '/v1/stripe/status', method: 'get', useCache: false }).catch(() => ({ data: null })),
          apiCall({ url: '/v1/stripe/payouts', method: 'get', useCache: false }).catch(() => ({ data: [] })),
        ]);

      setSupporters(supportersRes.data?.count || 0);
      setFollowers(followersRes.data?.count || 0);
      setTotalPlays(totalPlaysRes.data?.totalPlays || 0);
      setTotalVotes(totalVotesRes.data?.totalVotes || 0);

      if (earningsRes.data) setEarningsSummary(earningsRes.data);
      if (stripeRes.data) setStripeStatus(stripeRes.data);
      if (payoutsRes.data) setPayoutHistory(payoutsRes.data);
    } catch (err) {
      console.error('Stats fetch failed:', err);
    } finally {
      setStatsLoaded(true);
    }
  }, []);

  const fetchReleases = useCallback(async (userId) => {
    try {
      const res = await apiCall({ url: `/v1/releases/artist/${userId}`, method: 'get', useCache: false });
      setReleases(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Releases fetch failed:', err);
      setReleases([]);
    }
  }, []);

  // The latest artist win, for the Home tab. Every win is on the Races tab.
  const fetchAwards = useCallback(async (userId) => {
    try {
      const res = await apiCall({ url: `/v1/awards/artist/${userId}?limit=1&offset=0`, method: 'get', useCache: false });
      setAwards(res.data || []);
    } catch (err) {
      console.error('Awards fetch failed:', err);
      setAwards([]);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user?.userId) return;
    const userId = user.userId;
    fetchCore(userId);
    fetchStats(userId);
    fetchAwards(userId);
    fetchReleases(userId);
  }, [user?.userId, authLoading, fetchCore, fetchStats, fetchAwards, fetchReleases]);

  // A studio link to a song that isn't (or is no longer) in the catalog
  // falls back to the Music tab.
  useEffect(() => {
    if (!studioSongId || coreLoading || coreError) return;
    if (!songs.some((s) => (s.songId || s.id) === studioSongId)) navigate({ hash: '#music' }, { replace: true });
  }, [studioSongId, songs, coreLoading, coreError, navigate]);

  // A team member can't open Settings (it's the artist's own account).
  useEffect(() => {
    if (onTeam && activeTab === 'settings') navigate({ hash: '' }, { replace: true });
  }, [onTeam, activeTab, navigate]);

  // -----------------------------------------------------------------------
  // Early returns
  // -----------------------------------------------------------------------
  if (authLoading) return <div>Loading...</div>;
  if (!user) {
    return (
      <Layout backgroundImage={backimage}>
        <div className="artist-dashboard ds ad-center">Please sign in to view your dashboard.</div>
        <AuthGateSheet {...gateProps} />
      </Layout>
    );
  }

  if (coreLoading) {
    return (
      <Layout backgroundImage={backimage}>
        <div className="artist-dashboard ds ad-center">
          <SectionLoader label="Loading your dashboard..." />
        </div>
      </Layout>
    );
  }

  if (coreError) {
    return (
      <Layout backgroundImage={backimage}>
        <div className="artist-dashboard ds ad-center">
          <SectionError message={coreError} onRetry={() => fetchCore(user.userId)} />
        </div>
      </Layout>
    );
  }

  // -----------------------------------------------------------------------
  // Derived display values
  // -----------------------------------------------------------------------
  const displayName = userProfile.username || 'Artist';
  // What listeners see: the artist name when one is set (utils/displayName).
  const shownName = nameOf(userProfile, displayName);
  const displayPhoto = buildUrl(userProfile.photoUrl) || backimage;
  const hasOwnPhoto = Boolean(userProfile.photoUrl);
  const artistInitial = displayName.charAt(0).toUpperCase();
  const rawLevel = String(userProfile.level || 'Silver');
  const levelLabel = rawLevel.charAt(0).toUpperCase() + rawLevel.slice(1); // "gold" → "Gold"
  const isArtistRole = userProfile?.role === 'artist';

  const artistJurisdiction = userProfile.jurisdiction?.name || userProfile.jurisdictionName || null;
  const artistGenre = userProfile.genre?.name || userProfile.genreName || null;
  const placeLine = [artistJurisdiction, artistGenre].filter(Boolean).join(' · ');

  const recentAward = awards?.[0] || null;

  const isStripeReady = Boolean(stripeStatus?.onboardingComplete && stripeStatus?.payoutsEnabled);
  const referralCount = Number(earningsSummary?.referralCount || 0);

  const pendingEffective = pendingSupportedArtist?.effectiveDate
    ? new Date(pendingSupportedArtist.effectiveDate).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
    : null;

  const formatAwardDate = (dateString) => {
    if (!dateString) return '';
    const [year, month, day] = dateString.split('-');
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const getAwardTitle = (interval, type = 'artist') => {
    const name = (interval?.name || '').toLowerCase();
    const subject = type === 'song' ? 'Song' : 'Artist';
    if (name === 'daily' || name.includes('day')) return `${subject} of the Day`;
    if (name === 'weekly' || name.includes('week')) return `${subject} of the Week`;
    if (name === 'monthly' || name.includes('month')) return `${subject} of the Month`;
    if (name.includes('quarter')) return `${subject} of the Quarter`;
    if (name.includes('midterm') || name.includes('semi')) return `${subject} of the Midterm`;
    if (name.includes('year') || name.includes('annual')) return `${subject} of the Year`;
    return interval?.name ? `${interval.name} ${subject} Award` : `${subject} Award`;
  };

  const latestWin = recentAward
    ? [
        getAwardTitle(recentAward.interval, 'artist'),
        recentAward.jurisdiction?.name,
        // "Dec 13", with the year only once it isn't this year's.
        formatAwardDate(recentAward.awardDate).replace(`, ${new Date().getFullYear()}`, ''),
      ].filter(Boolean).join(', ')
    : null;

  const setupSteps = buildSetupSteps({
    userProfile,
    user,
    songs,
    defaultSong,
    isStripeReady,
    referralCount,
    isArtistRole,
  });


  // -----------------------------------------------------------------------
  // Handlers
  // -----------------------------------------------------------------------
  const refetchDefaultSong = () => {
    apiCall({ url: `/v1/users/${user.userId}/default-song`, method: 'get', useCache: false })
      .then((res) => setDefaultSong(res.data))
      .catch(() => setDefaultSong(null));
  };

  const refetchSongs = () =>
    apiCall({ url: `/v1/media/songs/artist/${user.userId}`, method: 'get', useCache: false }).then((res) =>
      setSongs(res.data || [])
    );

  // The Player counts the play at the 15s/25% threshold; we only tag the source.
  const playDefaultSong = () => {
    if (!defaultSong) {
      setShowDefaultSongWizard(true);
      return;
    }
    const songId = defaultSong.songId || defaultSong.id;
    const songUrl = buildUrl(defaultSong.fileUrl);
    const artworkUrl = buildUrl(defaultSong.artworkUrl) || displayPhoto;
    if (!songUrl) {
      showToast('This featured song is missing its audio file.', 'error');
      return;
    }
    requestPlay({
      type: 'song',
      id: songId,
      songId,
      url: songUrl,
      fileUrl: songUrl,
      title: defaultSong.title,
      artist: displayName,
      artistName: displayName,
      artistId: user.userId,
      artwork: artworkUrl,
      artworkUrl,
      source: 'dashboard',
    });
  };

// ★ item 2a: launch-ready ownership & revenue-share agreement
  const downloadOwnershipContract = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 56;
    const contentW = pageW - margin * 2;
    const bottom = pageH - 64;
    const lineH = 14;
    let y = margin;
    let pageNum = 1;

    const today = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const watermark = () => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(120);
      doc.setTextColor(242, 243, 245);
      doc.text('UNIS', pageW / 2, pageH / 2 + 40, { align: 'center', angle: 32 });
    };

    const footer = () => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text('Unis Music Corporation · Artist Ownership & Revenue Share Agreement', margin, pageH - 36);
      doc.text(`Page ${pageNum}`, pageW - margin, pageH - 36, { align: 'right' });
    };

    const addPageBreak = () => {
      footer();
      doc.addPage();
      pageNum += 1;
      watermark();
      y = margin;
    };

    const need = (h) => {
      if (y + h > bottom) addPageBreak();
    };

    const h2 = (txt) => {
      need(lineH * 2.4);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(17, 17, 17);
      doc.text(txt, margin, y);
      y += lineH + 3;
    };

    const p = (txt) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(45, 45, 45);
      const lines = doc.splitTextToSize(txt, contentW);
      lines.forEach((ln) => {
        need(lineH);
        doc.text(ln, margin, y);
        y += lineH;
      });
      y += 6;
    };

    watermark();

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.setTextColor(12, 12, 12);
    doc.text('ARTIST OWNERSHIP &', pageW / 2, y + 6, { align: 'center' });
    doc.text('REVENUE SHARE AGREEMENT', pageW / 2, y + 30, { align: 'center' });
    y += 56;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(90);
    doc.text(`Effective Date: ${today}`, pageW / 2, y, { align: 'center' });
    y += 28;

    p(`This Artist Ownership & Revenue Share Agreement (the "Agreement") is entered into as of the Effective Date above, by and between Unis Music Corporation, a New York corporation and wholly-owned subsidiary of Lamb Services, Inc. ("Unis," "we," or "us"), and ${displayName} ("Artist," "you"), an independent music creator. Unis and Artist are each a "Party" and together the "Parties."`);

    h2('1. Definitions');
    p('"Platform" means the Unis hyperlocal music discovery, voting, and sales service, including its websites, mobile applications, and related services. "Content" means the audio recordings, artwork, lyrics, metadata, and other materials you upload. "Master Recording" means a sound recording you own or control. "Net Revenue" means amounts actually received by Unis attributable to your Content, less payment-processor fees, refunds, chargebacks, and applicable taxes.');

    h2('2. Ownership of Your Content');
    p('You retain all right, title, and interest in and to your Content, including all Master Recordings and underlying compositions you own or control. Nothing in this Agreement transfers ownership of your Content to Unis. Unis claims no ownership of your music.');

    h2('3. License Grant');
    p('You grant Unis a non-exclusive, worldwide, royalty-bearing, revocable license to host, store, reproduce, stream, publicly perform, display, promote, and (where you enable sales or downloads) distribute your Content on and through the Platform for the purpose of operating its discovery, voting, and sales features. The license covers both your Master Recordings and the musical compositions in them (the songs themselves, music and lyrics), so Unis needs no separate license from a publisher, performing rights organization, or The Mechanical Licensing Collective for Content you upload. Your compensation for it is the revenue share in Section 4. This license exists only while your Content remains on the Platform and terminates as described in Section 8.');

    h2('4. Revenue Share Schedule');
    p('Subject to the payment terms below, Unis will pay you the following share of Net Revenue attributable to your Content in each revenue stream:');

    // ★ item 2a + item 11 FLAG: confirm these percentages against the published
    // terms at artists.unismusic.com AND the reconciled EarningsService before
    // this document is distributed to any artist.
    const rows = [
      ['Direct song sales & downloads', '90% to Artist*'],
      ['Unis Plus: half of each supporting member\'s fee + a share by plays', '$3.50 of $4.99 to Artists'],
      ['Audio ads on your songs (coming soon)', '60% to Artist'],
      ['Community Share from your supporters', '15% to Artist'],
    ];
    // * The sales/support fee is PlatformFees on the backend (utils/platformFee.js here).
    const rowH = 18;
    need(rowH * rows.length + 10);
    rows.forEach((r, i) => {
      if (i % 2 === 0) {
        doc.setFillColor(247, 248, 250);
        doc.rect(margin, y - 12, contentW, rowH, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(40);
      doc.text(r[0], margin + 8, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(20);
      doc.text(r[1], pageW - margin - 8, y, { align: 'right' });
      y += rowH;
    });
    y += 10;
    p('* On song sales and direct support, Unis\'s fee is 10% of the amount paid or, if higher, its card-processing cost for that payment plus $0.01, so on payments under about $4.35 you receive the amount less that cost and one cent. The minimum song price is $0.94, and buyers pay the listed price with no added fees.');
    p('Revenue-stream definitions and the methodology for allocating pooled revenue (such as Unis Plus and the Community Share) are described in the then-current published terms at artists.unismusic.com, which are incorporated by reference. Where this Schedule and the published terms conflict, the published terms control.');

    h2('5. Referral Program');
    p('Each month Unis shares its income with members through the Community Share, divided by counted listening, as described in the Terms of Service. Where you refer new members using your referral code, you receive part of their monthly share: 10% for first-tier (direct) referrals, 5% for second-tier referrals, and 2% for third-tier referrals. If fans name you as the artist they support, you receive 15% of each supporter\'s monthly share. No one is paid for viewing or clicking ads. Rates may be adjusted prospectively on notice.');

    h2('6. Payments and Payouts');
    p('Unis processes artist payouts through Stripe. You are responsible for completing Stripe onboarding and providing accurate payout information. Song sales and direct support are credited to your Stripe account when they are paid. Community Share earnings can be withdrawn to your Stripe account once your balance reaches the minimum payout threshold (currently $50.00). Stripe pays your bank once a month, on or about the 1st, and Unis covers Stripe\'s payout fees. Unis files IRS Form 1099 information returns through Stripe where the law requires them. You are solely responsible for all taxes on amounts you receive. Unis may withhold or offset amounts subject to refund, chargeback, or fraud review.');

    h2('7. Your Representations and Warranties');
    p("You represent and warrant that: (a) you own or control all rights necessary to grant the license in Section 3; (b) your Content does not infringe any third party's copyright, trademark, publicity, privacy, or other rights; (c) you have paid or will pay any co-writers, producers, featured performers, or rights holders any share of the revenue you receive that is due to them; (d) your Content complies with the Platform's content standards and applicable law; and (e) for each song you upload, no music publisher or publishing administrator controls any part of the composition, no writer of it is affiliated with SESAC or Global Music Rights, it is not a cover, and any sample in it is cleared, as you confirm on each upload.");

    h2('8. Term and Termination');
    p('This Agreement begins on the Effective Date and continues until terminated. You may remove your Content or close your account at any time, which terminates the Section 3 license on a going-forward basis (subject to cached copies and completed transactions). Unis may suspend or remove Content that violates this Agreement, the content standards, or law, including in response to a valid DMCA notice. Provisions that by their nature should survive termination — including ownership, payment for amounts already earned, warranties, and limitation of liability — survive.');

    h2('9. Copyright and DMCA');
    p('Unis operates a notice-and-takedown process under the Digital Millennium Copyright Act. If Unis receives a valid infringement notice concerning your Content, Unis may remove or disable access to that Content. You may submit a counter-notice where permitted by law. Repeat infringers may be terminated.');

    h2('10. Limitation of Liability');
    p("To the maximum extent permitted by law, Unis will not be liable for indirect, incidental, special, consequential, or punitive damages, or for lost profits or revenues, arising out of or relating to this Agreement. Unis's total aggregate liability arising out of this Agreement will not exceed the greater of the amounts paid or payable to you in the twelve months preceding the claim, or $100.");

    h2('11. Independent Relationship');
    p('The Parties are independent contractors. Nothing in this Agreement creates a partnership, joint venture, employment, or agency relationship, and neither Party may bind the other.');

    h2('12. Governing Law and Disputes');
    p('This Agreement is governed by the laws of the State of New York, without regard to its conflict-of-laws rules. The state and federal courts located in New York County, New York will have jurisdiction over disputes not otherwise subject to an agreed dispute-resolution process.');

    h2('13. Entire Agreement; Changes');
    p('This Agreement, together with the published terms incorporated by reference, is the entire agreement between the Parties regarding its subject matter. Unis may update the published terms prospectively; your continued use of the Platform after an update constitutes acceptance. No modification by you is effective unless agreed in writing by Unis.');

    need(140);
    y += 6;
    h2('Acknowledgement & Signatures');
    p('By downloading, retaining, or continuing to use the Platform to distribute your Content, you acknowledge that you have read, understood, and agree to this Agreement.');

    y += 24;
    const sigY = y + 24;
    doc.setDrawColor(120);
    doc.line(margin, sigY, margin + 220, sigY);
    doc.line(pageW - margin - 220, sigY, pageW - margin, sigY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(70);
    doc.text(`${displayName} (Artist)`, margin, sigY + 14);
    doc.text('Unis Music Corporation', pageW - margin - 220, sigY + 14);
    doc.text(`Date: ${today}`, margin, sigY + 30);
    doc.text('By: Authorized Officer', pageW - margin - 220, sigY + 30);

    footer();
    doc.save(`Unis_Artist_Agreement_${displayName.replace(/\s+/g, '_')}.pdf`);
  };

  const handleUploadSuccess = (result) => {
    setShowUploadWizard(false);
    refetchSongs();
    // The wizard used to just close — nothing told the artist it worked.
    const title = result?.title;
    showToast(title ? `\u201C${title}\u201D is live on Unis` : 'Upload complete \u2014 it\u2019s live on Unis', 'success');
  };

  const handleProfileUpdate = () => {
    apiCall({ url: `/v1/users/profile-summary/${user.userId}`, method: 'get', useCache: false })
      .then((res) => {
        const summary = res.data;
        setUserProfile(summary.profile);
        setReferralCode(summary.referralCode || null);
        setSupportedArtist(summary.supportedArtist || null);
        setPendingSupportedArtist(summary.pendingSupportedArtist || null);
        setAnnounceWins(summary?.settings?.announceWins !== false);
      })
      .catch((err) => console.error('Failed to refresh profile summary:', err));
  };

  const cancelPendingArtist = async () => {
    if (!user?.userId) return;
    setCancellingPending(true);
    try {
      await apiCall({ method: 'delete', url: `/v1/users/${user.userId}/supported-artist/pending` });
      handleProfileUpdate();
    } catch (err) {
      console.error('Failed to cancel pending supported-artist change:', err);
      showToast('Could not cancel the pending change. Please try again.', 'error');
    } finally {
      setCancellingPending(false);
    }
  };

  // One link at a time from the Profile tab. The call saves all five together,
  // so the others go along as they are. Answers whether it worked.
  const saveLinks = async (patch, message) => {
    const links = Object.fromEntries(LINK_KEYS.map((k) => [k, userProfile[k] || '']));
    try {
      await apiCall({ method: 'put', url: `/v1/users/profile/${user.userId}`, data: { ...links, ...patch } });
      setUserProfile((p) => ({ ...p, ...patch }));
      showToast(message, 'success');
      return true;
    } catch (err) {
      console.error('Failed to save links:', err);
      showToast(err?.response?.data?.error || 'Could not save that link. Please try again.', 'error');
      return false;
    }
  };

  const copyReferralCode = () => {
    if (!referralCode) {
      showToast('Your code is not ready yet.');
      return;
    }
    if (!navigator.clipboard?.writeText) {
      showToast(`Your code: ${referralCode}`);
      return;
    }
    navigator.clipboard
      .writeText(referralCode)
      .then(() => showToast('Code copied. Share it with your people.', 'success'))
      .catch(() => showToast(`Your code: ${referralCode}`));
  };

  const handleSetupAction = (key) => {
    switch (key) {
      case 'profile':
        setEditProfile('photo');
        break;
      case 'featured':
        setShowDefaultSongWizard(true);
        break;
      case 'second-song':
        setShowUploadWizard(true);
        break;
      case 'links':
        goToTab('profile');
        break;
      case 'phone':
        setShowPhoneVerify(true);
        break;
      case 'payouts':
        goToTab('earnings');
        break;
      case 'share':
        copyReferralCode();
        break;
      default:
        break;
    }
  };

  const handlePhoneVerified = async () => {
    setShowPhoneVerify(false);
    try {
      await refreshUser?.();
    } catch {
      /* non-fatal: the next profile load reflects it */
    }
    showToast('Phone verified.', 'success');
  };

  // Delete from the song's ⋯ menu. The same checks as before, then the app's
  // own confirm (the old pop-up sat under the header and bars).
  const handleDeleteSong = async (song) => {
    if (songs.length <= 1) {
      showToast('You need at least one song. Upload another before deleting this one.');
      return;
    }
    if (defaultSong?.songId === song.songId) {
      showToast('This is your featured song. Choose a different featured song first.');
      setShowDefaultSongWizard(true);
      return;
    }
    const ok = await feedback.confirm({
      title: `Delete \u201C${song.title}\u201D?`,
      message:
        'This can\u2019t be undone. The song will be permanently removed from your catalog, everyone\u2019s playlists and the charts. If it won an award, it stays in the winners history.',
      confirmLabel: 'Delete song',
      cancelLabel: 'Keep it',
      danger: true,
    });
    if (!ok) return;
    setDeletingSongId(song.songId);
    try {
      await apiCall({ method: 'delete', url: `/v1/media/song/${song.songId}` });
      await refetchSongs();
      showToast('Song deleted.', 'success');
    } catch (err) {
      console.error('Failed to delete song:', err);
      showToast('Could not delete the song. Please try again.', 'error');
    } finally {
      setDeletingSongId(null);
    }
  };

  // "Set as featured song" in a song's ⋯ menu (same call as the picker).
  const setFeaturedSong = async (song) => {
    try {
      await apiCall({ method: 'patch', url: '/v1/users/default-song', data: { defaultSongId: song.songId } });
      refetchDefaultSong();
      showToast(`\u201C${song.title}\u201D is now your featured song.`, 'success');
    } catch (err) {
      console.error('Featured song change failed:', err);
      showToast('Couldn\u2019t change your featured song. Try again.', 'error');
    }
  };

  // -----------------------------------------------------------------------
  // Tab panels
  // -----------------------------------------------------------------------
  const openReleaseEditor = async (rel) => {
    try {
      const res = await apiCall({ url: `/v1/releases/${rel.releaseId}`, method: 'get', useCache: false });
      const detail = res.data?.release || rel;
      setReleaseWizard({
        release: { ...detail, trackIds: (res.data?.tracks || []).map((t) => t.songId || t.id) },
      });
    } catch (err) {
      console.error('Release load failed:', err);
      showToast("Couldn't open that release. Try again.", 'error');
    }
  };

  const removeRelease = async (rel) => {
    const ok = await feedback.confirm({
      title: `Take down ${rel.title}?`,
      message: 'Its songs stay on your page as singles, with all their plays, likes and votes.',
      confirmLabel: 'Take down',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiCall({ url: `/v1/releases/${rel.releaseId}`, method: 'delete' });
      showToast(`Took down ${rel.title}`, 'success');
      fetchReleases(user.userId);
      refetchSongs();
    } catch (err) {
      console.error('Release removal failed:', err);
      showToast("Couldn't take down that release. Try again.", 'error');
    }
  };

  const renderMusic = () => (
    <MusicCatalog
      songs={songs}
      releases={releases}
      defaultSongId={defaultSong?.songId || null}
      canEdit={canEdit}
      deletingSongId={deletingSongId}
      onOpenSong={openStudio}
      onUpload={() => setShowUploadWizard(true)}
      onNewRelease={() => setReleaseWizard({ release: null })}
      onEditRelease={openReleaseEditor}
      onRemoveRelease={removeRelease}
      onSetFeatured={setFeaturedSong}
      onDeleteSong={handleDeleteSong}
      onLyricsHelp={() => setShowLyricsTour(true)}
    />
  );

  // The song open in the studio, with the release it belongs to.
  const studioSong = studioSongId ? songs.find((s) => (s.songId || s.id) === studioSongId) || null : null;
  const studioRelease = studioSong?.releaseId ? releases.find((r) => r.releaseId === studioSong.releaseId) || null : null;

  const renderFans = () => (
    <FansTab
      artistId={user.userId}
      featuredCover={buildUrl(defaultSong?.artworkUrl) || (hasOwnPhoto ? displayPhoto : null)}
      canEdit={canEdit}
    />
  );

  const renderRaces = () => (
    <RacesTab
      artistId={user.userId}
      place={{ id: userProfile.jurisdiction?.jurisdictionId || null, name: artistJurisdiction }}
      displayName={shownName}
      photoUrl={hasOwnPhoto ? displayPhoto : null}
      featuredCover={buildUrl(defaultSong?.artworkUrl) || (hasOwnPhoto ? displayPhoto : null)}
      score={userProfile.score}
      votes={totalVotes}
      supporters={supporters}
      canEdit={canEdit}
    />
  );

  const songCover = buildUrl(defaultSong?.artworkUrl) || (hasOwnPhoto ? displayPhoto : null);

  // A team member sees the numbers; payouts, bank and invites stay with the artist.
  const renderEarnings = () => (
    <EarningsTab
      artistId={user.userId}
      artistName={shownName}
      summary={earningsSummary}
      loaded={statsLoaded}
      stripeStatus={stripeStatus}
      payouts={payoutHistory}
      phoneVerified={Boolean(user.phoneVerified)}
      onVerifyPhone={() => setShowPhoneVerify(true)}
      referralCode={referralCode}
      featuredCover={songCover}
      readOnly={onTeam}
      onChanged={() => fetchStats(user.userId)}
    />
  );

  // Your page | Settings. Settings (#settings) is the artist's own account, so
  // a team member only gets the page.
  const renderProfile = () => (
    <>
      {!onTeam && (
        <div className="af-seg ap-switch" role="group" aria-label="Profile">
          {[['profile', 'Your page'], ['settings', 'Settings']].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeTab === id}
              className={activeTab === id ? 'is-on' : ''}
              onClick={() => { if (activeTab !== id) navigate({ hash: `#${id}` }, { state: { preserveScroll: true } }); }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {activeTab === 'settings' ? (
        <SettingsSide
          userId={user.userId}
          isArtist={isArtistRole}
          owner={{ username: shownName, photoUrl: userProfile.photoUrl }}
          announceWins={announceWins}
          supported={supportedArtist}
          pending={pendingSupportedArtist}
          pendingDate={pendingEffective}
          cancelling={cancellingPending}
          onPickArtist={() => setShowArtistPicker(true)}
          onCancelPending={cancelPendingArtist}
          onPassword={() => setShowChangePassword(true)}
          onDelete={() => setShowDeleteWizard(true)}
        />
      ) : (
        <YourPage
          artistId={user.userId}
          name={shownName}
          place={[artistJurisdiction, artistGenre].filter(Boolean).join(', ')}
          bio={userProfile.bio || ''}
          photo={hasOwnPhoto ? displayPhoto : null}
          song={defaultSong}
          songCover={songCover || backimage}
          profile={userProfile}
          canEdit={canEdit}
          onTeam={onTeam}
          onEditPhoto={() => setEditProfile('photo')}
          onEditBio={() => setEditProfile('bio')}
          onPlay={playDefaultSong}
          onPickSong={() => setShowDefaultSongWizard(true)}
          onSaveLinks={saveLinks}
          onAgreement={downloadOwnershipContract}
        />
      )}
    </>
  );

  const renderPanel = () => {
    switch (activeTab) {
      case 'music':
        return renderMusic();
      case 'fans':
        return renderFans();
      case 'races':
        return renderRaces();
      case 'earnings':
        return renderEarnings();
      case 'profile':
      case 'settings':
        return renderProfile();
      case 'home':
      default:
        return (
          <ArtistHomeTab
            artistId={user.userId}
            setupSteps={setupSteps}
            onSetupAction={handleSetupAction}
            totals={{ plays: totalPlays, followers, supporters }}
            latestWin={latestWin}
            earningsSummary={earningsSummary}
            phoneVerified={Boolean(user.phoneVerified)}
            onVerifyPhone={() => setShowPhoneVerify(true)}
            supportersCount={supporters}
            onGoTab={goToTab}
            jurisdictionId={userProfile.jurisdiction?.jurisdictionId}
            placeName={artistJurisdiction}
            releases={releases}
            songs={songs}
            onOpenSong={openStudio}
            featuredCover={buildUrl(defaultSong?.artworkUrl) || (hasOwnPhoto ? displayPhoto : null)}
            photoUrl={hasOwnPhoto ? displayPhoto : null}
            canEdit={canEdit}
          />
        );
    }
  };

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------
  return (
    <Layout backgroundImage={backimage}>
      <div className="artist-dashboard ds">
        <div className="dashboard-content">
          <TeamSwitcher me={authUser} />
          <header className="ad-head ad-head--artist">
            {/* Phones: the photo and name open the public page (no room for the
                Your page button beside Upload). */}
            <Link to={`/artist/${user.userId}`} className="ad-head__id" aria-label={onTeam ? 'View page' : 'View my page'}>
              {hasOwnPhoto ? (
                <img
                  src={displayPhoto}
                  alt=""
                  className="ad-head__avatar"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                <span className="ad-head__avatar ad-head__avatar--placeholder" aria-hidden="true">
                  {artistInitial}
                </span>
              )}
              <span className="ad-head__go" aria-hidden="true">
                <strong><span>{shownName}</span> <ChevronRight size={16} /></strong>
                {onTeam ? 'See the page' : 'See your page'}
              </span>
            </Link>
            <div className="ad-head__copy">
              <h1 id="artist-dashboard-title">{shownName}</h1>
              <p className="ad-head__facts">
                {[handleUnder(userProfile), placeLine, `${levelLabel} tier`].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="ad-head__actions">
              {canEdit && (
                <button
                  type="button"
                  className="artist-btn artist-btn--primary ad-head__upload"
                  aria-label="Upload"
                  onClick={() => setShowUploadWizard(true)}
                >
                  <Upload size={18} aria-hidden="true" /> <span className="ad-head__label">Upload</span>
                </button>
              )}
              <Link to={`/artist/${user.userId}`} className="artist-btn artist-btn--ghost ad-head__view">
                <ExternalLink size={18} aria-hidden="true" /> {onTeam ? 'View page' : 'Your page'}
              </Link>
            </div>
          </header>

          <DashboardTabs active={panelId} onSelect={goToTab} />

          <div
            key={panelId}
            className="ad-tabpanel"
            role="tabpanel"
            id={`ad-panel-${panelId}`}
            aria-labelledby={`ad-tab-${panelId}`}
          >
            {renderPanel()}
          </div>
        </div>

        {/* Wizards and modals */}
        {showUploadWizard && (
          <UploadWizard
            show={showUploadWizard}
            onClose={() => setShowUploadWizard(false)}
            onUploadSuccess={handleUploadSuccess}
            userProfile={userProfile}
            visitor={Boolean(user?.visitor)}
          />
        )}

        {releaseWizard && (
          <NewReleaseWizard
            open
            release={releaseWizard.release}
            songs={songs}
            onClose={() => setReleaseWizard(null)}
            onUploadNew={canEdit ? () => setShowUploadWizard(true) : undefined}
            followerCount={followers}
            onSaved={() => {
              fetchReleases(user.userId);
              refetchSongs();
            }}
          />
        )}

        {editProfile && (
          <EditProfileWizard
            show
            startOn={editProfile}
            onClose={() => setEditProfile(null)}
            userProfile={userProfile}
            onSuccess={handleProfileUpdate}
          />
        )}

        {showDefaultSongWizard && (
          <ChangeDefaultSongWizard
            show={showDefaultSongWizard}
            onClose={() => setShowDefaultSongWizard(false)}
            songs={songs}
            currentDefaultSongId={defaultSong?.songId}
            onSuccess={() => refetchDefaultSong()}
          />
        )}

        {showDeleteWizard && <DeleteAccountWizard show={showDeleteWizard} onClose={() => setShowDeleteWizard(false)} />}

        {studioSong && activeTab === 'music' && (
          <SongStudio
            key={studioSongId}
            song={studioSong}
            tab={studio.tab}
            onTab={setStudioTab}
            onClose={closeStudio}
            artistId={user.userId}
            artistName={shownName}
            release={studioRelease}
            isFeatured={defaultSong?.songId === studioSongId}
            canEdit={canEdit}
            onSongChanged={() => refetchSongs()}
            onLyricsHelp={() => {
              closeStudio();
              setShowLyricsTour(true);
            }}
          />
        )}

        {showLyricsTour && (
          <Suspense fallback={null}>
            <UnisTour
              steps={lyricsTourSteps({ hasSongs: songs.length > 0 })}
              onClose={() => setShowLyricsTour(false)}
              onAction={(action) => {
                if (action === 'start' && songs[0]) openStudio(songs[0], 'lyrics');
              }}
            />
          </Suspense>
        )}

        <SupportedArtistPicker
          show={showArtistPicker}
          onClose={() => setShowArtistPicker(false)}
          userId={user.userId}
          currentArtistId={supportedArtist?.userId || null}
          userJurisdictionId={userProfile?.jurisdiction?.jurisdictionId}
          userJurisdictionName={userProfile?.jurisdiction?.name}
          onSuccess={() => {
            setShowArtistPicker(false);
            handleProfileUpdate();
          }}
        />

        <PhoneVerificationModal show={showPhoneVerify} onClose={() => setShowPhoneVerify(false)} onVerified={handlePhoneVerified} />

        <ChangePasswordWizard show={showChangePassword} onClose={() => setShowChangePassword(false)} />
      </div>
    </Layout>
  );
};

export default ArtistDashboard;

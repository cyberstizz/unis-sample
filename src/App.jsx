import React, { Suspense, useEffect } from 'react';
import lazyWithRetry from './utils/lazyWithRetry';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import ScrollToTop from './components/ScrollToTop';
import ShareSheetHost from './components/ShareSheetHost';   // ★ Share sheet with Unis Code
import MorphRouter from './components/MorphRouter'; // ★ Morph: covers fly into their page
import LightPulse from './components/LightPulse'; // ★ Pulse: the light breathes with the kick
import { PlayerProvider } from './context/playercontext';
import ListenMeter from './components/ListenMeter';
import { RewardProvider } from './context/RewardContext';
import { FeedbackProvider } from './context/FeedbackContext';
import Player from './player';
import Sidebar from './sidebar';
import Feed from './feed';
import HomePage from './homePage';
import BottomBar from './components/BottomBar';
import SongNotification from './songNotification';
import PrivateRoute from './components/PrivateRoute';
import AdminRoute from './AdminRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TeamProvider } from './context/TeamContext';
import WinnersNotification from './winnersNotification';
import useActivityTracker from './hooks/useActivityTracker';
import RewardScoreSync from './RewardScoreSync';
import ThemeDocumentSync from "./ThemeDocumentSync";
import { resolveGate } from './prelaunch/prelaunchConfig';
import { SplashHold, markAppReady } from './boot/bootSplash';
import UnisLoader from './components/UnisLoader';
import TourLauncher from './tour/TourLauncher';
// ★ Google Ads tag for remarketing (Dec 2026): loads only after a yes to advertising cookies.
import { startGoogleTag } from './utils/googleTag';

// Theme
import './theme.scss';
import './unis-design-tokens.scss';
import './visual-fixes.scss';   

// ─── Pages load on demand ──────────────────────────────────────────────────
// Every page below is its own file in the build and downloads the first time
// someone opens it (lazyWithRetry = React.lazy + one reload after a deploy).
// Before, the whole app (admin pages, PDF export, charts, the help center,
// legal text) came down with the first page: 2.6 MB of JavaScript, 800 KB
// compressed, about three quarters of it unused on the feed. The feed, the
// player, the sidebar and the notifications stay in the main file because
// almost every visit needs them right away.
const ArtistPage = lazyWithRetry(() => import('./artistpage'));
const SongPage = lazyWithRetry(() => import('./songPage'));
const PlaylistPage = lazyWithRetry(() => import('./playlistPage'));
// ★ Your library: every playlist you made or saved, plus local and official picks (Nov 2026).
const LibraryPage = lazyWithRetry(() => import('./libraryPage'));
// Full videos are off for now: videoPage.jsx stays in the repo, unrouted,
// until video uploads come back.
const VoteAwards = lazyWithRetry(() => import('./voteawards'));
const Profile = lazyWithRetry(() => import('./profile'));
const ChartsPage = lazyWithRetry(() => import('./chartsPage'));
// Old ranking addresses (Leaderboards, Milestones, the winners archive) all land on Charts.
import { LeaderboardsRedirect, MilestonesRedirect, WinnersArchiveRedirect } from './chartsRedirects';
const Earnings = lazyWithRetry(() => import('./earnings'));
const FindPage = lazyWithRetry(() => import('./findpage'));
const PrivacyPolicy = lazyWithRetry(() => import('./privacyPolicy'));
const TermsOfService = lazyWithRetry(() => import('./termsOfService'));
const CookiePolicy = lazyWithRetry(() => import('./cookiePolicy'));
// ★ Cookie banner + Cookie settings (Nov 2026). Not lazy: it shows on first visit.
import CookieConsent from './CookieConsent';
const ReportInfringement = lazyWithRetry(() => import('./reportInfringement'));
const ArtistDashboard = lazyWithRetry(() => import('./artistDashboard'));
const ReleasePage = lazyWithRetry(() => import('./releasePage'));
const JurisdictionPage = lazyWithRetry(() => import('./jurisdictionPage'));
const Login = lazyWithRetry(() => import('./pages/Login'));
const ResetPassword = lazyWithRetry(() => import('./pages/ResetPassword'));
const WaitlistPage = lazyWithRetry(() => import('./WaitlistPage'));
const VerifyEmail = lazyWithRetry(() => import('./pages/VerifyEmail'));
const DiscoverPage = lazyWithRetry(() => import('./DiscoverPage'));
const BrowseTagPage = lazyWithRetry(() => import('./BrowseTagPage'));
const ListenerPage = lazyWithRetry(() => import('./ListenerPage'));
const MessagesPage = lazyWithRetry(() => import('./MessagePage'));
const HelpPage = lazyWithRetry(() => import('./HelpPage'));
const FeaturesPage = lazyWithRetry(() => import('./FeaturesPage'));
const PlaybackSettingsPage = lazyWithRetry(() => import('./PlaybackSettings'));
const MixEditorPage = lazyWithRetry(() => import('./MixEditorPage'));
const LikedSongsPage = lazyWithRetry(() => import('./LibraryLists').then((m) => ({ default: m.LikedSongsPage })));
const RecentlyPlayedPage = lazyWithRetry(() => import('./LibraryLists').then((m) => ({ default: m.RecentlyPlayedPage })));
const StatsPage = lazyWithRetry(() => import('./StatsPage'));   // ★ Your stats
const PosterPage = lazyWithRetry(() => import('./PosterPage'));   // ★ Printable poster
const RewindPage = lazyWithRetry(() => import('./RewindPage')); // ★ Rewind (year-end recap)
const ComingSoon = lazyWithRetry(() => import('./prelaunch/ComingSoon'));
const JoinPage = lazyWithRetry(() => import('./JoinPage'));
const TeamLanding = lazyWithRetry(() => import('./TeamLanding'));
const TeamJoin = lazyWithRetry(() => import('./TeamJoin'));
const TeamHome = lazyWithRetry(() => import('./TeamHome'));
const AwardPage = lazyWithRetry(() => import('./AwardPage'));
const PlusPage = lazyWithRetry(() => import('./PlusPage'));
const SponsorPage = lazyWithRetry(() => import('./SponsorPage'));
const SponsorLanding = lazyWithRetry(() => import('./SponsorLanding'));
const WaitlistLanding = lazyWithRetry(() => import('./WaitlistLanding'));

// Admin pages
const AdminPlaylistPage = lazyWithRetry(() => import('./admin/AdminPlaylistPage'));
const AdminDashboard = lazyWithRetry(() => import('./admin/AdminDashboard'));
const ModerationQueue = lazyWithRetry(() => import('./admin/ModerationQueue'));
const DmcaClaimDetail = lazyWithRetry(() => import('./admin/DmcaClaimDetail'));
const UserManagement = lazyWithRetry(() => import('./admin/UserManagement'));
const UserDetail = lazyWithRetry(() => import('./admin/UserDetail'));
const AnalyticsPage = lazyWithRetry(() => import('./admin/AnalyticsPage'));
const AuditLog = lazyWithRetry(() => import('./admin/AuditLog'));
const RoleManagement = lazyWithRetry(() => import('./admin/RoleManagement'));
const MetricsPage = lazyWithRetry(() => import('./admin/metrics/MetricsPage'));
const CodesAdmin = lazyWithRetry(() => import('./admin/CodesAdmin'));
const TeamAdmin = lazyWithRetry(() => import('./admin/TeamAdmin'));
const AnnouncementsAdmin = lazyWithRetry(() => import('./admin/AnnouncementsAdmin'));
const RankingsAdmin = lazyWithRetry(() => import('./admin/RankingsAdmin'));
const CommunityShareAdmin = lazyWithRetry(() => import('./admin/CommunityShareAdmin'));
const SponsorsAdmin = lazyWithRetry(() => import('./admin/SponsorsAdmin'));

/**
 * AuthRequiredRoute — hard gate for pages that genuinely need a logged-in user.
 * If the user is a guest, redirects to /login.
 * Used for: profile, earnings, artistDashboard, voteawards
 */
const AuthRequiredRoute = () => {
  const { user, authLoaded } = useAuth();
  if (!authLoaded) return <SplashHold />;
  if (!user) return <Navigate to="/login" />;
  return <Outlet />;
};

// What the page area shows while a page's code downloads for the first time.
// React Router 7 keeps the current page on screen during in-app navigation
// until the next one is ready, so this mostly appears when someone opens a
// shared link straight to a page. The height keeps the player and the
// notifications from jumping while it loads. On a first visit the launch
// splash is still up, and SplashHold keeps it there until the page is ready;
// after that, the in-app loader (the same sweep as the splash) shows.
const PageFallback = () => (
  <div className="route-loading" aria-busy="true" style={{ minHeight: '100vh' }}>
    <SplashHold />
    {/* Once the launch splash is gone, the same light-sweep logo shows here
        instead of a blank page. */}
    <UnisLoader label="" />
  </div>
);

const SearchRedirect = () => {
  const { search } = useLocation();
  return <Navigate to={`/discover${search}`} replace />;
};

const AppLayout = () => {
  const { pathname } = useLocation();
  const { user, authLoaded } = useAuth();
  const isAuthPage = pathname === '/login' || pathname === '/register' || pathname.startsWith('/reset-password');

  useActivityTracker();

  // ★ PRE-LAUNCH GATE (see src/prelaunch/prelaunchConfig.js). When the gate is
  //   off this is always 'app' and everything below renders exactly as before.
  const gate = resolveGate({ pathname, user, authLoaded });
  if (gate === 'wait') return <SplashHold />;               // no flash while auth resolves
  if (gate === 'enter') return <Navigate to="/" replace />; // admin already signed in
  if (gate === 'comingSoon') {
    return (
      <Suspense fallback={<SplashHold />}>
        <ComingSoon />
      </Suspense>
    );
  }
  if (gate === 'backstage') {
    return (
      <div className="app-wrapper">
        <Suspense fallback={<SplashHold />}>
          <Login />
        </Suspense>
      </div>
    );
  }
  // 'open' = signup-support pages (verify email, reset password, legal, report,
  // help, waitlist, sponsor) rendered on their own: no sidebar, player or
  // notifications. The two pitch pages (/sponsor for shop owners, /waitlist
  // for people outside Harlem) and the booking form are always standalone.
  const isSponsorPage = pathname === '/sponsor' || pathname.startsWith('/sponsor/');
  // /waitlist (the pitch) and /waitlist/join (the visitor sign-up form).
  const isWaitlistPitch = pathname === '/waitlist' || pathname.startsWith('/waitlist/');
  // The street team pages and /join links stand alone too.
  const isTeamPage = pathname === '/team' || pathname.startsWith('/team/');
  const isJoinLink = pathname === '/join' || pathname.startsWith('/join/');
  const isPosterPage = pathname.startsWith('/poster/');   // ★ printable sheet, no app chrome
  const chromeless = gate === 'open' || isSponsorPage || isWaitlistPitch || isTeamPage || isJoinLink || isPosterPage;

  return (
    <div className="app-wrapper">
      {/* Resets scroll on navigation. Must be inside <Router> to read location,
          and outside <Routes> so it survives route changes. */}
      <ScrollToTop />
      <ShareSheetHost />
      {!isAuthPage && !chromeless && <Sidebar />}

      <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Public routes — no auth needed at all */}
        <Route path="/login" element={<Login />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />  
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/cookie" element={<CookiePolicy />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/report" element={<ReportInfringement />} />
        <Route path="/waitlist" element={<WaitlistLanding />} />
        <Route path="/waitlist/join" element={<WaitlistPage />} />
        <Route path="/sponsor" element={<SponsorLanding />} />
        <Route path="/sponsor/book" element={<SponsorPage />} />
        <Route path="/join" element={<JoinPage />} />
        <Route path="/join/:code" element={<JoinPage />} />
        <Route path="/team" element={<TeamLanding />} />
        <Route path="/team/join" element={<TeamJoin />} />
        <Route path="/team/me" element={<TeamHome />} />

        {/* Browsable routes — guests can view these freely */}
        <Route element={<PrivateRoute />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/feed" element={<Feed />} />
          <Route path="/artist/:artistId" element={<ArtistPage />} />
          <Route path="/song/:songId" element={<SongPage />} />
          <Route path="/playlists" element={<LibraryPage />} />
          <Route path="/playlist/:playlistId" element={<PlaylistPage />} />
          <Route path="/playlist/:playlistId/mix/:index" element={<MixEditorPage />} />
          <Route path="/settings/playback" element={<PlaybackSettingsPage />} />
          <Route path="/release/:releaseId" element={<ReleasePage />} />
          {/* Full videos are off for now: old video links land on Home. */}
          <Route path="/video/:videoId" element={<Navigate to="/" replace />} />
          <Route path="/jurisdiction/:jurisdiction" element={<JurisdictionPage />} />
          <Route path="/milestones" element={<MilestonesRedirect />} />
          <Route path="/leaderboards" element={<LeaderboardsRedirect />} />
          <Route path="/charts" element={<ChartsPage />} />
          <Route path="/findpage" element={<FindPage />} />
          <Route path="/discover" element={<DiscoverPage />} />        
          <Route path="/browse/:kind/:slug" element={<BrowseTagPage />} />
          <Route path="/user/:userId" element={<ListenerPage />} />    
          <Route path="/award/:awardId" element={<AwardPage />} />
          <Route path="/search" element={<SearchRedirect />} />        
          <Route path="/voteawards" element={<VoteAwards />} />   
          <Route path="/jurisdiction/:jurisdiction/winners" element={<WinnersArchiveRedirect />} />
        </Route>

        {/* Protected routes — must be logged in */}
        <Route element={<AuthRequiredRoute />}>
          <Route path="/profile" element={<Profile />} />
          <Route path="/earnings" element={<Earnings />} />
          <Route path="/artistDashboard" element={<ArtistDashboard />} />
          <Route path="/messages" element={<MessagesPage />} />
          <Route path="/plus" element={<PlusPage />} />
          <Route path="/liked" element={<LikedSongsPage />} />
          <Route path="/recent" element={<RecentlyPlayedPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/poster/:kind/:id" element={<PosterPage />} />
          <Route path="/rewind/:year" element={<RewindPage />} />
        </Route>

        {/* Admin routes — all tiers */}
        <Route element={<AdminRoute requiredLevel="moderator" />}>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/moderation" element={<ModerationQueue />} />
          <Route path="/admin/analytics" element={<AnalyticsPage />} />
          <Route path="/admin/playlists" element={<AdminPlaylistPage />} />
        </Route>

        {/* Admin routes — admin + super admin */}
        <Route element={<AdminRoute requiredLevel="admin" />}>
          <Route path="/admin/users" element={<UserManagement />} />
          <Route path="/admin/users/:userId" element={<UserDetail />} />
          <Route path="/admin/moderation/dmca/:claimId" element={<DmcaClaimDetail />} />
          <Route path="/admin/metrics" element={<MetricsPage />} />
          <Route path="/admin/rankings" element={<RankingsAdmin />} />
          <Route path="/admin/community-share" element={<CommunityShareAdmin />} />
          <Route path="/admin/sponsors" element={<SponsorsAdmin />} />
          <Route path="/admin/codes" element={<CodesAdmin />} />
          <Route path="/admin/team" element={<TeamAdmin />} />
          <Route path="/admin/announcements" element={<AnnouncementsAdmin />} />
        </Route>

        {/* Admin routes — super admin only */}
        <Route element={<AdminRoute requiredLevel="super_admin" />}>
          <Route path="/admin/audit" element={<AuditLog />} />
          <Route path="/admin/roles" element={<RoleManagement />} />
        </Route>
      </Routes>
      </Suspense>

      {/* Only show notifications for logged-in users */}
     {!isAuthPage && !chromeless && user && <WinnersNotification />}
     {!isAuthPage && !chromeless && <SongNotification />}

      {!isAuthPage && !chromeless && <Player />}
      {!isAuthPage && !chromeless && <LightPulse />}
      {!isAuthPage && !chromeless && <BottomBar />}

      {/* First-visit guided tour of the interface (src/tour). Starts by
          itself once per account, on the feed; Help → "Take the tour"
          replays it. */}
      {!isAuthPage && !chromeless && <TourLauncher />}
    </div>
  );
};

const App = () => {
  // The launch splash (index.html) leaves once React is up and nothing is
  // holding it (see src/boot/bootSplash.js).
  useEffect(() => { markAppReady(); }, []);
  // Google Ads tag (src/utils/googleTag.js). Waits for a yes to advertising
  // cookies and does nothing until VITE_GOOGLE_ADS_ID is set in Netlify.
  // Covers the Coming Soon page too, since App wraps every page.
  useEffect(() => startGoogleTag(), []);

  return (
  <RewardProvider>
    <FeedbackProvider>
      <AuthProvider>
        <ThemeDocumentSync />
        <RewardScoreSync />
        <TeamProvider>
          <PlayerProvider>
            <ListenMeter /> {/* ★ listening time for Your stats; only watches the player */}
            <Router>
              <MorphRouter>
                <AppLayout />
              </MorphRouter>
              <CookieConsent />
            </Router>
          </PlayerProvider>
        </TeamProvider>
      </AuthProvider>
    </FeedbackProvider>
  </RewardProvider>
  );
};

export default App;
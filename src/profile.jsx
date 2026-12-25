// src/profile.jsx
// The listener's own page, /profile (Dec 2026 craft pass, canvas "Unis artist
// dashboard craft pass", page "Listener page"). Same frame as the artist
// dashboard (dashShell.scss); the tabs live in src/listener/.
//
//   Home      the artist you back · your climb · last 4 weeks · new music
//   Votes     every pick, the winners in gold · what's still open
//   Invite    who came with you · your code · what it's made you
//   Profile   Your page | Settings (#settings opens the second: the side menu
//             and the links in our emails land there)
//
// The open tab is the URL hash. #activity and #earn, the old names, still work.
// Core data: GET /v1/users/profile-summary/{userId}; each tab loads the rest.
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, ExternalLink } from 'lucide-react';
import Layout from './layout';
import UnisLoader from './components/UnisLoader';
import { useAuth } from './context/AuthContext';
import { apiCall } from './components/axiosInstance';
import { useFeedback, errorMessage } from './context/FeedbackContext';
import { PlayerContext } from './context/playercontext';
import buildUrl from './utils/buildUrl';
import { nameOf } from './utils/displayName';
import EditProfileWizard from './editProfileWizard';
import DeleteAccountWizard from './deleteAccountWizard';
import ChangePasswordWizard from './changePasswordWizard';
import SupportedArtistPicker from './SupportedArtistPicker';
import AuthGateSheet, { useAuthGate } from './AuthGateSheet';
import ListenerHome from './listener/ListenerHome';
import ListenerVotes from './listener/ListenerVotes';
import ListenerInvite from './listener/ListenerInvite';
import ListenerProfile from './listener/ListenerProfile';
import ListenerSettings from './listener/ListenerSettings';
import Face from './listener/Face';
import { LEVELS, RING } from './listener/listenerUtils';
import { sinceText } from './artistFans/fansUtils';
import './dashShell.scss';
import './artistFans/artistFans.scss';
import './artistMoney/artistMoney.scss';
import './artistProfile/artistProfile.scss';
import './listener/listener.scss';

const TABS = [
  { id: 'home', label: 'Home' },
  { id: 'votes', label: 'Votes' },
  { id: 'invite', label: 'Invite' },
  { id: 'profile', label: 'Profile' },
];
const PANEL_IDS = [...TABS.map((t) => t.id), 'settings'];
const OLD_NAMES = { activity: 'votes', earn: 'invite' };
const tabFromHash = (hash) => {
  const raw = String(hash || '').replace(/^#/, '');
  const id = OLD_NAMES[raw] || raw;
  return PANEL_IDS.includes(id) ? id : 'home';
};

// The links the profile call saves together.
const LINK_KEYS = ['instagramUrl', 'tiktokUrl', 'twitterUrl', 'youtubeUrl', 'contactEmail'];

const ProfileTabs = ({ active, onSelect }) => {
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
    <div className="ad-tabs" role="tablist" aria-label="Your page">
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
            id={`lp-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`lp-panel-${tab.id}`}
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

const Profile = () => {
  const { user, authLoaded, isGuest } = useAuth();
  const { requestPlay } = React.useContext(PlayerContext);
  const { triggerGate, gateProps } = useAuthGate();
  const location = useLocation();
  const navigate = useNavigate();

  // When the session dies (expired JWT → 401 → AuthContext clears `user`),
  // open the auth gate instead of stranding the user. Waits for authLoaded so
  // the gate never flashes during the first auth check.
  useEffect(() => {
    if (authLoaded && isGuest) triggerGate('profile');
  }, [authLoaded, isGuest, triggerGate]);

  const activeTab = tabFromHash(location?.hash);
  const panelId = activeTab === 'settings' ? 'profile' : activeTab; // Settings is a side of Profile
  const goToTab = useCallback(
    (id) => {
      const next = PANEL_IDS.includes(id) ? id : 'home';
      navigate({ hash: next === 'home' ? '' : `#${next}` });
    },
    [navigate]
  );

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [editing, setEditing] = useState(null); // 'photo' | 'bio'
  const [showDeleteWizard, setShowDeleteWizard] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showArtistPicker, setShowArtistPicker] = useState(false);
  const [cancellingPending, setCancellingPending] = useState(false);
  const feedback = useFeedback();

  const fetchSummary = useCallback(async (userId, quiet = false) => {
    if (!userId) return;
    const startedAt = performance.now();
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const res = await apiCall({
        url: `/v1/users/profile-summary/${userId}`,
        useCache: !quiet,
      });
      setSummary(res.data);
      const ms = Math.round(performance.now() - startedAt);
      console.log(`[Profile] action=fetch_summary userId=${userId} status=ok durationMs=${ms}`);
    } catch (err) {
      const ms = Math.round(performance.now() - startedAt);
      console.error(`[Profile] action=fetch_summary userId=${userId} status=fail durationMs=${ms} err=`, err);
      if (!quiet) setError('Your page didn’t load. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.userId) fetchSummary(user.userId);
  }, [user?.userId, fetchSummary]);

  const reload = useCallback(() => {
    if (user?.userId) fetchSummary(user.userId, true);
  }, [user?.userId, fetchSummary]);

  const cancelPendingArtist = async () => {
    if (!user?.userId) return;
    setCancellingPending(true);
    const startedAt = performance.now();
    try {
      await apiCall({
        method: 'delete',
        url: `/v1/users/${user.userId}/supported-artist/pending`,
      });
      const ms = Math.round(performance.now() - startedAt);
      console.log(`[Profile] action=cancel_pending_artist status=ok durationMs=${ms}`);
      feedback.success('You’re keeping your artist');
      reload();
    } catch (err) {
      const ms = Math.round(performance.now() - startedAt);
      console.error(`[Profile] action=cancel_pending_artist status=fail durationMs=${ms} err=`, err);
      feedback.error(errorMessage(err, "Couldn't cancel the pending change. Try again."));
    } finally {
      setCancellingPending(false);
    }
  };

  if (!user) {
    return (
      <Layout>
        <div className="lx-center">
          Please sign in to view your profile.
        </div>
        <AuthGateSheet {...gateProps} />
      </Layout>
    );
  }

  if (loading) {
    return (
      <Layout>
        <div className="lx-center"><UnisLoader label="Loading your page..." /></div>
      </Layout>
    );
  }

  if (error || !summary) {
    return (
      <Layout>
        <div className="lx-center" role="alert">
          <p>{error || 'Your page didn’t load.'}</p>
          <button type="button" className="artist-btn artist-btn--primary" onClick={() => fetchSummary(user.userId)}>Try again</button>
        </div>
      </Layout>
    );
  }

  const { profile, supportedArtist, pendingSupportedArtist, voteHistory, referralCode, settings } = summary;

  const score = Number(profile.score) || 0;
  const rawLevel = String(profile.level || 'silver').toLowerCase();
  const level = LEVELS.find((l) => l.id === rawLevel) || LEVELS[0];
  const place = profile.jurisdiction?.name || user.jurisdiction?.name || null;
  const me = { name: nameOf(profile, 'You'), photo: buildUrl(profile.photoUrl) || null };
  const since = sinceText(profile.createdAt);

  // The server sends the first moment of next month in Eastern time.
  const pendingDate = pendingSupportedArtist?.effectiveDate
    ? new Date(pendingSupportedArtist.effectiveDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
    : null;

  const patchProfile = (patch) => setSummary((s) => ({ ...s, profile: { ...s.profile, ...patch } }));
  const patchSettings = (patch) => setSummary((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  // One link at a time from Your page. The call saves all five together, so
  // the others go along as they are. Answers whether it worked.
  const saveLinks = async (patch, message) => {
    const links = Object.fromEntries(LINK_KEYS.map((k) => [k, profile[k] || '']));
    try {
      await apiCall({ method: 'put', url: `/v1/users/profile/${user.userId}`, data: { ...links, ...patch } });
      patchProfile(patch);
      feedback.success(message);
      return true;
    } catch (err) {
      console.error('[Profile] action=save_links status=fail err=', err);
      feedback.error(errorMessage(err, 'That link didn’t save. Try again.'));
      return false;
    }
  };

  const playDefaultSong = () => {
    if (!supportedArtist?.defaultSong) {
      console.warn('[Profile] action=play_default status=skip reason=no_song');
      return;
    }
    const song = supportedArtist.defaultSong;
    const songId = song.songId;
    const songUrl = buildUrl(song.fileUrl);
    const artworkResolved = buildUrl(song.artworkUrl) || buildUrl(supportedArtist.photoUrl) || me.photo;

    // No /play POST here: the Player counts the play (15s / 25% gate).
    requestPlay({
      type: 'song',
      id: songId,
      songId,
      url: songUrl,
      fileUrl: songUrl,
      title: song.title,
      artist: nameOf(supportedArtist),
      artistName: nameOf(supportedArtist),
      artistId: supportedArtist.userId,
      artwork: artworkResolved,
      artworkUrl: artworkResolved,
    });
  };

  const switchSide = (id) => {
    if (activeTab !== id) navigate({ hash: `#${id}` }, { state: { preserveScroll: true } });
  };

  const renderPanel = () => {
    if (panelId === 'votes') return <ListenerVotes />;
    if (panelId === 'invite') return <ListenerInvite me={me} code={referralCode} />;
    if (panelId === 'profile') {
      return (
        <>
          <div className="af-seg ap-switch" role="group" aria-label="Profile">
            {[['profile', 'Your page'], ['settings', 'Settings']].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={activeTab === id} className={activeTab === id ? 'is-on' : ''} onClick={() => switchSide(id)}>{label}</button>
            ))}
          </div>
          {activeTab === 'settings' ? (
            <ListenerSettings
              userId={user.userId}
              settings={settings}
              onSettings={patchSettings}
              onPassword={() => setShowChangePassword(true)}
              onDelete={() => setShowDeleteWizard(true)}
            />
          ) : (
            <ListenerProfile
              userId={user.userId}
              me={me}
              level={level.id}
              levelName={level.name}
              place={place}
              profile={profile}
              votes={voteHistory?.totalCount ?? 0}
              artist={supportedArtist}
              showTopFour={settings?.showTopFour !== false}
              onShowTopFour={(value) => patchSettings({ showTopFour: value })}
              onEditPhoto={() => setEditing('photo')}
              onEditBio={() => setEditing('bio')}
              onPickArtist={() => setShowArtistPicker(true)}
              onSaveLinks={saveLinks}
            />
          )}
        </>
      );
    }
    return (
      <ListenerHome
        userId={user.userId}
        me={me}
        level={level.id}
        score={score}
        artist={supportedArtist}
        pending={pendingSupportedArtist}
        pendingDate={pendingDate}
        cancelling={cancellingPending}
        onPlay={playDefaultSong}
        onPickArtist={() => setShowArtistPicker(true)}
        onCancelPending={cancelPendingArtist}
      />
    );
  };

  const publicPage = `/user/${user.userId}`;

  return (
    <Layout>
      <div className="lx ds">
        <header className="ad-head ad-head--artist">
          <Link to={publicPage} className="ad-head__id" aria-label="See your profile">
            <Face src={profile.photoUrl} name={me.name} className="ad-head__avatar lx-ava" style={{ '--lx-ring': RING[level.id] }} />
            <span className="ad-head__go" aria-hidden="true">
              <strong><span>{me.name}</span> <ChevronRight size={16} /></strong>
              See your profile
            </span>
          </Link>
          <div className="ad-head__copy">
            <h1>{me.name}</h1>
            <p className="ad-head__facts">{[place, level.name, since && `on Unis since ${since}`].filter(Boolean).join(', ')}</p>
          </div>
          <div className="ad-head__actions">
            <Link to={publicPage} className="artist-btn artist-btn--ghost ad-head__view">
              <ExternalLink size={17} aria-hidden="true" /> <span className="ad-head__label">Your profile</span>
            </Link>
          </div>
        </header>

        <ProfileTabs active={panelId} onSelect={goToTab} />

        <div key={panelId} className="ad-tabpanel" role="tabpanel" id={`lp-panel-${panelId}`} aria-labelledby={`lp-tab-${panelId}`}>
          {renderPanel()}
        </div>

        {editing && (
          <EditProfileWizard
            show
            startOn={editing}
            onClose={() => setEditing(null)}
            userProfile={profile}
            onSuccess={reload}
          />
        )}

        {showDeleteWizard && (
          <DeleteAccountWizard
            show={showDeleteWizard}
            onClose={() => setShowDeleteWizard(false)}
          />
        )}

        <ChangePasswordWizard
          show={showChangePassword}
          onClose={() => setShowChangePassword(false)}
        />

        <SupportedArtistPicker
          show={showArtistPicker}
          onClose={() => setShowArtistPicker(false)}
          userId={user.userId}
          currentArtistId={supportedArtist?.userId || null}
          userJurisdictionId={user.jurisdiction?.jurisdictionId}
          userJurisdictionName={user.jurisdiction?.name}
          onSuccess={reload}
        />
      </div>
    </Layout>
  );
};

export default Profile;

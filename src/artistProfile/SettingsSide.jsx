// src/artistProfile/SettingsSide.jsx
// The dashboard's Profile tab, "Settings" side (Dec 2026 craft pass, Drop 5).
// It took over from the gear: /artistDashboard#settings opens it, which is
// where the side menu and the "Manage emails" links in our emails point.
//
// Short groups of rows, and each row says how it's set right now.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AudioLines, Bell, ChevronRight, Heart, KeyRound, Mail, SquareCheckBig, Trophy } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { useAuth } from '../context/AuthContext';
import { useFeedback, errorMessage } from '../context/FeedbackContext';
import UnisWordmark from '../components/UnisWordmark';
import VoteHistoryModal from '../voteHistoryModal';
import { PerArtistSheet, Switch } from '../ReleaseAlertSettings';
import TeamPanel from '../TeamPanel';
import buildUrl from '../utils/buildUrl';
import { nameOf } from '../utils/displayName';
import { LEVEL_LABELS, usePlaybackSettings } from '../utils/playbackSettings';
import { fetchAlertSettings, fetchFollowedArtists, saveAlertSettings } from '../utils/releaseAlerts';
import { plural } from '../artistFans/fansUtils';
import '../artistFans/artistFans.scss';
import '../artistMoney/artistMoney.scss';
import './artistProfile.scss';

// The same seven as theme.scss. Everything exported here is shared with the
// listener page's settings (listener/ListenerSettings).
const COLOURS = [
  { id: 'blue', label: 'Blue', hex: '#163387' },
  { id: 'red', label: 'Red', hex: '#B51C24' },
  { id: 'green', label: 'Green', hex: '#0F7A3E' },
  { id: 'orange', label: 'Orange', hex: '#C44B0A' },
  { id: 'purple', label: 'Purple', hex: '#4A1A8C' },
  { id: 'yellow', label: 'Gold', hex: '#C49A0A' },
  { id: 'dianna', label: 'Dianna', hex: '#8a6a0c' },
];

export const Colour = ({ userId }) => {
  const { theme, setTheme } = useAuth();
  return (
    <section className="af-panel ae-card" aria-labelledby="ap-col-h">
      <div className="af-panel__head"><h3 id="ap-col-h">Your color</h3><span>On every device you use</span></div>
      <div className="ap-colours" role="radiogroup" aria-labelledby="ap-col-h">
        {COLOURS.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={theme === c.id} className={theme === c.id ? 'is-on' : ''} style={{ '--c': c.hex }} onClick={() => { if (theme !== c.id) setTheme(c.id, userId); }}>
            <i aria-hidden="true"><UnisWordmark height={15} theme={c.id} decorative /></i>{c.label}
          </button>
        ))}
      </div>
    </section>
  );
};

export const Group = ({ id, title, place = '', children }) => (
  <section className={`af-panel ae-card ${place}`} aria-labelledby={id}>
    <div className="af-panel__head"><h3 id={id}>{title}</h3></div>
    <ul className="ae-rows ap-rows">{children}</ul>
  </section>
);

export const Words = ({ title, text }) => <div><strong>{title}</strong>{text && <p>{text}</p>}</div>;
export const Ico = ({ children }) => <span className="ae-ico" aria-hidden="true">{children}</span>;

// A whole row that opens something.
export const OpenRow = ({ icon, title, text, onClick, to, disabled }) => {
  const inside = <><Ico>{icon}</Ico><Words title={title} text={text} />{!disabled && <ChevronRight size={18} aria-hidden="true" />}</>;
  return (
    <li className="is-open-row">
      {to ? <Link to={to}>{inside}</Link> : <button type="button" onClick={onClick} disabled={disabled}>{inside}</button>}
    </li>
  );
};

// New music from artists they follow.
export const Tells = ({ children }) => {
  const feedback = useFeedback();
  const [settings, setSettings] = useState(null);
  const [following, setFollowing] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchAlertSettings()
      .then((s) => { if (alive) setSettings(s || { inApp: true, email: true }); })
      .catch((err) => { console.error('Alert settings failed:', err); if (alive) setSettings({ inApp: true, email: true }); });
    fetchFollowedArtists()
      .then((list) => { if (alive) setFollowing(list.length); })
      .catch((err) => console.error('Followed artists failed:', err));
    return () => { alive = false; };
  }, []);

  const save = async (patch, message) => {
    const before = settings;
    setSettings((s) => ({ ...s, ...patch }));
    try {
      const saved = await saveAlertSettings(patch);
      if (saved && typeof saved.inApp === 'boolean') setSettings(saved);
      feedback.success(message);
    } catch (err) {
      setSettings(before);
      feedback.error(errorMessage(err, 'Couldn’t save that. Try again.'));
    }
  };

  return (
    <Group id="ap-tell-h" title="What Unis tells you" place="is-early">
      {children}
      <li>
        <Ico><Bell size={20} /></Ico><Words title="New music, in Unis" text="From artists you follow." />
        <Switch on={Boolean(settings?.inApp)} label="New music in Unis" disabled={!settings} onChange={(v) => save({ inApp: v }, v ? 'New music alerts are on in Unis' : 'New music alerts are off in Unis')} />
      </li>
      <li>
        <Ico><Mail size={20} /></Ico><Words title="New music, by email" text="One email a day at most." />
        <Switch on={Boolean(settings?.email)} label="New music by email" disabled={!settings} onChange={(v) => save({ email: v }, v ? 'New music emails are on' : 'New music emails are off')} />
      </li>
      <OpenRow icon={<Heart size={20} />} title="Choose artist by artist" text={following === null ? 'Every release, big ones only, or off.' : following === 0 ? 'You don’t follow anyone yet.' : plural(following, 'artist')} onClick={() => setOpen(true)} />
      {open && <PerArtistSheet onClose={() => setOpen(false)} />}
    </Group>
  );
};

// When the artist or a song wins, Unis can post it on its own socials.
const Posts = ({ userId, initial }) => {
  const feedback = useFeedback();
  const [on, setOn] = useState(initial !== false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setOn(initial !== false); }, [initial]);

  const save = async (value) => {
    const before = on;
    setOn(value);
    setSaving(true);
    try {
      await apiCall({ method: 'patch', url: `/v1/users/${userId}/preferences`, data: { announceWins: value } });
      feedback.success(value ? 'Unis can announce your wins' : 'Unis won’t announce your wins');
    } catch (err) {
      console.error('Announce wins failed:', err);
      setOn(before);
      feedback.error(errorMessage(err, 'Couldn’t save that. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Group id="ap-post-h" title="What Unis posts">
      <li>
        <Ico><Trophy size={20} /></Ico><Words title="Announce my wins" text="Unis can share your awards on its Instagram and TikTok." />
        <Switch on={on} label="Announce my wins" disabled={saving} onChange={save} />
      </li>
    </Group>
  );
};

export const PlaybackRow = () => {
  const [playback] = usePlaybackSettings();
  const volume = playback.level === 'off' ? 'Volume as uploaded' : `${LEVEL_LABELS[playback.level]} volume`;
  const between = { mix: 'Unis Mix between songs', crossfade: `${playback.crossfadeSec} second crossfade` }[playback.transitions] || 'no transitions';
  return <OpenRow icon={<AudioLines size={20} />} title="Playback" text={`${volume}, ${between}`} to="/settings/playback" />;
};

const Listener = ({ supported, pending, pendingDate, cancelling, onPickArtist, onCancelPending }) => {
  const [votes, setVotes] = useState(null); // null = loading, false = failed
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    apiCall({ url: '/v1/vote/history', method: 'get' })
      .then((res) => { if (alive) setVotes(Array.isArray(res.data) ? res.data : []); })
      .catch((err) => { console.error('Vote history failed:', err); if (alive) setVotes(false); });
    return () => { alive = false; };
  }, []);

  const face = supported && (buildUrl(supported.photoUrl) || buildUrl(supported.defaultSong?.artworkUrl));
  const cast = votes === null ? 'Counting…' : votes === false ? 'Couldn’t load them. Try again later.' : votes.length ? `${plural(votes.length, 'vote')} cast` : 'None yet';

  return (
    <Group id="ap-lis-h" title="You as a listener">
      <li>
        {supported ? (
          <>
            {face ? <img src={face} alt="" className="ap-face" /> : <span className="ap-face" aria-hidden="true">{nameOf(supported, '?').charAt(0).toUpperCase()}</span>}
            <div>
              <strong>You support <Link to={`/artist/${supported.userId}`}>{nameOf(supported)}</Link></strong>
              {pending
                ? <p>Switching to {nameOf(pending)}{pendingDate ? ` on ${pendingDate}` : ''}.</p>
                : <p>15% of your share goes to them.</p>}
            </div>
            {pending
              ? <button type="button" className="ae-link" onClick={onCancelPending} disabled={cancelling}>{cancelling ? 'Cancelling…' : 'Cancel switch'}</button>
              : <button type="button" className="ae-link" onClick={onPickArtist}>Change <ChevronRight size={16} aria-hidden="true" /></button>}
          </>
        ) : (
          <>
            <Ico><Heart size={20} /></Ico><Words title="No artist yet" text="Back one artist. 15% of your share goes to them." />
            <button type="button" className="ae-link" onClick={onPickArtist}>Choose <ChevronRight size={16} aria-hidden="true" /></button>
          </>
        )}
      </li>
      <OpenRow icon={<SquareCheckBig size={20} />} title="Your votes" text={cast} onClick={() => setOpen(true)} disabled={!votes || !votes.length} />
      <PlaybackRow />
      <VoteHistoryModal show={open} onClose={() => setOpen(false)} votes={votes || []} />
    </Group>
  );
};

export const Account = ({ onPassword, onDelete }) => (
  <Group id="ap-acc-h" title="Account" place="is-last">
    <li><Ico><KeyRound size={20} /></Ico><Words title="Password" /><button type="button" className="ae-link" onClick={onPassword} aria-label="Change password">Change <ChevronRight size={16} aria-hidden="true" /></button></li>
    <li className="is-plain"><p>Deleting your account can’t be undone.</p><button type="button" className="ae-link is-danger" onClick={onDelete}>Delete account</button></li>
  </Group>
);

const SettingsSide = ({ userId, isArtist, owner, announceWins, supported, pending, pendingDate, cancelling, onPickArtist, onCancelPending, onPassword, onDelete }) => (
  <div className="af ap">
    <Colour userId={userId} />
    <div className="ap-cols">
      <div>
        {isArtist && <TeamPanel owner={owner} className="is-early" />}
        {isArtist && <Posts userId={userId} initial={announceWins} />}
        <Account onPassword={onPassword} onDelete={onDelete} />
      </div>
      <div>
        <Tells />
        <Listener supported={supported} pending={pending} pendingDate={pendingDate} cancelling={cancelling} onPickArtist={onPickArtist} onCancelPending={onCancelPending} />
      </div>
    </div>
  </div>
);

export default SettingsSide;

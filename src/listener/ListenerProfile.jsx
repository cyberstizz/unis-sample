// src/listener/ListenerProfile.jsx
// Profile → Your page on the listener's own page: their public profile
// (/user/:id) as other people meet it, changed where it sits.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Pencil, Plus, X } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { useFeedback, errorMessage } from '../context/FeedbackContext';
import useArtworkPalette from '../hooks/useArtworkPalette';
import ArtistPhotosManager from '../artistPhotosManager';
import MessagePickerSheet from '../MessagePickerSheet';
import { Switch } from '../ReleaseAlertSettings';
import { LinksPanel } from '../artistProfile/YourPage';
import { plural } from '../artistFans/fansUtils';
import { nameOf } from '../utils/displayName';
import Face from './Face';
import { RING } from './listenerUtils';
import '../messages.scss'; // the song picker's look

const FOUR = 4;

const TopFour = ({ userId, start, shown: startShown, onShown }) => {
  const feedback = useFeedback();
  const [songs, setSongs] = useState(start);
  const [shown, setShown] = useState(startShown);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);

  // The whole list is saved in order after each change.
  const save = async (next, message) => {
    const before = songs;
    setSongs(next);
    setSaving(true);
    try {
      const res = await apiCall({ method: 'put', url: '/v1/users/me/top-four', data: { songIds: next.map((s) => s.songId) } });
      if (Array.isArray(res.data?.songs)) setSongs(res.data.songs);
      feedback.success(message, { id: 'top-four' });
    } catch (err) {
      setSongs(before);
      feedback.error(errorMessage(err, 'Your top four didn’t save. Try again.'), { id: 'top-four' });
    } finally {
      setSaving(false);
    }
  };

  const pick = (r) => {
    setPicking(false);
    if (songs.some((s) => s.songId === r.id)) { feedback.info(`“${r.name}” is already in your top four`); return; }
    save([...songs, { songId: r.id, title: r.name, artistName: r.subtitle || '', artworkUrl: r.artworkUrl }], `“${r.name}” is in your top four`);
  };

  const toggle = async (value) => {
    setShown(value);
    try {
      await apiCall({ method: 'patch', url: `/v1/users/${userId}/preferences`, data: { showTopFour: value } });
      feedback.success(value ? 'Your top four is on your profile' : 'Your top four is hidden. Only you can see it', { id: 'top-four' });
      onShown(value);
    } catch (err) {
      setShown(!value);
      feedback.error(errorMessage(err, 'That didn’t save. Try again.'), { id: 'top-four' });
    }
  };

  return (
    <section className="af-panel ae-card is-top" aria-labelledby="lx-four-h">
      <div className="af-panel__head lx-four__head"><h3 id="lx-four-h">Your top four</h3><span>On your profile <Switch on={shown} label="Show my top four on my profile" onChange={toggle} /></span></div>
      <ul className="lx-shelf lx-four">
        {songs.map((s) => (
          <li key={s.songId}>
            <Link to={`/song/${s.songId}`}><Face square src={s.artworkUrl} name={s.title} /><strong>{s.title}</strong><span>{s.artistName}</span></Link>
            <button type="button" className="lx-four__off" disabled={saving} onClick={() => save(songs.filter((x) => x.songId !== s.songId), `“${s.title}” is out of your top four`)} aria-label={`Remove ${s.title}`}><X size={17} aria-hidden="true" /></button>
          </li>
        ))}
        {songs.length < FOUR && (
          <li><button type="button" className="lx-four__add" disabled={saving} onClick={() => setPicking(true)}><Plus size={22} aria-hidden="true" /> Pick a song</button></li>
        )}
      </ul>
      <MessagePickerSheet open={picking} mode="four" onClose={() => setPicking(false)} onPick={pick} />
    </section>
  );
};

const ListenerProfile = ({ userId, me, level, levelName, place, profile, votes, artist, showTopFour, onShowTopFour, onEditPhoto, onEditBio, onPickArtist, onSaveLinks }) => {
  const palette = useArtworkPalette(me.photo);
  const [page, setPage] = useState(null); // the public profile's extras
  useEffect(() => {
    let alive = true;
    apiCall({ method: 'get', url: `/v1/users/${userId}/listener-profile`, useCache: false })
      .then((res) => { if (alive) setPage(res.data || {}); })
      .catch((err) => { console.error('[Listener] public profile failed:', err?.message || err); if (alive) setPage({ failed: true }); });
    return () => { alive = false; };
  }, [userId]);

  const facts = [place, page && !page.failed && plural(page.followers, 'follower'), plural(votes, 'vote')].filter(Boolean).join(', ');

  return (
    <div className="af ap">
      <section className="lx-poster" style={{ '--lx-ring': RING[level], ...(palette.ready ? { '--lx-deep': palette.deep, '--lx-glow': palette.glow } : {}) }} aria-label="Your page">
        <div className="lx-poster__photo"><Face src={me.photo} name={me.name} /><span className={`lx-poster__level is-${level}`}>{levelName}</span></div>
        <button type="button" className="ap-glass lx-poster__change" onClick={onEditPhoto}><Camera size={17} aria-hidden="true" /> {me.photo ? <><span>Change photo</span><span>Photo</span></> : 'Add a photo'}</button>
        <p className="lx-poster__kicker">This is what people see.</p>
        <h2 className={me.name.length > 14 ? 'is-long' : ''}>{me.name}</h2>
        <p className="lx-poster__facts">{facts}</p>
        <p className="lx-poster__bio">{profile.bio || 'Say who you are in a line or two.'}</p>
        <button type="button" className="ap-glass lx-poster__edit" onClick={onEditBio}><Pencil size={16} aria-hidden="true" /> Edit name and bio</button>
        <div className="lx-poster__back">
          {artist && <Face src={artist.photoUrl} name={nameOf(artist)} />}
          <div><small>You back</small><strong>{artist ? nameOf(artist) : 'No artist yet'}</strong></div>
          <button type="button" className="ap-glass" onClick={onPickArtist}>{artist ? 'Change' : 'Choose'}</button>
        </div>
      </section>

      {page && !page.failed && page.topFour && <TopFour userId={userId} start={page.topFour.songs || []} shown={showTopFour} onShown={onShowTopFour} />}
      <LinksPanel profile={profile} onSave={onSaveLinks} />
      <ArtistPhotosManager artistId={userId} addText="Add shows, friends, your block" />
    </div>
  );
};

export default ListenerProfile;

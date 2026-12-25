// src/artistProfile/YourPage.jsx
// The dashboard's Profile tab, "Your page" side (Dec 2026 craft pass, canvas
// "Unis artist dashboard craft pass", page "Drop 5").
//
// The artist sees their page the way listeners meet it and changes each part
// where it sits: photo, name and bio, first song, links, photos. The poster
// wears the photo's colours; everything else follows the theme.
import React, { useState } from 'react';
import { Camera, Download, Instagram, Mail, Music2, Pencil, Play, Youtube } from 'lucide-react';
import ArtistPhotosManager from '../artistPhotosManager';
import useArtworkPalette from '../hooks/useArtworkPalette';
import '../artistFans/artistFans.scss';
import '../artistMoney/artistMoney.scss';
import './artistProfile.scss';

// The X logo mark (lucide only has the old bird).
const XMark = ({ size }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
);

const LINKS = [
  { key: 'instagramUrl', label: 'Instagram', icon: Instagram, placeholder: 'instagram.com/yourname', type: 'url' },
  { key: 'tiktokUrl', label: 'TikTok', icon: Music2, placeholder: 'tiktok.com/@yourname', type: 'url' },
  { key: 'twitterUrl', label: 'X', icon: XMark, placeholder: 'x.com/yourname', type: 'url' },
  { key: 'youtubeUrl', label: 'YouTube', icon: Youtube, placeholder: 'youtube.com/@yourchannel', type: 'url' },
  { key: 'contactEmail', label: 'Contact email', icon: Mail, placeholder: 'you@example.com', type: 'email' },
];

// "https://www.instagram.com/lenoxkane/" → "lenoxkane": the part they'd know.
const short = (field, value) => {
  if (!value || field.type === 'email') return value;
  try {
    const u = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return decodeURIComponent(u.pathname).replace(/^\/+|\/+$/g, '') || u.hostname.replace(/^www\./, '');
  } catch {
    return value;
  }
};

// The server only takes http(s) links, so a bare "instagram.com/me" gets https://.
const clean = (field, raw) => {
  const v = String(raw || '').trim();
  return !v || field.type !== 'url' || /^https?:\/\//i.test(v) ? v : `https://${v}`;
};

const LinkField = ({ field, value, canEdit, onSave }) => {
  const [draft, setDraft] = useState(null); // null = not editing
  const [saving, setSaving] = useState(false);
  const Icon = field.icon;

  const save = async (e) => {
    e.preventDefault();
    const next = clean(field, draft);
    if (next === (value || '')) { setDraft(null); return; }
    setSaving(true);
    const ok = await onSave({ [field.key]: next }, next ? `${field.label} saved` : `${field.label} removed`);
    setSaving(false);
    if (ok) setDraft(null);
  };

  if (draft !== null) {
    return (
      <li className="is-open">
        <form onSubmit={save} noValidate>
          <label htmlFor={`ap-${field.key}`}>{field.label}</label>
          <input
            id={`ap-${field.key}`} type={field.type} inputMode={field.type} value={draft} placeholder={field.placeholder}
            autoComplete="off" autoCapitalize="none" spellCheck="false" autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setDraft(null); }}
          />
          <button type="submit" className="artist-btn artist-btn--primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="ae-link" onClick={() => setDraft(null)} disabled={saving}>Cancel</button>
        </form>
      </li>
    );
  }
  const inside = (
    <>
      <span className="ae-ico" aria-hidden="true"><Icon size={20} /></span>
      <span className="ap-links__text"><small>{field.label}</small><b className={value ? '' : 'is-add'}>{value ? short(field, value) : canEdit ? 'Add' : 'Not added'}</b></span>
    </>
  );
  return (
    <li>
      {canEdit
        ? <button type="button" onClick={() => setDraft(value || '')} aria-label={value ? `Change ${field.label}: ${short(field, value)}` : `Add ${field.label}`}>{inside}</button>
        : <div>{inside}</div>}
    </li>
  );
};

// Shared with the listener page (listener/ListenerProfile).
export const LinksPanel = ({ profile, canEdit = true, mine = true, onSave }) => (
  <section className="af-panel ae-card" aria-labelledby="ap-links-h">
    <div className="af-panel__head"><h3 id="ap-links-h">{mine ? 'Your links' : 'Links'}</h3><span>{LINKS.filter((f) => profile[f.key]).length} of {LINKS.length} on {mine ? 'your' : 'the'} page</span></div>
    <ul className="ap-links">
      {LINKS.map((f) => <LinkField key={f.key} field={f} value={profile[f.key] || ''} canEdit={canEdit} onSave={onSave} />)}
    </ul>
  </section>
);

const YourPage = ({
  artistId, name, place, bio, photo, song, songCover, profile, canEdit, onTeam,
  onEditPhoto, onEditBio, onPlay, onPickSong, onSaveLinks, onAgreement,
}) => {
  const palette = useArtworkPalette(photo);

  return (
    <div className="af ap">
      <section className={`ap-poster ${photo ? '' : 'is-bare'}`} style={palette.ready ? { '--ap-deep': palette.deep } : undefined} aria-label={onTeam ? 'The page' : 'Your page'}>
        {photo && <img src={photo} alt="" className="ap-poster__photo" />}
        {canEdit && <button type="button" className="ap-glass ap-poster__change" onClick={onEditPhoto}><Camera size={17} aria-hidden="true" /> {photo ? 'Change photo' : 'Add a photo'}</button>}
        <div className="ap-poster__say">
          <p className="ap-poster__kicker">This is what people see.</p>
          <h2 className={name.length > 14 ? 'is-long' : ''}>{name}</h2>
          {place && <p className="ap-poster__place">{place}</p>}
          <p className={`ap-poster__bio ${bio ? '' : 'is-empty'}`}>{bio || 'Tell people where you’re from and what you make. Two lines is plenty.'}</p>
          {canEdit && (
            <button type="button" className="ap-glass" onClick={onEditBio}><Pencil size={16} aria-hidden="true" /> {onTeam ? 'Edit the bio' : 'Edit name and bio'}</button>
          )}
          <div className="ap-first">
            {song && (
              <button type="button" className="ap-first__cover" onClick={onPlay} aria-label={`Play ${song.title}`}>
                <img src={songCover} alt="" /><Play size={20} fill="currentColor" aria-hidden="true" />
              </button>
            )}
            <div><small>Plays first on {onTeam ? 'the' : 'your'} page</small><strong>{song?.title || 'No song picked yet'}</strong></div>
            {canEdit && <button type="button" className="ap-glass" onClick={onPickSong}>{song ? 'Change' : 'Choose'}</button>}
          </div>
        </div>
      </section>

      <LinksPanel profile={profile} canEdit={canEdit} mine={!onTeam} onSave={onSaveLinks} />

      <ArtistPhotosManager artistId={artistId} canEdit={canEdit} mine={!onTeam} />

      {!onTeam && (
        <section className="af-panel ae-card ap-own" aria-labelledby="ap-own-h">
          <div><h3 id="ap-own-h">You own your music.</h3><p>It’s in writing, with your name on it.</p></div>
          <button type="button" className="artist-btn artist-btn--ghost" onClick={onAgreement}><Download size={18} aria-hidden="true" /> Download your agreement</button>
        </section>
      )}
    </div>
  );
};

export default YourPage;

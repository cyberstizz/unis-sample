// src/InboxParts.jsx — the pieces the Messages inbox is built from.
// Signed-off mockup "Unis messages inbox" (Dec 2026, Master Craftsmanship).
//
//   Avatar         round face, or initials; supporter ring and online dot
//   VerifiedCheck  the artist tick
//   PeopleStrip    the circles: New music, then who's active, then random
//                  people from your area (no dot) so the row is never empty
//   SongTag        the song in a chat's latest message, in its cover's colours
//   ArtistPosters  "Say hi to the artists around you": top three as posters,
//                  the next two as rows. First visit on phones, and the right
//                  side on computers until a chat is open.
// Styles: messagesInbox.scss.
import React, { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiCall } from './components/axiosInstance';
import { PlayerContext } from './context/playercontext';
import { useFeedback } from './context/FeedbackContext';
import useArtworkPalette from './hooks/useArtworkPalette';
import buildUrl from './utils/buildUrl';
import { nameOf } from './utils/displayName';
import { PlayGlyph, PauseGlyph, NoteIcon } from './icons/UnisIcons';
import { NewMusicTile } from './NewReleases';

function initials(name) {
  // The server sends null, not nothing, when the account is gone.
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

export const VerifiedCheck = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="Artist" className="udm-check">
    <path d="M12 1.8l2.6 1.9 3.2-.2 1 3.1 2.8 1.6-.6 3.1 1.6 2.8-2.2 2.3-.1 3.2-3.1.7-1.9 2.6-3-1.1-3 1.1-1.9-2.6-3.1-.7-.1-3.2L1.3 14l1.6-2.8-.6-3.1 2.8-1.6 1-3.1 3.2.2z" />
    <path d="M8 12.4l2.7 2.7L16.2 9.6" fill="none" stroke="#000" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Avatar with the optional supporter ring and online dot. */
export const Avatar = ({ name, photoUrl, size = 56, ring = false, online = false }) => {
  const [failed, setFailed] = useState(false);
  const face = photoUrl && !failed ? (
    <img className="udm-avatar" src={buildUrl(photoUrl)} alt="" onError={() => setFailed(true)} />
  ) : (
    <span className="udm-avatar udm-mono" style={{ fontSize: Math.round(size * 0.32) }} aria-hidden="true">
      {initials(name)}
    </span>
  );
  return (
    <span className={`udm-face${ring ? ' udm-face--ring' : ''}`} style={{ width: size, height: size }}>
      {face}
      {online && <span className="udm-online" aria-hidden="true" />}
    </span>
  );
};

// ── The circles ──────────────────────────────────────────────────────────────
const STRIP_MAX = 12;
const firstName = (name) => (name || 'Unknown').split(' ')[0];

/**
 * active  conversations whose other person is online now
 * nearby  people from GET /v1/messages/nearby, or null while loading
 */
export const PeopleStrip = ({ active, nearby, areaId, areaName, onOpenMusic, onOpenChat, onPressChat }) => {
  const navigate = useNavigate();
  const strangers = (nearby || []).slice(0, Math.max(0, STRIP_MAX - active.length));

  return (
    <section className="udm-strip" aria-label={`New music and people in ${areaName}`}>
      <NewMusicTile areaId={areaId} onOpen={onOpenMusic} />
      {active.map((c) => (
        <button
          type="button"
          key={c.id}
          className="udm-strip__item"
          onPointerDown={() => onPressChat(c)}
          onClick={() => onOpenChat(c)}
          aria-label={`${c.otherUsername || 'Unknown'}, active now. Open chat`}
        >
          <Avatar name={c.otherUsername} photoUrl={c.otherPhotoUrl} size={64} ring={c.otherSupportsMe} online />
          <span className="udm-strip__name">{firstName(c.otherUsername)}</span>
        </button>
      ))}
      {strangers.map((p) => (
        <button
          type="button"
          key={p.userId}
          className="udm-strip__item"
          onClick={() => navigate(p.role === 'artist' ? `/artist/${p.userId}` : `/user/${p.userId}`)}
          aria-label={`${p.name}, from ${areaName}. View profile`}
        >
          <Avatar name={p.name} photoUrl={p.photoUrl} size={64} />
          <span className="udm-strip__name">{firstName(p.name)}</span>
        </button>
      ))}
      {nearby === null && [0, 1, 2, 3].slice(active.length).map((i) => (
        <span key={i} className="udm-strip__item" aria-hidden="true">
          <span className="udm-skel udm-strip__skel" />
          <span className="udm-skel udm-skel--line udm-strip__skel-name" />
        </span>
      ))}
    </section>
  );
};

// ── The song in the latest message ───────────────────────────────────────────
export const SongTag = ({ songId, title, artworkUrl }) => {
  const { requestPlay, currentMedia, isPlaying, togglePlayPause } = useContext(PlayerContext) || {};
  const feedback = useFeedback();
  const [busy, setBusy] = useState(false);
  const art = buildUrl(artworkUrl);
  const palette = useArtworkPalette(art);
  const isCurrent = String(currentMedia?.songId ?? currentMedia?.id ?? '') === String(songId);
  const playing = isCurrent && isPlaying;

  const play = async (e) => {
    e.stopPropagation();
    if (isCurrent) { togglePlayPause(); return; }
    setBusy(true);
    try {
      const { data } = await apiCall({ method: 'get', url: `/v1/media/song/${songId}` });
      const url = buildUrl(data?.fileUrl);
      if (!url) throw new Error('no audio file');
      const cover = buildUrl(data.artworkUrl) || art;
      requestPlay({
        ...data,
        id: songId,
        songId,
        type: 'song',
        artist: nameOf(data.artist),
        artistName: nameOf(data.artist),
        artistId: data.artist?.userId || data.artistId,
        artwork: cover,
        artworkUrl: cover,
        url,
        fileUrl: url,
      });
    } catch (err) {
      console.error('[Messages] playing a shared song failed:', err?.message || err);
      feedback.error(`Couldn't play ${title}. Try again.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span
      className={`udm-songtag${isCurrent ? ' is-current' : ''}`}
      style={palette.ready ? { '--tag-bg': palette.rest1 } : undefined}
    >
      {art
        ? <img src={art} alt="" className="udm-songtag__art" />
        : <span className="udm-songtag__art"><NoteIcon size={14} tone="on" /></span>}
      <span className="udm-songtag__title">{title}</span>
      <button
        type="button"
        className="udm-songtag__play"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={play}
        disabled={busy}
        aria-label={`${playing ? 'Pause' : 'Play'} ${title}`}
      >
        {playing ? <PauseGlyph size={11} /> : <PlayGlyph size={11} />}
      </button>
    </span>
  );
};

// ── Artists around you ───────────────────────────────────────────────────────
const Poster = ({ artist, rank, hasChat, onMessage, onOpen }) => {
  const [failed, setFailed] = useState(false);
  const photo = failed ? null : buildUrl(artist.photoUrl);
  const palette = useArtworkPalette(photo);
  return (
    <article className="udm-poster" style={palette.ready ? { '--poster-deep': palette.deep } : undefined}>
      {photo
        ? <img src={photo} alt="" className="udm-poster__photo" onError={() => setFailed(true)} />
        : <span className="udm-poster__mono" aria-hidden="true">{initials(artist.name)}</span>}
      <button type="button" className="udm-poster__open" onClick={onOpen} aria-label={`View ${artist.name}'s page`} />
      <div className="udm-poster__foot">
        <p className="udm-poster__line">
          <span className="udm-poster__rank">{rank}</span>
          <span className="udm-poster__name">
            <span className="udm-poster__name-text">{artist.name}</span>
            <VerifiedCheck size={16} />
          </span>
        </p>
        <button
          type="button"
          className="udm-poster__btn"
          onClick={onMessage}
          aria-label={`${hasChat ? 'Open chat with' : 'Message'} ${artist.name}`}
        >
          {hasChat ? 'Open chat' : 'Message'}
        </button>
      </div>
    </article>
  );
};

/**
 * suggestions  { status: 'idle' | 'loading' | 'ready' | 'none', items, live }
 * fallback     shown instead of the artists when the area has no ranking yet
 */
export const ArtistPosters = ({ suggestions, areaName, hasChatWith, onMessage, fallback }) => {
  const navigate = useNavigate();
  const { status, items, live } = suggestions;
  const loading = status === 'idle' || status === 'loading';

  return (
    <section className="udm-artists" aria-labelledby="udm-artists-title" aria-busy={loading}>
      <h2 id="udm-artists-title" className="udm-artists__title">Say hi to the artists <em>around you</em></h2>
      {status === 'none' ? fallback : (
        <>
          <p className="udm-artists__sub">Top in {areaName} {live ? 'this week' : 'last week'}</p>
          <div className="udm-posters">
            {loading
              ? [0, 1, 2].map((i) => <span key={i} className="udm-skel udm-poster" aria-hidden="true" />)
              : items.slice(0, 3).map((a, i) => (
                <Poster
                  key={a.id}
                  artist={a}
                  rank={a.rank || i + 1}
                  hasChat={hasChatWith(a.id)}
                  onMessage={() => onMessage(a)}
                  onOpen={() => navigate(`/artist/${a.id}`)}
                />
              ))}
          </div>
          {!loading && items.length > 3 && (
            <div className="udm-artists__more">
              {items.slice(3, 5).map((a, i) => (
                <div key={a.id} className="udm-artists__row">
                  <span className="udm-artists__rank">{a.rank || i + 4}</span>
                  <button type="button" className="udm-artists__who" onClick={() => navigate(`/artist/${a.id}`)} aria-label={`View ${a.name}'s page`}>
                    <Avatar name={a.name} photoUrl={a.photoUrl} size={48} />
                    <span className="udm-artists__name">{a.name}</span>
                    <VerifiedCheck />
                  </button>
                  <button
                    type="button"
                    className="udm-pill-btn"
                    onClick={() => onMessage(a)}
                    aria-label={`${hasChatWith(a.id) ? 'Open chat with' : 'Message'} ${a.name}`}
                  >
                    {hasChatWith(a.id) ? 'Open chat' : 'Message'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
};

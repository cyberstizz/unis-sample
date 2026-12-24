// ─────────────────────────────────────────────────────────────────────────────
// RaceDuo: a race with one entry in it (Dec 2026).
//
// One song on the board isn't a race yet, so it isn't painted and it has no
// percentage. The song takes one part of the view and the artist who made it
// takes the other: two sharp pictures and a clean cut between them. In the
// artist race it's the other way round: the artist, then their song.
// ─────────────────────────────────────────────────────────────────────────────
import React from 'react';
import { Eq, Picture, PlayBtn } from './musicKit';
import { useSongMenuGestures } from '../SongMenu';
import { nameSize } from '../utils/raceView';
import { followersLine } from '../utils/musicFacts';
import './raceDuo.scss';

const sizeVars = (name) => {
  const { word, line } = nameSize(name);
  return { '--word': word, '--line': line };
};

/** The song's half: its cover, its title, ▶. */
export const SongPanel = ({ song, entry, tag, live = false, isNow, playing, onOpen, onPlay, onMenu, className = '' }) => {
  const gestures = useSongMenuGestures(song, onMenu);
  return (
    <div className={`duo-panel duo-panel--song ${className}`.trim()} style={sizeVars(entry.name)} {...gestures}>
      <Picture src={entry.artwork} morph={`song:${entry.id}`} eager />
      <span className="duo-shade" aria-hidden="true" />
      <button type="button" className="duo-open" onClick={() => onOpen(entry)}
        aria-label={`${tag}: ${entry.name}${entry.artistName ? ` by ${entry.artistName}` : ''}. Open the song`}>
        <span className="duo-tag">{live && <Eq />}{tag}</span>
        <span className="duo-title">{entry.name}</span>
        {entry.artistName && <span className="duo-sub">{entry.artistName}</span>}
      </button>
      <PlayBtn size={56} className="duo-play" title={entry.name} isNow={isNow} playing={playing} onClick={(e) => onPlay(e, entry)} />
    </div>
  );
};

/** The artist's half: their photo and their name. */
export const ArtistPanel = ({ artist: a, tag, live = false, onOpen, className = '' }) => {
  const where = [a.area, followersLine(a.followers)].filter(Boolean).join(', ');
  return (
    <div className={`duo-panel duo-panel--artist ${className}`.trim()} style={sizeVars(a.name)}>
      <Picture src={a.photo} morph={`artist:${a.id}`} initial={a.name} eager />
      <span className="duo-shade" aria-hidden="true" />
      <button type="button" className="duo-open" onClick={() => onOpen(a)} aria-label={`${tag}: ${a.name}. Open their page`}>
        <span className="duo-tag">{live && <Eq />}{tag}</span>
        <span className="duo-person">{a.name}</span>
        {where && <span className="duo-sub">{where}</span>}
        {a.bio && <span className="duo-bio">{a.bio}</span>}
      </button>
    </div>
  );
};

/** Both halves, the race's own entry first. */
export default function RaceDuo({ first, second }) {
  return <div className={`duo${second ? '' : ' duo--one'}`}>{first}{second}</div>;
}

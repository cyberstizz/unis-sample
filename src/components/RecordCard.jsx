// src/components/RecordCard.jsx — every win is a record.
//
// The award card (Dec 2026, canvas "Unis artist dashboard craft pass", page
// Award card). An artist's photo is the label in the middle of the record; a
// song's record slides out from behind its cover. The finish (silver,
// rainbow, gold, black) comes from the length of the race, and the Unis logo
// wears the viewer's theme.
//
// Used on the award page, the artist page's trophy case, the feed's winners
// and the dashboard's shelf. The look is in recordCard.scss, sized from the
// card's own width; utils/foil.js moves the light (CSS variables only, no
// re-renders).
import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import useArtworkPalette from '../hooks/useArtworkPalette';
import { attachFoil } from '../utils/foil';
import UnisWordmark from './UnisWordmark';
import './recordCard.scss';

/**
 * props:
 *   type     'artist' | 'song'
 *   finish   'silver' | 'rainbow' | 'gold' | 'black'
 *   award    "Artist of the Week"
 *   art      picture URL; without one, `initial` on a theme-coloured tile
 *   name     the artist, or the song's title
 *   line     where and when ("Harlem, Dec 7 to 13")
 *   motion   { touch, tilt, idle } passed to attachFoil
 *   open     a race still to win: an empty groove waiting for its record
 *   next     with open: the next one to be decided, drawn brighter
 *   to       makes the card a link; label = its accessible name
 */
export default function RecordCard({
  type = 'artist',
  finish = 'silver',
  award,
  art,
  initial = '?',
  name,
  line,
  motion = {},
  open = false,
  next = false,
  to,
  label,
  className = '',
}) {
  const rootRef = useRef(null);
  const { touch = false, tilt = false, idle = false } = motion;
  const palette = useArtworkPalette(open ? null : art || null);
  const song = type === 'song';

  useEffect(() => {
    if (open || !rootRef.current) return undefined;
    return attachFoil(rootRef.current, { touch, tilt, idle });
  }, [open, touch, tilt, idle]);

  const picture = art
    ? <img src={art} alt="" loading="lazy" draggable="false" />
    : <span className="rec__initial">{initial}</span>;

  const face = (
    <span className="rec__in">
      {!open && <span className="rec__logo"><UnisWordmark height={28} decorative /></span>}
      <span className="rec__disc" aria-hidden="true"><i /></span>
      {!open && <span className="rec__art" aria-hidden="true">{picture}</span>}
      <span className="rec__words">
        <span className="rec__award">{award}</span>
        <span className="rec__name">{name}</span>
        {line && <span className="rec__line">{line}</span>}
      </span>
      {!open && <span className="rec__sheen" aria-hidden="true" />}
    </span>
  );

  const classes = [
    'rec',
    `rec--${finish}`,
    song ? 'is-song' : '',
    open ? 'is-open' : '',
    next ? 'is-next' : '',
    touch ? 'is-touch' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      ref={rootRef}
      style={palette.ready ? { '--rec-warm': palette.rest1, '--rec-dark': palette.rest2, '--rec-glow': palette.glow } : undefined}
    >
      {to
        ? <Link className="rec__card" to={to} aria-label={label} draggable="false">{face}</Link>
        : <div className="rec__card" role={label ? 'img' : undefined} aria-label={label}>{face}</div>}
    </div>
  );
}

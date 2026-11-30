// src/components/FoilCard.jsx — an award as a card that catches the light.
//
// Foil (Dec 2026, canvas "Unis — The Wow Layer", row 1). Used full size on
// the award page (/award/:id) and small in the artist page's trophy case.
// The look lives in foilCard.scss; utils/foil.js moves the light (CSS
// variables only, no re-renders).
//
// Words never sit on the moving foil: the shine is on the art, and the title
// sits on a solid panel.
import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { attachFoil, FOIL_TIERS } from '../utils/foil';
import './foilCard.scss';

const Gem = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12l4 6-10 12L2 9z" />
    <path d="M2 9h20" />
  </svg>
);

/**
 * props:
 *   tier      'chrome' | 'prism' | 'gold' | 'cosmos'
 *   kicker    the award, e.g. "Song of the Week"
 *   art       picture URL (song cover or artist photo); falls back to `initial`
 *   initial   letter shown when there's no picture (none: the dark tile)
 *   title     big line on the panel (song title or artist name)
 *   subtitle  optional second line (the artist, for a song)
 *   footLeft, footRight   the panel's last row ("Voted by Uptown Harlem", "№ 048")
 *   size      'hero' (award page) | 'case' (trophy case)
 *   motion    { touch, tilt, idle } passed to attachFoil
 *   stacked   draw two cards behind it (won more than once)
 *   locked    a race still to win: dimmed, no shine
 *   to        makes the card a link; label = its accessible name
 */
export default function FoilCard({
  tier = 'chrome',
  kicker,
  art,
  initial = '?',
  title,
  subtitle,
  footLeft,
  footRight,
  size = 'hero',
  motion = {},
  stacked = false,
  locked = false,
  to,
  label,
}) {
  const rootRef = useRef(null);
  const { touch = false, tilt = false, idle = false } = motion;

  useEffect(() => {
    if (locked || !rootRef.current) return undefined;
    return attachFoil(rootRef.current, { touch, tilt, idle });
  }, [locked, touch, tilt, idle]);

  const info = FOIL_TIERS[tier] || FOIL_TIERS.chrome;
  const classes = [
    'foil',
    `foil--${tier}`,
    `foil--${size}`,
    stacked ? 'is-stacked' : '',
    locked ? 'is-locked' : '',
    touch ? 'is-touch' : '',
  ].filter(Boolean).join(' ');

  const face = (
    <>
      <span className="foil__head">
        <span className="foil__kicker">{kicker}</span>
        <span className="foil__tier"><Gem /><span className="foil__tier-name">{info.name}</span></span>
      </span>
      <span className="foil__art">
        {art
          ? <img src={art} alt="" loading={size === 'case' ? 'lazy' : undefined} draggable="false" />
          : initial && <span className="foil__initial" aria-hidden="true">{initial}</span>}
        {!locked && <span className="foil__shine" aria-hidden="true" />}
        <span className="foil__lines" aria-hidden="true" />
      </span>
      <span className="foil__panel">
        <span className="foil__title">{title}</span>
        {subtitle && <span className="foil__sub">{subtitle}</span>}
        {(footLeft || footRight) && (
          <span className="foil__foot">
            <span>{footLeft}</span>
            {footRight && <span className="foil__num">{footRight}</span>}
          </span>
        )}
      </span>
      {!locked && <span className="foil__glare" aria-hidden="true" />}
    </>
  );

  return (
    <div className={classes} ref={rootRef}>
      {stacked && (
        <>
          <span className="foil__stack foil__stack--2" aria-hidden="true" />
          <span className="foil__stack foil__stack--1" aria-hidden="true" />
        </>
      )}
      {to
        ? <Link className="foil__card" to={to} aria-label={label} draggable="false">{face}</Link>
        : <div className="foil__card" role={label ? 'img' : undefined} aria-label={label}>{face}</div>}
    </div>
  );
}

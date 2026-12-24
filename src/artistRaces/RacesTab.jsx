// src/artistRaces/RacesTab.jsx
// The artist dashboard's Races tab (Dec 2026 craft pass, canvas "Unis artist
// dashboard craft pass", page "Drop 4 · Races").
//
// Three moments: the race they're in (LiveRace), how high they stand
// (Skyline), and what they've won (WinShelf). Then their level.
//
// Colour: the artist's trail wears the featured song's cover, like the stream
// on Fans. The towers, the shelf and every control follow the user's theme.
import React, { useState } from 'react';
import { fmt, rgb, useThemeColours } from '../artistFans/fansUtils';
import '../artistFans/artistFans.scss';
import LiveRace from './LiveRace';
import Skyline from './Skyline';
import WinShelf from './WinShelf';
import './artistRaces.scss';

// The same steps as ScoreUpdateService.getLevel.
const LEVELS = [
  { name: 'Silver', at: 0, tone: '#cfd8e6' },
  { name: 'Gold', at: 100, tone: '#f3d27a' },
  { name: 'Platinum', at: 500, tone: '#b9e3ea' },
  { name: 'Diamond', at: 1000, tone: '#a9c4ff' },
];

const Gem = ({ tone, dim }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" stroke={tone} fill={tone} strokeWidth="1.4" strokeLinejoin="round" strokeOpacity={dim ? 0.5 : 1} fillOpacity={dim ? 0.12 : 0.28}>
    <path d="M6 3h12l4 6-10 12L2 9z" />
    <path d="M2 9h20M9 9l3 12 3-12-3-6z" fill="none" />
  </svg>
);

const Level = ({ score }) => {
  const at = LEVELS.reduce((best, l, i) => (score >= l.at ? i : best), 0);
  const next = LEVELS[at + 1];
  const inside = next ? (score - LEVELS[at].at) / (next.at - LEVELS[at].at) : 0;
  return (
    <section className="af-panel ar-level" aria-labelledby="ar-level-h">
      <div className="af-panel__head"><h3 id="ar-level-h">You’re {LEVELS[at].name}.</h3><span>{fmt(score)} {score === 1 ? 'point' : 'points'} earned</span></div>
      <p>{next ? `${fmt(next.at - score)} more and you’re ${next.name}.` : 'That’s the highest level on Unis.'}</p>
      <ol>
        {LEVELS.map((l, i) => (
          <li key={l.name} className={i === at ? 'is-now' : i > at ? 'is-later' : ''} aria-current={i === at ? 'step' : undefined}>
            <Gem tone={l.tone} dim={i > at} /><strong>{l.name}</strong><span>{fmt(l.at)}</span>
          </li>
        ))}
      </ol>
      <div className="ar-level__bar" aria-hidden="true"><i style={{ width: `${((at + inside) / (LEVELS.length - 1)) * 100}%` }} /></div>
    </section>
  );
};

const RacesTab = ({ artistId, place, displayName, photoUrl, featuredCover, score, votes, supporters, canEdit }) => {
  const theme = useThemeColours();
  const [places, setPlaces] = useState(null); // all six races, for the dates on the shelf

  return (
    <div className="af ar" style={{ '--af-lit': rgb(theme.lit) }}>
      {place?.id && (
        <LiveRace
          artistId={artistId}
          place={place}
          displayName={displayName}
          photoUrl={photoUrl}
          featuredCover={featuredCover}
          supporters={supporters}
          canEdit={canEdit}
          onPlaces={setPlaces}
        />
      )}
      <Skyline artistId={artistId} photoUrl={photoUrl} displayName={displayName} />
      <WinShelf artistId={artistId} displayName={displayName} photoUrl={photoUrl} places={places} />
      <div className="ar-pair">
        <Level score={Number(score || 0)} />
        <section className="af-panel ar-votes" aria-labelledby="ar-votes-h">
          <div className="af-panel__head"><h3 id="ar-votes-h">Votes for you</h3><span>All time</span></div>
          <b>{fmt(votes)}</b>
          <p>Every vote is worth 10 to 250 points. The longer the race, the more it counts.</p>
        </section>
      </div>
    </div>
  );
};

export default RacesTab;

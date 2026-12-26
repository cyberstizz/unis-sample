// The waitlist's equalizer: lit up to an area's share of the 1,000 sign-ups it
// needs. The same skyline as the Coming Soon page. `mine` turns the last lit bar
// white, for the person who just joined.
import React, { useMemo } from 'react';
import { buildSkyline } from '../prelaunch/ComingSoon';
import { percentOf } from '../utils/waitlistCount';
import './areaBars.scss';

const BARS = 36;

const AreaBars = ({ count, mine = false, className = '' }) => {
  const bars = useMemo(() => buildSkyline(BARS), []);
  const lit = Math.round((percentOf(count) / 100) * BARS);
  return (
    <div className={`area-bars ${className}`} aria-hidden="true">
      {bars.map((b, i) => (
        <i key={i} className={i < lit ? (mine && i === lit - 1 ? 'is-lit is-mine' : 'is-lit') : ''}
          style={{ height: `${Math.round(b.h * 100)}%` }} />
      ))}
    </div>
  );
};

export default AreaBars;

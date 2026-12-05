// src/components/RewindBanner.jsx
//
// The Home page's "Rewind 2027 is ready" banner. Shows Dec 1 – Jan 15 only,
// to signed-in listeners whose Rewind is ready (enough plays). Outside those
// dates it renders nothing and makes no request at all.
//
// GET /v1/stats/rewind/status (ListeningStatsService.rewindStatus).

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiCall } from './axiosInstance';
import { useAuth } from '../context/AuthContext';
import './rewindBanner.scss';

// Same window as the server (America/New_York): December, or Jan 1–15.
const inWindow = () => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric' })
      .formatToParts(new Date());
    const month = Number(parts.find((p) => p.type === 'month')?.value);
    const day = Number(parts.find((p) => p.type === 'day')?.value);
    return month === 12 || (month === 1 && day <= 15);
  } catch {
    return false;
  }
};

export default function RewindBanner() {
  const { user, isGuest } = useAuth();
  const [year, setYear] = useState(null);
  const signedIn = !!user && !isGuest;

  useEffect(() => {
    if (!signedIn || !inWindow()) return undefined;
    let alive = true;
    apiCall({ method: 'get', url: '/v1/stats/rewind/status', useCache: false })
      .then((res) => { if (alive && res.data?.available) setYear(res.data.bannerYear); })
      .catch(() => {});
    return () => { alive = false; };
  }, [signedIn]);

  if (!year) return null;

  return (
    <section className="rwb" aria-label={`Rewind ${year}`}>
      <span className="rwb__text">
        <span className="rwb__title">Rewind {year}</span>
        <span className="rwb__sub">Your year on Unis is ready.</span>
      </span>
      <Link to={`/rewind/${year}`} className="rwb__btn">Watch</Link>
    </section>
  );
}

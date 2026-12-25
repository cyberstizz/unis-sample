// src/listener/ListenerVotes.jsx
// Votes on the listener's own page: every pick on one wall with the winners
// in gold, the votes still open, and the picks as a list.
//
// GET /v1/vote/record  { cast, won, picks: [newest 100, each with `won`] }
// GET /v1/vote/ballot  what's used in each period that's open right now
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Plus, RefreshCw, SquareCheckBig, Trophy } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { fmt, plural } from '../artistFans/fansUtils';
import { PERIODS, normalizeBallot } from '../utils/ballot';
import Face from './Face';
import { raceName, shortDay, untilText } from './listenerUtils';

const WALL = 54;
const LISTED = 5;
const TYPES = ['artist', 'song'];
const SHORT = { daily: 'Day', weekly: 'Week', monthly: 'Month', quarterly: 'Quarter', midterm: 'Half year', annual: 'Year' };

const Wall = ({ record }) => {
  const cast = Number(record.cast) || 0;
  const won = Number(record.won) || 0;
  if (!cast) {
    return (
      <section className="lx-hero lx-hero--gold" aria-labelledby="lx-wall-h">
        <h2 id="lx-wall-h" className="af-h1">Your first pick is waiting.</h2>
        <p className="lx-it">Call it before anyone else does.</p>
        <Link to="/voteawards" className="artist-btn artist-btn--primary"><SquareCheckBig size={18} aria-hidden="true" /> See today’s race</Link>
      </section>
    );
  }
  return (
    <section className="lx-wall" aria-labelledby="lx-wall-h">
      <div className="lx-wall__say">
        <h2 id="lx-wall-h" className="af-h1">{won === 0 ? `You’ve cast ${plural(cast, 'vote')}.` : `You’ve called ${won === 1 ? 'a winner' : `${fmt(won)} winners`}.`}</h2>
        <p className="lx-it">{won === 0 ? 'Your first winner is coming.' : `Out of ${plural(cast, 'vote')}.`}</p>
      </div>
      <ul className="lx-wall__picks" aria-hidden="true">
        {record.picks.slice(0, WALL).map((p, i) => (
          <li key={p.voteId} className={p.won ? 'is-won' : ''} style={p.won ? undefined : { filter: `brightness(${Math.max(0.74 - i * 0.009, 0.3)}) saturate(0.7)` }}>
            <Face src={p.image} name={p.name} square={p.targetType !== 'artist'} />
          </li>
        ))}
      </ul>
      {won > 0 && <p className="lx-wall__key"><i aria-hidden="true" />Gold means your pick won</p>}
    </section>
  );
};

const Open = ({ ballot }) => {
  const pick = (key, type) => (ballot[key]?.votes || []).find((v) => v.targetType === type) || null;
  const left = PERIODS.reduce((n, p) => n + TYPES.filter((t) => !pick(p.key, t)).length, 0);
  return (
    <section className="af-panel ae-card is-right" aria-labelledby="lx-open-h">
      <svg className="lx-bg" viewBox="0 0 1028 180" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
        <g fill="none" stroke="#fff" strokeOpacity=".075">{Array.from({ length: 24 }, (_, i) => <circle key={i} cx="960" cy="-10" r={40 + i * 34} strokeWidth={1 + (i % 3)} />)}</g>
      </svg>
      <div className="af-panel__head"><h3 id="lx-open-h">{left ? `${plural(left, 'vote')} still open` : 'Every vote is in'}</h3><Link to="/voteawards" className="ae-link">Go vote <ChevronRight size={15} aria-hidden="true" /></Link></div>
      <ul className="lx-open">
        {PERIODS.map((p) => (
          <li key={p.key}>
            <span className="lx-open__slots">
              {TYPES.map((t) => {
                const v = pick(p.key, t);
                const square = t === 'song';
                return v
                  ? <span key={t} role="img" aria-label={`${SHORT[p.key]}, ${t}: ${v.nomineeName || 'voted'}`}><Face src={v.nomineeArtwork} name={v.nomineeName} square={square} /></span>
                  : <span key={t} role="img" className={`lx-open__empty ${square ? 'is-square' : ''}`} aria-label={`${SHORT[p.key]}, ${t}: open`}><Plus size={18} aria-hidden="true" /></span>;
              })}
            </span>
            <strong>{SHORT[p.key]}</strong><small>{untilText(p.key, ballot[p.key]?.periodEnd)}</small>
          </li>
        ))}
      </ul>
    </section>
  );
};

const Picks = ({ picks, cast }) => {
  const [all, setAll] = useState(false);
  const shown = all ? picks : picks.slice(0, LISTED);
  return (
    <section className="af-panel ae-card lx-picks" aria-labelledby="lx-picks-h">
      <div className="af-panel__head">
        <h3 id="lx-picks-h">Your picks</h3>
        {picks.length > LISTED && (
          <button type="button" className="ae-link" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? 'Show less' : picks.length < cast ? `Last ${picks.length}` : `All ${picks.length}`} {!all && <ChevronRight size={15} aria-hidden="true" />}
          </button>
        )}
      </div>
      <ul className="ae-rows ap-rows">
        {shown.map((p) => (
          <li key={p.voteId} className="is-open-row">
            <Link to={`/${p.targetType === 'artist' ? 'artist' : 'song'}/${p.targetId}`}>
              <Face src={p.image} name={p.name} square={p.targetType !== 'artist'} />
              <div><strong>{p.name}</strong><p>{raceName(p)}</p></div>
              <span className="lx-picks__when">{p.won && <em><Trophy size={15} aria-hidden="true" /> Won</em>}{shortDay(p.date)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

const ListenerVotes = () => {
  const [record, setRecord] = useState(undefined); // undefined = loading, null = failed
  const [ballot, setBallot] = useState(null);

  const load = useCallback(() => {
    setRecord(undefined);
    apiCall({ method: 'get', url: '/v1/vote/record', useCache: false })
      .then((res) => setRecord({ ...res.data, picks: Array.isArray(res.data?.picks) ? res.data.picks : [] }))
      .catch((err) => { console.error('[Listener] vote record failed:', err?.message || err); setRecord(null); });
    apiCall({ method: 'get', url: '/v1/vote/ballot', useCache: false })
      .then((res) => setBallot(normalizeBallot(res.data)))
      .catch((err) => console.error('[Listener] ballot failed:', err?.message || err));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="af">
      {record ? <Wall record={record} /> : (
        <section className="lx-hero lx-hero--gold" aria-busy={record === undefined}>
          <h2 className="af-h1">{record === undefined ? 'Finding your picks…' : 'Your votes didn’t load.'}</h2>
          {record === null && <button type="button" className="artist-btn artist-btn--primary" onClick={load}><RefreshCw size={16} aria-hidden="true" /> Try again</button>}
        </section>
      )}
      {ballot && <Open ballot={ballot} />}
      {record?.picks.length > 0 && <Picks picks={record.picks} cast={Number(record.cast) || 0} />}
    </div>
  );
};

export default ListenerVotes;

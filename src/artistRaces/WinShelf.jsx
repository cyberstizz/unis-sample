// src/artistRaces/WinShelf.jsx
// The artist's wins, as records on a lit shelf: the latest front and center,
// every win listed below. Before the first one, the shelf shows the six
// awards waiting to be won and when each is decided.
//
//   GET /v1/users/{id}/awards                           (one row per award won, with its latest)
//   GET /v1/artist-analytics/artist/{id}/wins           (every win, newest first)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, RefreshCw, Share } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import RecordCard from '../components/RecordCard';
import buildUrl from '../utils/buildUrl';
import { awardName, awardPeriod, awardPlace, timesWon } from '../utils/awardText';
import { finishForInterval } from '../utils/foil';
import { plural, useWidth } from '../artistFans/fansUtils';
import { RACES, decidedOn, sentence } from './racesUtils';

const FIRST = 5;
const MORE = 10;

const Lights = () => <div className="af-lights" aria-hidden="true"><i /><i /><i /></div>;

const WinShelf = ({ artistId, displayName, photoUrl, places }) => {
  const [state, setState] = useState({ slots: [], wins: [], total: 0, loading: true, error: false });
  const [adding, setAdding] = useState(false);
  const [retry, setRetry] = useState(0);
  const [ref, width] = useWidth();
  const base = `/v1/artist-analytics/artist/${artistId}/wins`;

  useEffect(() => {
    let stale = false;
    setState((s) => ({ ...s, loading: true, error: false }));
    Promise.all([
      apiCall({ url: `/v1/users/${artistId}/awards`, method: 'get', useCache: false }),
      apiCall({ url: `${base}?limit=${FIRST}`, method: 'get', useCache: false }),
    ])
      .then(([slots, wins]) => {
        if (stale) return;
        setState({
          slots: (slots.data || []).filter((s) => s.latestAwardId), wins: wins.data?.wins || [], total: Number(wins.data?.total || 0), loading: false, error: false,
        });
      })
      .catch((err) => {
        console.error('Wins failed:', err);
        if (!stale) setState((s) => ({ ...s, loading: false, error: true }));
      });
    return () => { stale = true; };
  }, [artistId, base, retry]);

  const more = useCallback(() => {
    setAdding(true);
    apiCall({ url: `${base}?limit=${MORE}&offset=${state.wins.length}`, method: 'get', useCache: false })
      .then((res) => setState((s) => {
        const seen = new Set(s.wins.map((w) => w.awardId));
        return { ...s, wins: [...s.wins, ...(res.data?.wins || []).filter((w) => !seen.has(w.awardId))] };
      }))
      .catch((err) => console.error('More wins failed:', err))
      .finally(() => setAdding(false));
  }, [base, state.wins.length]);

  const phone = width > 0 && width < 760; // swipe the shelf
  const sides = width < 960 ? 2 : 4;
  const latest = state.wins[0] || null;

  // One card per award won, newest first, with the latest win leading.
  const cards = useMemo(() => {
    if (!latest) return [];
    const lead = { type: latest.type, interval: latest.interval, date: latest.date, awardId: latest.awardId, count: 1, title: latest.songTitle, art: latest.artworkUrl, place: awardPlace(latest.place, latest.genre) };
    const rest = state.slots
      .map((s) => ({ type: s.entity, interval: s.interval, date: s.latestAwardDate, awardId: s.latestAwardId, count: s.count, title: s.songTitle, art: s.artworkUrl }))
      .filter((s) => !(s.type === lead.type && s.interval === lead.interval))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return [lead, ...rest];
  }, [latest, state.slots]);

  // The next award they haven't won, shortest race first.
  const won = new Set(state.slots.filter((s) => s.entity === 'artist').map((s) => s.interval));
  const nextRace = RACES.find((r) => !won.has(r.key));
  const decided = (key) => {
    const row = (places || []).find((p) => p.period === key);
    const when = row ? decidedOn(row.closesAt) : '';
    return when === 'tonight' ? 'Decided tonight' : when ? `Decided ${when.replace(/^(\w{3})\w* (\d+)$/, '$1 $2')}` : '';
  };

  const record = (c, i) => {
    const song = c.type === 'song';
    const name = song ? c.title || 'A winning song' : displayName;
    const when = awardPeriod(c.interval, c.date);
    return (
      <li key={c.awardId} className={i === 0 ? 'is-lead' : ''}>
        <RecordCard
          type={c.type}
          finish={finishForInterval(c.interval)}
          award={awardName(c.type, c.interval)}
          art={(song ? buildUrl(c.art) : photoUrl) || undefined}
          initial={String(name).trim().charAt(0).toUpperCase() || '?'}
          name={name}
          line={i === 0 ? [c.place, when].filter(Boolean).join(', ') : `${when}${timesWon(c.count)}`}
          to={`/award/${c.awardId}`}
          label={`${awardName(c.type, c.interval)}: ${name}, ${when}. Open the award card.`}
        />
      </li>
    );
  };
  const waiting = (r, next) => (
    <li key={`open-${r.key}`}>
      <RecordCard open next={next} award={awardName('artist', r.key)} name={next ? 'Up for grabs' : 'Still to win'} line={sentence(decided(r.key))} />
    </li>
  );

  // Wide: two on each side of the latest (one on tablets). Phones: a row to swipe.
  let shelf;
  if (!cards.length) {
    shelf = RACES.map((r, i) => waiting(r, i === 0));
  } else if (phone) {
    shelf = [...cards.map(record), ...(nextRace ? [waiting(nextRace, false)] : [])];
  } else {
    const side = cards.slice(1, nextRace ? sides : sides + 1).map((c, i) => record(c, i + 1));
    if (nextRace) side.push(waiting(nextRace, false));
    const right = side.filter((_, i) => i % 2 === 0);
    const left = side.filter((_, i) => i % 2 === 1).reverse();
    shelf = [...left, record(cards[0], 0), ...right];
  }

  if (state.loading || state.error) {
    return (
      <section className="ar-shelf is-quiet" ref={ref} aria-labelledby="ar-shelf-h" aria-busy={state.loading}>
        <Lights />
        <div className="ar-shelf__head">
          <h2 className="af-h1" id="ar-shelf-h">{state.error ? 'Couldn’t load your wins.' : 'Lighting your shelf…'}</h2>
          {state.error && <button type="button" className="artist-btn artist-btn--ghost" onClick={() => setRetry((n) => n + 1)}><RefreshCw size={16} aria-hidden="true" /> Try again</button>}
        </div>
      </section>
    );
  }

  return (
    <section className={`ar-shelf ${phone ? 'is-phone' : ''} ${cards.length ? '' : 'is-open'}`} ref={ref} aria-labelledby="ar-shelf-h">
      <div className="ar-shelf__stage">
        <Lights />
        <div className="ar-shelf__head">
          <div>
            <h2 className="af-h1" id="ar-shelf-h">{cards.length ? `${plural(state.total, 'win')}.` : 'Your shelf is ready.'}</h2>
            <p>
              {cards.length
                ? <>Your latest is {awardName(latest.type, latest.interval)}{latest.place ? ` in ${latest.place}` : ''}.</>
                : <>Six awards are up for grabs{decided('daily') === 'Decided tonight' ? ', and the first is decided tonight' : ''}.</>}
            </p>
          </div>
          {latest && !phone && <Link to={`/award/${latest.awardId}`} className="artist-btn artist-btn--ghost"><Share size={18} aria-hidden="true" /> Share your latest</Link>}
        </div>
        <ul className="ar-shelf__row">{shelf}</ul>
      </div>
      {state.wins.length > 0 && (
        <div className="ar-wins">
          <ul>
            {state.wins.map((w) => {
              const song = w.type === 'song';
              const art = song ? buildUrl(w.artworkUrl) : photoUrl;
              return (
                <li key={w.awardId}>
                  <Link to={`/award/${w.awardId}`}>
                    <span className={`ar-wins__art ${song ? '' : 'is-round'}`} aria-hidden="true">{art && <img src={art} alt="" loading="lazy" />}</span>
                    <span className="ar-wins__what">
                      <strong>{awardName(w.type, w.interval)}</strong>
                      <span>{[song ? w.songTitle : displayName, awardPlace(w.place, w.genre)].filter(Boolean).join(', ')}</span>
                    </span>
                    <span className="ar-wins__when">{awardPeriod(w.interval, w.date)}</span>
                    <span className="ar-wins__go">Award card</span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
          {state.wins.length < state.total && (
            <button type="button" className="af-more" onClick={more} disabled={adding}>{adding ? 'Loading…' : 'Show more wins'}</button>
          )}
        </div>
      )}
    </section>
  );
};

export default WinShelf;

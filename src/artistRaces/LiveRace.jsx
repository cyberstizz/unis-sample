// src/artistRaces/LiveRace.jsx
// The race the artist is in right now: their place in all six at once, who is
// around them, and exactly what it takes to pass the one ahead.
//
//   GET /v1/artist-analytics/artist/{id}/races?type=artist|song   (all six places)
//   GET /v1/awards/standings   (the board around them; the one Charts reads)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, Megaphone, RefreshCw, Share } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { useFeedback } from '../context/FeedbackContext';
import useArtworkPalette from '../hooks/useArtworkPalette';
import { fetchStandings } from '../utils/standings';
import { awardName } from '../utils/awardText';
import { BroadcastComposer } from '../SupporterSection';
import { fmt, plural, useWidth } from '../artistFans/fansUtils';
import RaceTrack from './RaceTrack';
import { LIKE, RACES, decidedOn, ordinal, timeLeft, toPass } from './racesUtils';

const LANES = 5;

const Amount = ({ n, one }) => <span><b>{fmt(n)}</b>{n === 1 ? one : `${one}s`}</span>;

// Before anyone scores: the lanes, and the artist waiting on the line.
const StartLine = ({ width, height, tall, art, initial }) => {
  const lanes = Array.from({ length: 4 }, (_, i) => (tall
    ? `M${width / 2 + (i - 1.5) * 15} ${height + 10}C${width / 2 + (i - 1.5) * 15} ${height * 0.5} ${width * (0.2 + i * 0.2)} ${height * 0.62} ${width * (0.2 + i * 0.2)} ${height * 0.1}V0`
    : `M-20 ${height - 70 + (i - 1.5) * 13}C${width * 0.25} ${height - 70 + (i - 1.5) * 13} ${width * 0.29} ${50 + i * 76} ${width * 0.6} ${50 + i * 76}H${width + 20}`));
  return (
    <div className={`ar-track is-start ${tall ? 'is-tall' : ''}`} style={{ height }} aria-hidden="true">
      <svg width={width} height={height}>{lanes.map((d) => <path key={d} d={d} />)}</svg>
      <span className="ar-head">{art ? <img src={art} alt="" /> : <span>{initial}</span>}</span>
    </div>
  );
};

const LiveRace = ({ artistId, place, displayName, photoUrl, featuredCover, supporters, canEdit, onPlaces }) => {
  const [type, setType] = useState('artist');
  const [period, setPeriod] = useState('daily');
  const [places, setPlaces] = useState({ type: null, rows: null, error: false });
  const [board, setBoard] = useState({ key: null, entries: [], error: false });
  const [retry, setRetry] = useState(0);
  const [composing, setComposing] = useState(false);
  const [ref, width] = useWidth();
  const palette = useArtworkPalette(featuredCover);
  const feedback = useFeedback();
  const songs = type === 'song';
  const placeId = place?.id;
  const placeName = place?.name || 'your area';

  useEffect(() => {
    let stale = false;
    setPlaces((p) => ({ ...p, error: false }));
    apiCall({ url: `/v1/artist-analytics/artist/${artistId}/races?type=${type}`, method: 'get', useCache: false })
      .then((res) => {
        if (stale) return;
        const rows = Array.isArray(res.data) ? res.data : [];
        setPlaces({ type, rows, error: false });
        if (type === 'artist') onPlaces?.(rows);
      })
      .catch((err) => {
        console.error('Race places failed:', err);
        if (!stale) setPlaces({ type, rows: null, error: true });
      });
    return () => { stale = true; };
  }, [artistId, type, retry, onPlaces]);

  const race = RACES.find((r) => r.key === period);
  const rows = places.type === type ? places.rows : null;
  const row = rows?.find((r) => r.period === period) || null;
  const rank = row?.rank || null;
  const live = !!row?.live;

  // Two ahead, two behind. Not in it yet: the four at the front, and the artist.
  const offset = rank ? Math.max(0, rank - 3) : 0;
  const limit = rank || songs ? LANES : LANES - 1;
  const boardKey = live ? [type, period, offset, limit, retry].join() : null;
  useEffect(() => {
    if (!boardKey || !placeId) return undefined;
    let stale = false;
    fetchStandings({ type, jurisdictionId: placeId, genre: 'all', period, limit, offset })
      .then((b) => { if (!stale) setBoard({ key: boardKey, entries: b.entries.filter((e) => e.points > 0), error: false }); })
      .catch((err) => {
        console.error('Race board failed:', err);
        if (!stale) setBoard({ key: boardKey, entries: [], error: true });
      });
    return () => { stale = true; };
  }, [boardKey, placeId, type, period, limit, offset]);

  const ready = board.key === boardKey;
  const runners = useMemo(() => {
    const list = board.entries.map((e) => {
      const mine = songs ? e.artistId === artistId : e.id === artistId;
      let to = songs ? `/song/${e.id}` : `/artist/${e.id}`;
      if (mine) to = songs ? { hash: `#music/${encodeURIComponent(e.id)}/overview` } : null;
      return {
        id: e.id, name: e.name, art: mine && !songs ? photoUrl : e.artwork, points: e.points, rank: e.rank,
        mine, square: songs, to, state: mine && songs ? { studio: true, preserveScroll: true } : undefined,
      };
    });
    if (!songs && list.length && !list.some((r) => r.mine)) {
      list.push({ id: artistId, name: displayName, art: photoUrl, points: 0, rank: null, mine: true, square: false, to: null });
    }
    return list;
  }, [board.entries, songs, artistId, displayName, photoUrl]);

  const me = rank && ready ? runners.find((r) => r.id === row.targetId) || runners.find((r) => r.mine && r.rank) : null;
  const above = me ? runners.find((r) => r.rank === me.rank - 1) : null;
  const below = me ? runners.find((r) => r.rank === me.rank + 1) : null;
  const need = above ? toPass(above.points - me.points, race.vote) : null;
  const moreOfMine = songs ? runners.filter((r) => r.mine).length - 1 : 0;

  // ── Words ──
  const who = songs ? (me && me.name.length <= 22 ? `${me.name} is` : 'Your song is') : 'You’re';
  const failed = places.error || (ready && board.error);
  let title = 'Checking the race…';
  let sub = '';
  if (failed) title = 'Couldn’t load the race.';
  else if (row && !live) {
    title = `${placeName}’s race is wide open.`;
    sub = row.previousRank
      ? `${songs ? 'Your best song' : 'You'} finished ${ordinal(row.previousRank)} ${race.last}.`
      : 'Your first play, like or vote starts it.';
  } else if (row && !rank) {
    title = `${placeName}’s race is on.`;
    sub = `One play, like or vote puts ${songs ? 'a song' : 'you'} in it.`;
  } else if (rank) {
    title = `${who} ${ordinal(rank)} in ${placeName}.`;
    if (rank === 1 && me) {
      if (moreOfMine > 0) sub = `${moreOfMine === 1 ? 'One' : fmt(moreOfMine)} more of yours in the top ${runners.length}.`;
      else if (!below) sub = `Nobody else has scored ${race.now}.`;
      else sub = me.points > below.points ? `${plural(me.points - below.points, 'point')} clear of ${below.name}.` : `Level with ${below.name} on points.`;
    } else if (need) {
      sub = `${plural(need.votes, 'vote')} would put ${songs ? 'it' : 'you'} ${rank === 2 ? 'first' : `in ${ordinal(rank - 1)}`}.`;
    }
  }

  const sharePage = useCallback(async () => {
    const url = `${window.location.origin}/artist/${artistId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'My page on Unis', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      feedback.success('Link to your page copied');
    } catch (err) {
      if (err?.name !== 'AbortError') feedback.error('Couldn’t copy the link. Open your page and copy it from the address bar.');
    }
  }, [artistId, feedback]);

  const tall = width > 0 && width < 700;
  const mid = !tall && width < 960;
  const left = live ? timeLeft(row.closesAt) : '';
  const trackHeight = tall ? 430 : 400;
  const canRally = canEdit && supporters > 0;

  let foot = null;
  if (need) {
    foot = (
      <div className="ar-need">
        <p>Any one of these passes {above.name}</p>
        <div><Amount n={need.votes} one="vote" /><i>or</i><Amount n={need.likes} one="like" /><i>or</i><Amount n={need.plays} one="play" /></div>
      </div>
    );
  } else if (rank === 1 && me) {
    foot = (
      <div className="ar-hold">
        <strong>Hold it until {decidedOn(row.closesAt).replace('tonight', 'midnight')}.</strong>
        <p>Win and {awardName(type, period)} goes on your shelf.</p>
      </div>
    );
  } else if (row && !rank) {
    foot = (
      <div className="ar-need is-worth">
        <p>What each one is worth {race.now}</p>
        <div><span><b>{race.vote}</b>a vote</span><span><b>{LIKE}</b>a like</span><span><b>1</b>a play</span></div>
      </div>
    );
  }

  return (
    <section
      ref={ref}
      className={`ar-race ${tall ? 'is-tall' : ''} ${mid ? 'is-mid' : ''}`}
      style={palette.ready ? { '--ar-glow': palette.glow, '--ar-a1': `color-mix(in oklab, ${palette.rest1}, ${palette.rest2} 50%)`, '--ar-a2': palette.rest2 } : undefined}
      aria-labelledby="ar-race-h"
    >
      <div className="ar-race__head">
        <div className="ar-race__say" aria-live="polite">
          <h2 className="af-h1" id="ar-race-h">{title}</h2>
          {sub && <p>{sub}</p>}
          {failed && <button type="button" className="artist-btn artist-btn--ghost" onClick={() => setRetry((n) => n + 1)}><RefreshCw size={16} aria-hidden="true" /> Try again</button>}
        </div>
        <div className="ar-race__tools">
          <div className="af-seg" role="group" aria-label="Who is racing">
            <button type="button" aria-pressed={!songs} className={songs ? '' : 'is-on'} onClick={() => setType('artist')}>You</button>
            <button type="button" aria-pressed={songs} className={songs ? 'is-on' : ''} onClick={() => setType('song')}>Your songs</button>
          </div>
          <div className="ar-six" role="group" aria-label="Race length">
            {RACES.map((r) => {
              const at = rows?.find((x) => x.period === r.key)?.rank;
              return (
                <button key={r.key} type="button" aria-pressed={period === r.key} className={period === r.key ? 'is-on' : ''} onClick={() => setPeriod(r.key)} aria-label={`${r.label}${at ? `, ${ordinal(at)}` : ', no place yet'}`}>
                  <b>{at ? ordinal(at) : '–'}</b>{tall ? r.small : r.label}
                </button>
              );
            })}
          </div>
          {left && <span className="ar-left"><Clock size={16} aria-hidden="true" />{left}</span>}
        </div>
      </div>

      {width > 0 && row && !live && (
        <StartLine width={width} height={tall ? 260 : trackHeight} tall={tall} art={photoUrl} initial={String(displayName || '?').charAt(0).toUpperCase()} />
      )}
      {width > 0 && (!row || live) && (
        <div className={ready ? '' : 'is-waiting'} style={{ height: trackHeight }}>
          {runners.length > 0 && !failed && live && (
            <RaceTrack runners={runners} width={width} height={trackHeight} tall={tall} label={runners.map((r) => `${r.name}: ${fmt(r.points)} points`).join('. ')} />
          )}
        </div>
      )}

      <div className="ar-race__foot">
        {foot || <span />}
        <div className="ar-race__acts">
          <button type="button" className={`artist-btn ${canRally ? 'artist-btn--ghost' : 'artist-btn--primary'}`} onClick={sharePage} aria-label="Share your page">
            <Share size={18} aria-hidden="true" />{(!tall || !canRally) && 'Share your page'}
          </button>
          {canRally && (
            <button type="button" className="artist-btn artist-btn--primary" onClick={() => setComposing(true)}>
              <Megaphone size={18} aria-hidden="true" /> {tall || mid ? 'Rally supporters' : 'Rally your supporters'}
            </button>
          )}
        </div>
      </div>
      {composing && <BroadcastComposer supporterCount={supporters} onClose={() => setComposing(false)} />}
    </section>
  );
};

export default LiveRace;

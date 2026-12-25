// src/listener/ListenerHome.jsx
// Home on the listener's own page: you and the artist you back, your climb,
// your last four weeks, and new music from artists you follow.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Clock, Heart, Play, SquareCheckBig } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { useLiveStanding } from '../LiveStanding';
import VotingWizard from '../votingWizard';
import useArtworkPalette from '../hooks/useArtworkPalette';
import { fmt, plural, seeded, useThemeColours, useWidth } from '../artistFans/fansUtils';
import { ribbon } from '../artistMoney/ribbon';
import { normalizeBallot } from '../utils/ballot';
import buildUrl from '../utils/buildUrl';
import { nameOf } from '../utils/displayName';
import { ALERTS_CHANGED, alertPath, alertWhen, fetchAlertSummary, fetchAlerts } from '../utils/releaseAlerts';
import { durationLabel } from '../utils/statsFormat';
import Climb from './Climb';
import Face from './Face';
import { RING, todayWord } from './listenerUtils';

const NEW_SHOWN = 4;

// What to say about the backed artist's race today.
function standingWords(s, name, place) {
  if (s.loading) return { line: `Checking ${place}’s board…`, text: '' };
  if (s.error || !s.board) return { line: 'Your artist, your pick.', text: 'Today’s race didn’t load. Your vote still counts.' };
  const closes = s.closes ? ` The race closes at ${s.closes}.` : '';
  if (!s.live) return { line: 'Today’s race is wide open.', text: `Nobody has scored yet. Your vote puts ${name} on the board.` };
  if (!s.entry) return { line: `Not on ${place}’s board yet.`, text: `One play, like or vote puts ${name} on it.${closes}` };
  const line = `#${s.rank} in ${place} ${todayWord()}.`;
  if (s.above) return { line, text: `${plural(s.gap, 'point')} behind ${s.above.name}.${closes}` };
  return { line, text: s.below ? `${plural(s.lead, 'point')} ahead of ${s.below.name}.${closes}` : `Nobody else has scored yet.${closes}` };
}

// ── You and the artist you back ────────────────────────────────────────────
const Backing = ({ artist, pending, pendingDate, cancelling, me, level, userId, onPlay, onChange, onCancelPending }) => {
  const [ref, width] = useWidth();
  const theme = useThemeColours();
  const name = nameOf(artist);
  const photo = buildUrl(artist.photoUrl) || buildUrl(artist.defaultSong?.artworkUrl);
  const palette = useArtworkPalette(photo);

  const [who, setWho] = useState(null); // their area and genre, for the race and the vote
  const [ballot, setBallot] = useState(null);
  const [voting, setVoting] = useState(false);
  const place = who?.jurisdiction?.name || 'Harlem';
  const standing = useLiveStanding(who ? artist.userId : null, who?.jurisdiction?.jurisdictionId || null);

  useEffect(() => {
    let alive = true;
    apiCall({ method: 'get', url: `/v1/users/profile/${artist.userId}` })
      .then((res) => { if (alive) setWho(res.data || {}); })
      .catch((err) => { console.error('[Listener] backed artist failed:', err?.message || err); if (alive) setWho({}); });
    return () => { alive = false; };
  }, [artist.userId]);

  const loadBallot = useCallback(() => {
    apiCall({ method: 'get', url: '/v1/vote/ballot', useCache: false })
      .then((res) => setBallot(normalizeBallot(res.data)))
      .catch((err) => console.error('[Listener] ballot failed:', err?.message || err));
  }, []);
  useEffect(() => { loadBallot(); }, [loadBallot]);

  const genreId = who?.genre?.genreId || null;
  const used = (ballot?.daily?.votes || []).find((v) => v.targetType === 'artist' && (!v.genreId || !genreId || v.genreId === genreId));
  const canVote = Boolean(who?.jurisdiction?.jurisdictionId && genreId);
  const say = who && !who.jurisdiction
    ? { line: 'Your artist, your pick.', text: '' }
    : standingWords(who ? standing : { loading: true }, name, place);

  const glow = palette.ready ? palette.glow : `rgb(${theme.lit.join(', ')})`;
  const beam = useMemo(() => (width >= 700
    ? ribbon({ key: 'beam', from: [112, 404], to: [width * 0.68, 330], width: 24, colour: glow, rand: seeded(3), blur: 'lx-beam' })
    : null), [width, glow]);

  return (
    <section
      ref={ref}
      className={`lx-back ${photo ? '' : 'is-bare'}`}
      style={{ '--lx-deep': palette.ready ? palette.deep : undefined, '--lx-glow': glow, '--lx-ring': RING[level] }}
      aria-labelledby="lx-back-h"
    >
      {photo && <img src={photo} alt="" className="lx-back__photo" />}
      {beam && (
        <svg className="lx-back__beam" width={width} height="480" fill="none" aria-hidden="true">
          <defs><filter id="lx-beam" x="0" y="0" width={width} height="480" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="12" /></filter></defs>
          {beam}
        </svg>
      )}
      <div className="lx-back__say">
        <h2 id="lx-back-h" className={name.length > 14 ? 'is-long' : ''}>You’re with <span>{name}.</span></h2>
        <p className="lx-back__line">{say.line}</p>
        {say.text && <p className="lx-back__text">{say.text}</p>}
        <div className="lx-back__acts">
          {used ? (
            <span className="lx-back__voted"><Check size={18} strokeWidth={2.4} aria-hidden="true" /> {used.targetId === artist.userId ? `You voted for ${name} today` : `Today’s vote went to ${used.nomineeName || 'someone else'}`}</span>
          ) : (
            <button type="button" className="artist-btn artist-btn--primary" disabled={!canVote} onClick={() => setVoting(true)}><SquareCheckBig size={18} aria-hidden="true" /> Vote for {name}</button>
          )}
          {artist.defaultSong && <button type="button" className="artist-btn lx-soft" onClick={onPlay} aria-label={`Play ${artist.defaultSong.title}`}><Play size={16} fill="currentColor" aria-hidden="true" /> Play</button>}
          <button type="button" className="artist-btn lx-soft" onClick={onChange}>Change artist</button>
        </div>
        {pending && (
          <p className="lx-back__pending" role="status">
            <Clock size={15} aria-hidden="true" /> Switching to {nameOf(pending)}{pendingDate ? ` on ${pendingDate}` : ''}.
            <button type="button" onClick={onCancelPending} disabled={cancelling}>{cancelling ? 'Cancelling…' : 'Cancel'}</button>
          </p>
        )}
      </div>
      <div className="lx-back__me">
        <Face src={me.photo} name={me.name} />
        <p><strong>15% of your monthly share</strong> goes to them</p>
      </div>

      {canVote && (
        <VotingWizard
          show={voting}
          onClose={() => setVoting(false)}
          onVoteSuccess={() => { setVoting(false); loadBallot(); standing.retry(); }}
          nominee={{
            id: artist.userId, name, type: 'artist', photoUrl: artist.photoUrl || null,
            jurisdiction: who.jurisdiction, jurisdictionId: who.jurisdiction.jurisdictionId, genreId,
          }}
          userId={userId}
          filters={{
            selectedGenre: who.genre?.name?.toLowerCase().replace('/', '-') || 'unknown',
            selectedType: 'artist',
            selectedInterval: 'daily',
            selectedJurisdiction: who.jurisdiction?.name?.toLowerCase().replace(' ', '-') || 'unknown',
          }}
        />
      )}
    </section>
  );
};

const NoArtist = ({ onChoose }) => (
  <section className="lx-hero lx-none" aria-labelledby="lx-none-h">
    <h2 id="lx-none-h" className="af-h1">Who are you riding with?</h2>
    <p className="lx-it">Pick one artist to back.</p>
    <p>15% of your monthly share goes to them. It costs you nothing, and you can change your mind.</p>
    <button type="button" className="artist-btn artist-btn--primary" onClick={onChoose}><Heart size={18} aria-hidden="true" /> Choose an artist</button>
  </section>
);

// ── Your last 4 weeks ──────────────────────────────────────────────────────
// Faint sound bars along the foot of the card.
const BARS = (() => {
  const rand = seeded(2);
  return Array.from({ length: 90 }, (_, i) => Math.round((6 + 30 * Math.abs(Math.sin(i * 0.17) * Math.cos(i * 0.061 + 1)) + rand() * 10) * 10) / 10);
})();

const Weeks = () => {
  const [data, setData] = useState(undefined); // undefined = loading, null = failed
  useEffect(() => {
    let alive = true;
    apiCall({ method: 'get', url: '/v1/stats/me?period=weeks', useCache: false })
      .then((res) => { if (alive) setData(res.data || null); })
      .catch((err) => { console.error('[Listener] stats failed:', err?.message || err); if (alive) setData(null); });
    return () => { alive = false; };
  }, []);

  const numbers = data?.enough ? [
    data.listenedSeconds > 0 && [durationLabel(data.listenedSeconds), 'listened'],
    [fmt(data.plays), Number(data.plays) === 1 ? 'play' : 'plays'],
    data.local && [`${data.local.percent}%`, `from ${data.local.areaName}`],
  ].filter(Boolean) : [];

  return (
    <section className="af-panel ae-card is-top" aria-labelledby="lx-weeks-h" aria-busy={data === undefined}>
      <svg className="lx-bg" viewBox="0 0 1028 100" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <defs><linearGradient id="lx-bars" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff" stopOpacity=".16" /><stop offset="1" stopColor="#fff" stopOpacity=".03" /></linearGradient></defs>
        <g fill="url(#lx-bars)">{BARS.map((h, i) => <rect key={i} x={i * 11.4} y={100 - h} width="6.4" height={h} rx="3" />)}</g>
      </svg>
      <div className="af-panel__head"><h3 id="lx-weeks-h">Your last 4 weeks</h3><Link to="/stats" className="ae-link">All your stats <ChevronRight size={15} aria-hidden="true" /></Link></div>
      {data === undefined && <p className="ae-note">Adding it up…</p>}
      {data === null && <p className="ae-note">Your stats didn’t load. Try again in a moment.</p>}
      {data && !data.enough && (
        <>
          <p className="lx-weeks__soon">{plural(data.plays, 'play')} so far. Your top artists show up here after {fmt(data.minPlays)}.</p>
          <i className="lx-track" aria-hidden="true"><u style={{ width: `${Math.min(100, (Number(data.plays) / (Number(data.minPlays) || 1)) * 100)}%` }} /></i>
        </>
      )}
      {data?.enough && (
        <div className="lx-weeks">
          <ul className="lx-weeks__nums">{numbers.map(([value, label]) => <li key={label}><b>{value}</b>{label}</li>)}</ul>
          <ol className="lx-weeks__tops" aria-label="Artists you played most">
            {(data.topArtists || []).slice(0, 5).map((a) => (
              <li key={a.id}><Link to={`/artist/${a.id}`}><Face src={a.photoUrl} name={a.name} /><strong>{a.name}</strong><span>{plural(a.plays, 'play')}</span></Link></li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
};

// ── New from artists you follow ────────────────────────────────────────────
const NewMusic = () => {
  const [items, setItems] = useState(null); // null = loading, or alerts are off
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [summary, all] = await Promise.all([fetchAlertSummary(), fetchAlerts()]);
        if (alive) setItems(summary?.inApp ? all.slice(0, NEW_SHOWN) : null);
      } catch (err) {
        console.error('[Listener] new music failed (hidden):', err?.message || err);
      }
    };
    load();
    window.addEventListener(ALERTS_CHANGED, load);
    return () => { alive = false; window.removeEventListener(ALERTS_CHANGED, load); };
  }, []);

  if (!items) return null;
  return (
    <section className="af-panel ae-card is-right" aria-labelledby="lx-new-h">
      <div className="af-panel__head"><h3 id="lx-new-h">New from artists you follow</h3>{items.length > 0 && <Link to="/messages?view=releases" className="ae-link">See all <ChevronRight size={15} aria-hidden="true" /></Link>}</div>
      {items.length === 0
        ? <p className="ae-note">When an artist you follow drops something, it shows up here.</p>
        : (
          <ul className="lx-shelf">
            {items.map((it) => (
              <li key={it.alertId}>
                <Link to={alertPath(it)}><Face square src={it.coverUrl} name={it.title} /><strong>{it.title}</strong><span>{it.artistName}, {alertWhen(it.at)}</span></Link>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
};

const ListenerHome = ({ userId, me, level, score, artist, pending, pendingDate, cancelling, onPlay, onPickArtist, onCancelPending }) => (
  <div className="af">
    {artist
      ? <Backing key={artist.userId} artist={artist} pending={pending} pendingDate={pendingDate} cancelling={cancelling} me={me} level={level} userId={userId} onPlay={onPlay} onChange={onPickArtist} onCancelPending={onCancelPending} />
      : <NoArtist onChoose={onPickArtist} />}
    <Climb score={score} name={me.name} photo={me.photo} />
    <Weeks />
    <NewMusic />
  </div>
);

export default ListenerHome;

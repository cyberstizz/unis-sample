// ─────────────────────────────────────────────────────────────────────────────
// FindBoard.jsx — the chart beside the Find page's map.
//
// Always says something about the place on the map: its chart when it's open,
// a highway sign and the waitlist when it isn't. findpage.jsx decides which
// and loads the data; this file only draws it. Styles: findpage.scss (.fb).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import RankMove from './components/RankMove';

const PlayIcon = () => (
  <svg viewBox="0 0 16 16" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M4 1.8v12.400l10-6.200z" /></svg>
);

/** Real artwork, or the first letter. Never a stock photo under a real name. */
const Art = ({ item, kind, big = false }) => {
  const [broken, setBroken] = useState(false);
  const label = (kind === 'song' ? item.title : item.name) || '?';
  const cls = `fb-art ${big ? 'fb-art--big' : ''} ${kind === 'artist' ? 'fb-art--round' : ''}`;
  if (!item.artwork || broken) {
    return <span className={`${cls} fb-art--none`} aria-hidden="true">{label.trim().charAt(0).toUpperCase()}</span>;
  }
  return (
    <img className={cls} src={item.artwork} alt="" loading="lazy" data-morph={`${kind}:${item.id}`}
      onError={() => setBroken(true)} />
  );
};

const Row = ({ item, rank, kind, onPlay, onOpen }) => {
  const name = kind === 'song' ? item.title : item.name;
  const sub = kind === 'song'
    ? item.artist
    : item.votes > 0 ? `${item.votes.toLocaleString('en-US')} ${item.votes === 1 ? 'point' : 'points'}` : '';
  return (
    <li className="fb-row">
      <span className="fb-rank">{rank}<RankMove movement={item.movement} isNew={item.isNew} className="fb-move" /></span>
      <button type="button" className="fb-open" onClick={() => onOpen(item, kind)}>
        <Art item={item} kind={kind} />
        <span className="fb-text"><b>{name}</b>{sub && <span>{sub}</span>}</span>
      </button>
      <button type="button" className="fb-play" onClick={() => onPlay(item, kind)} aria-label={`Play ${name}`}><PlayIcon /></button>
    </li>
  );
};

const Head = ({ kicker, name, onName }) => (
  <div className="fb-head">
    <div>
      <p>{kicker}</p>
      <h1>{onName ? <button type="button" onClick={onName}>{name}</button> : name}</h1>
    </div>
    <div className="fb-eq" aria-hidden="true"><i /><i /><i /><i /><i /></div>
  </div>
);

const FindBoard = ({
  mode,          // 'loading' | 'chart' | 'closed' | 'pick' | 'error'
  place,         // the place the board is about
  genre,         // 'all' | 'rap' | 'rock' | 'pop'
  genreLabel,
  tops,          // { songs, artists, status, quiet }
  canGoDeeper,   // closed place with areas inside it to pick
  onPlay, onOpen, onPlace, onFullChart, onAllGenres, onWaitlist, onRetry,
}) => {
  if (mode === 'closed') {
    return (
      <div className="fb fb--closed">
        <div className="fb-sign" key={place}>
          <div><p>Welcome to</p><h1>{place}</h1></div>
        </div>
        <p className="fb-note">
          Unis isn&rsquo;t open in {place} yet. {canGoDeeper ? 'Pick your area on the map, or join' : 'Join'} the
          waitlist to help open it.
        </p>
        <button type="button" className="fb-cta" onClick={onWaitlist}>Join the waitlist</button>
      </div>
    );
  }

  if (mode === 'error') {
    return (
      <div className="fb">
        <Head kicker={`Top music ${place === 'Unis' ? 'on' : 'in'}`} name={place} />
        <div className="fb-message" role="alert">
          <p>The chart didn&rsquo;t load.</p>
          <button type="button" className="fb-cta" onClick={onRetry}>Try again</button>
        </div>
      </div>
    );
  }

  if (mode === 'loading') {
    return (
      <div className="fb" aria-busy="true">
        <Head kicker={`Finding the music ${place === 'Unis' ? 'on' : 'in'}`} name={place} />
        <div className="fb-wait" aria-hidden="true"><i /><i /><i /><i /></div>
      </div>
    );
  }

  if (mode === 'pick') {
    return (
      <div className="fb">
        <Head kicker="Open places in" name={place} />
        <div className="fb-message"><p>Pick a gold place on the map to see its chart.</p></div>
      </div>
    );
  }

  const { songs, artists, status, quiet } = tops;
  const all = genre === 'all';
  const when = quiet ? '' : status?.tone === 'final' ? ' last week' : ' this week';
  const where = place === 'Unis' ? 'on' : 'in';
  const [lead, ...others] = songs;

  return (
    <div className="fb">
      <Head kicker={`Top ${all ? 'music' : genreLabel.toLowerCase()}${when} ${where}`} name={place} onName={onPlace} />

      {lead && (
        <div className="fb-one">
          {lead.artwork && <span className="fb-one__glow" style={{ backgroundImage: `url("${lead.artwork}")` }} aria-hidden="true" />}
          <button type="button" className="fb-open" onClick={() => onOpen(lead, 'song')}>
            <Art item={lead} kind="song" big />
            <span className="fb-text"><span className="fb-one__label">Number 1 song</span><b>{lead.title}</b><span>{lead.artist}</span></span>
          </button>
          <button type="button" className="fb-play fb-play--light" onClick={() => onPlay(lead, 'song')} aria-label={`Play ${lead.title}`}><PlayIcon /></button>
        </div>
      )}
      {others.length > 0 && (
        <ol className="fb-list">{others.map((s, i) => <Row key={s.id} item={s} rank={i + 2} kind="song" onPlay={onPlay} onOpen={onOpen} />)}</ol>
      )}

      {artists.length > 0 && (
        <>
          <h2>Top artists</h2>
          <ol className="fb-list">{artists.map((a, i) => <Row key={a.id} item={a} rank={i + 1} kind="artist" onPlay={onPlay} onOpen={onOpen} />)}</ol>
        </>
      )}

      {!lead && artists.length === 0 && (
        <div className="fb-message">
          <p>{all ? `No music in ${place} yet.` : `Nobody in ${place} makes ${genreLabel.toLowerCase()} yet.`}</p>
          {!all && <button type="button" className="fb-cta" onClick={onAllGenres}>Show all music</button>}
        </div>
      )}

      {(lead || artists.length > 0) && onFullChart && (
        <button type="button" className="fb-full" onClick={onFullChart}>
          {all ? 'See the full chart' : `See the full ${genreLabel.toLowerCase()} chart`}
        </button>
      )}
    </div>
  );
};

export default FindBoard;

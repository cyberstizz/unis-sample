// src/components/LyricMatches.jsx
// ─────────────────────────────────────────────────────────────
// Lyric matches ("find a song by a line"), shared by the header search and
// Discover.
//
//   <LyricLine match />      the matched lyric line in quotes, with the typed
//                            words underlined in the theme colour
//   <LyricMatchesSection />  Discover's "From the lyrics in {place}" section:
//                            fetches its own matches for the query and scope,
//                            reports how many it found (so Discover doesn't
//                            say "Nothing here yet" when only lyrics matched),
//                            and opens the song page on click.
// Styles: lyricMatches.scss.
// ─────────────────────────────────────────────────────────────
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { buildUrl } from '../utils/buildUrl';
import { fetchLyricMatches, canSearchLyrics } from '../utils/lyricSearch';
import './lyricMatches.scss';

export function MicGlyph({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM19 11a7 7 0 0 1-14 0M12 18v3" />
    </svg>
  );
}

export function LyricLine({ match, className = '' }) {
  const line = match?.line || '';
  const s = Math.max(0, Math.min(line.length, match?.matchStart ?? 0));
  const e = Math.max(s, Math.min(line.length, match?.matchEnd ?? 0));
  return (
    <span className={`lym-line ${className}`}>
      “{line.slice(0, s)}
      {e > s && <mark className="lym-mark">{line.slice(s, e)}</mark>}
      {line.slice(e)}”
    </span>
  );
}

export function LyricMatchesSection({ query, jurisdictionId = null, placeName = '', onCount }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);

  useEffect(() => {
    let alive = true;
    if (!canSearchLyrics(query)) {
      setItems([]);
      onCount?.(0);
      return undefined;
    }
    fetchLyricMatches(query, { jurisdictionId, limit: 9 }).then((list) => {
      if (!alive) return;
      setItems(list);
      onCount?.(list.length);
    });
    return () => { alive = false; };
    // onCount is a setter from the parent; it doesn't need to re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, jurisdictionId]);

  if (!items.length) return null;

  return (
    <section className="dsc-section lym-section" aria-labelledby="lym-sec-title">
      <div className="dsc-sec-head">
        <h2 className="dsc-sec-title lym-title" id="lym-sec-title">
          <MicGlyph size={18} />
          <span>From the lyrics{placeName ? <> in <em>{placeName}</em></> : null}</span>
        </h2>
      </div>
      <div className="lym-grid">
        {items.map((m) => {
          const art = buildUrl(m.artworkUrl);
          return (
            <button
              key={m.songId}
              type="button"
              className="lym-card"
              onClick={() => navigate(`/song/${m.songId}`)}
              aria-label={`${m.title} by ${m.artistName}. Lyrics match: ${m.line}`}
            >
              <span className="lym-card__art" aria-hidden="true">
                {art ? <img src={art} alt="" loading="lazy" data-morph={`song:${m.songId}`} /> : null}
              </span>
              <span className="lym-card__text">
                <span className="lym-card__title">{m.title}</span>
                <span className="lym-card__artist">{m.artistName}</span>
                <LyricLine match={m} className="lym-card__line" />
                <span className="lym-badge">Lyrics match</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default LyricMatchesSection;

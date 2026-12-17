import React from 'react';
import RankMove from './RankMove';
import { KebabIcon, anchorFromEvent, useSongMenuGestures, hasSongMenu } from '../SongMenu';
import './paintChart.scss';

// ─────────────────────────────────────────────────────────────────────────────
// PaintChart: one board of a place's chart, painted (Master Craftsmanship,
// Dec 2026, mockup A "Paint chart").
//
//   • Every row is a stroke painted with its own cover. The stroke's length is
//     that entry's points against #1's, so the list is also a bar chart: #1 is
//     painted across the row, #10 barely past its cover. The end of each
//     stroke is the same wet paint edge as PaintFight on the race card above.
//   • Ranks are numerals in the serif; the top three are large and bright.
//   • Every row says how far it trails the row above ("24 behind"), or what
//     #1 leads by, because the gap is what people chase.
//   • Tap rule: cover or name opens the item; ▶ plays it; on songs, ⋮ (or a
//     long-press or right-click) opens the shared song menu. With a mouse the
//     ▶ takes the rank's place on hover; on touch screens it sits at the end.
//   • The song that's playing shows the equalizer in place of its rank, and
//     its ▶ pauses and resumes it.
//   • Nothing moves: the paint is drawn once. Phones stay fast.
//
// The artwork is used as a CSS background, never read through a canvas, so
// artwork on another domain works without any CORS setup.
// ─────────────────────────────────────────────────────────────────────────────

const fmt = (n) => (Number(n) || 0).toLocaleString('en-US');

const PlayIcon = ({ size = 14 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
  </svg>
);

const PauseIcon = ({ size = 14 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}>
    <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
  </svg>
);

const Eq = ({ on }) => (
  <span className={`pc-eq${on ? ' is-on' : ''}`} aria-hidden="true"><i /><i /><i /></span>
);

/** How far this row trails the one above, or what #1 leads by. */
const gapLine = (entries, i) => {
  const e = entries[i];
  if (i === 0) {
    const next = entries[1];
    if (!next) return null;
    const lead = e.points - next.points;
    return lead > 0 ? { text: `leads by ${fmt(lead)}`, lead: true } : { text: 'tied for #1', lead: true };
  }
  const behind = entries[i - 1].points - e.points;
  return { text: behind > 0 ? `${fmt(behind)} behind` : 'tied' };
};

const PaintRow = ({ entry, index, entries, kind, leader, nowId, isPlaying, onOpen, onPlay, onMenu, menuOpenId }) => {
  const isSong = kind === 'song';
  const gestures = useSongMenuGestures(isSong ? entry.menuSong : null, isSong ? onMenu : null);
  const isNow = isSong && !!nowId && nowId === entry.id;
  const pausing = isNow && isPlaying;
  const top = index < 3;
  const pct = leader > 0 ? Math.max(0, Math.min(1, entry.points / leader)) : 0;
  const gap = gapLine(entries, index);
  const canMenu = isSong && onMenu && hasSongMenu(entry.menuSong);

  return (
    <li
      className={`pc-row${top ? ' pc-row--top' : ''}${isNow ? ' is-now' : ''}${canMenu ? ' has-menu' : ''}`}
      style={{
        '--pc-pct': pct.toFixed(4),
        '--pc-art': entry.artwork ? `url("${entry.artwork}")` : 'none',
      }}
      {...gestures}
    >
      <span className="pc-paint" aria-hidden="true" />

      <span className="pc-rank" aria-hidden="true">
        {isNow ? (
          <Eq on={isPlaying} />
        ) : (
          <>
            <span className="pc-rank__n">{entry.rank}</span>
            <RankMove movement={entry.movement} isNew={entry.isNew} className="pc-rank__move" />
          </>
        )}
      </span>

      <button
        type="button"
        className="pc-open"
        onClick={() => onOpen(entry)}
        aria-label={`${entry.rank}. ${entry.name}${entry.sub ? `, ${entry.sub}` : ''}, ${fmt(entry.points)} points${isNow ? ', playing' : ''}`}
      >
        {entry.artwork ? (
          <img
            className={`pc-cover${isSong ? '' : ' pc-cover--round'}`}
            src={entry.artwork}
            alt=""
            loading="lazy"
            data-morph={`${kind}:${entry.id}`}
          />
        ) : (
          <span className={`pc-cover pc-cover--blank${isSong ? '' : ' pc-cover--round'}`} />
        )}
        <span className="pc-text">
          <strong>{entry.name}</strong>
          {entry.sub && <span>{entry.sub}</span>}
        </span>
      </button>

      <span className="pc-pts">
        <b>{fmt(entry.points)}</b>
        {gap && <small className={gap.lead ? 'is-lead' : ''}>{gap.text}</small>}
      </span>

      <button
        type="button"
        className={`pc-play${pausing ? ' is-pausing' : ''}`}
        onClick={() => onPlay(entry)}
        aria-label={`${pausing ? 'Pause' : 'Play'} ${entry.name}`}
      >
        {pausing ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
      </button>

      {canMenu && (
        <button
          type="button"
          className={`pc-more${menuOpenId === entry.id ? ' is-open' : ''}`}
          aria-label={`More options for ${entry.name}`}
          aria-haspopup="menu"
          aria-expanded={menuOpenId === entry.id}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onMenu(entry.menuSong, anchorFromEvent(e)); }}
        >
          <KebabIcon />
        </button>
      )}
    </li>
  );
};

/**
 * Props
 *   kind         'artist' | 'song'
 *   title        the board's heading (node)
 *   label        accessible name for the list
 *   entries      [{ id, rank, name, sub, points, movement, isNew, artwork, menuSong? }]
 *   emptyText    shown when there are no entries
 *   nowId        the playing song's id (songs only)
 *   isPlaying    whether the player is playing
 *   onOpen(e)    cover or name
 *   onPlay(e)    ▶
 *   onMenu(song, anchor)  songs only: opens the shared SongMenu
 *   menuOpenId   the song whose menu is open
 *   moreLabel / onMore    the "See the full … chart" button
 *   className    extra class (the page uses it to switch boards on phones)
 */
export default function PaintChart({
  kind, title, label, entries, emptyText, nowId, isPlaying,
  onOpen, onPlay, onMenu, menuOpenId, moreLabel, onMore, className = '',
}) {
  const leader = entries[0]?.points || 0;
  return (
    <div className={`pc-board pc-board--${kind} ${className}`.trim()}>
      <div className="pc-head">
        <h3>{title}</h3>
        <span>Points this week</span>
      </div>

      {entries.length > 0 ? (
        <ol className="pc-list" aria-label={label}>
          {entries.map((entry, i) => (
            <PaintRow
              key={entry.id}
              entry={entry}
              index={i}
              entries={entries}
              kind={kind}
              leader={leader}
              nowId={nowId}
              isPlaying={isPlaying}
              onOpen={onOpen}
              onPlay={onPlay}
              onMenu={onMenu}
              menuOpenId={menuOpenId}
            />
          ))}
        </ol>
      ) : (
        <p className="pc-empty">{emptyText}</p>
      )}

      {onMore && (
        <button type="button" className="pc-fullchart" onClick={onMore}>
          {moreLabel}
        </button>
      )}
    </div>
  );
}

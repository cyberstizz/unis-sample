// =============================================================================
// OpeningBoard.jsx — "Doors open at 1,000 members", on the Coming soon page.
//
// Shows while no launch date is set (VITE_LAUNCH_AT). Set a date and the
// LaunchCountdown takes this spot instead.
//
// Exactly 1,000 lights, 50 across and 20 down: one for every member it takes
// to open. The brighter ones spell the number. It is NOT a live count, so the
// page never has to say how many people have joined so far.
// =============================================================================

import './OpeningBoard.scss';

export const COLS = 50;
export const ROWS = 20;

const ONE = [
  '...##.', '..###.', '.####.', '##.##.', '...##.', '...##.', '...##.',
  '...##.', '...##.', '...##.', '...##.', '...##.', '######', '######',
];
const ZERO = [
  '..######..', '.########.', '###....###', '##......##', '##......##', '##......##', '##......##',
  '##......##', '##......##', '##......##', '##......##', '###....###', '.########.', '..######..',
];
const COMMA = ['.##', '.##', '.##', '##.'];

// Each glyph with its left column and top row on the board.
const GLYPHS = [[ONE, 1, 3], [COMMA, 9, 15], [ZERO, 14, 3], [ZERO, 26, 3], [ZERO, 38, 3]];

// Two SVG paths per board: a dot is a zero-length line with a round cap.
export function buildBoard() {
  const lit = new Set();
  for (const [glyph, left, top] of GLYPHS) {
    glyph.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === '#') lit.add(`${left + x},${top + y}`);
    }));
  }
  const on = [];
  const off = [];
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      (lit.has(`${x},${y}`) ? on : off).push(`M${x + 0.5} ${y + 0.5}h0`);
    }
  }
  return { on, off };
}

const BOARD = buildBoard();

export default function OpeningBoard() {
  return (
    <figure className="ob">
      <svg className="ob-lights" viewBox={`0 0 ${COLS} ${ROWS}`} role="img" aria-label="1,000">
        <path className="ob-off" d={BOARD.off.join('')} />
        <path className="ob-on" d={BOARD.on.join('')} />
      </svg>
      <figcaption className="ob-words">
        <strong>Doors open at 1,000 members.</strong>{' '}
        <span>One light for each of us. When they&rsquo;re all in, Harlem votes.</span>
      </figcaption>
    </figure>
  );
}

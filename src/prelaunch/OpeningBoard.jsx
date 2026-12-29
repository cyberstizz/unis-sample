// =============================================================================
// OpeningBoard.jsx — "Doors open at 1,000 members", on the Coming soon page.
//
// Shows while no launch date is set (VITE_LAUNCH_AT). Set a date and the
// LaunchCountdown takes this spot instead.
//
// Exactly 1,000 lights, 50 across and 20 down: one for every member it takes
// to open. The larger ones spell the number.
//
// THE COUNT (no backend): VITE_MEMBER_COUNT in Netlify, e.g. 85. That many
// lights come on, filling from the left, and the words say how many are in.
//   • Every account ever created, so removing one never lowers it. It only
//     changes when you change the number and redeploy.
//   • 1000 or more: every light is on and it says "1,000+ members", for good.
//   • Not set (or not a whole number above 0): no count is shown.
// =============================================================================

import './OpeningBoard.scss';

export const COLS = 50;
export const ROWS = 20;
export const GOAL = COLS * ROWS;

// The number set in Netlify, 0 to 1,000. 0 means "don't show a count".
export function getMemberCount() {
  const raw = String(import.meta.env.VITE_MEMBER_COUNT ?? '').replace(/[,\s]/g, '');
  return /^\d+$/.test(raw) ? Math.min(GOAL, Number(raw)) : 0;
}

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

// The dots, as SVG path pieces (a dot is a zero-length line with a round cap).
// `members` lights are on, column by column from the left.
export function buildBoard(members = 0) {
  const lit = new Set();
  for (const [glyph, left, top] of GLYPHS) {
    glyph.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === '#') lit.add(`${left + x},${top + y}`);
    }));
  }
  const board = { on: [], off: [], onIn: [], offIn: [] };
  for (let x = 0; x < COLS; x += 1) {
    for (let y = 0; y < ROWS; y += 1) {
      const isIn = x * ROWS + y < members;
      const key = (lit.has(`${x},${y}`) ? 'on' : 'off') + (isIn ? 'In' : '');
      board[key].push(`M${x + 0.5} ${y + 0.5}h0`);
    }
  }
  return board;
}

function Words({ members }) {
  if (members >= GOAL) {
    return (
      <>
        <strong>We&rsquo;ve reached 1,000+ members.</strong>{' '}
        <span>Every light is on. The opening date is next.</span>
      </>
    );
  }
  if (members > 0) {
    return (
      <>
        <strong>{members} in. Doors open at 1,000.</strong>{' '}
        <span>One light for each of us. Come turn yours on.</span>
      </>
    );
  }
  return (
    <>
      <strong>Doors open at 1,000 members.</strong>{' '}
      <span>One light for each of us. When they&rsquo;re all in, Harlem votes.</span>
    </>
  );
}

export default function OpeningBoard() {
  const members = getMemberCount();
  const board = buildBoard(members);
  return (
    <figure className={`ob${members > 0 ? ' ob--count' : ''}`}>
      <svg className="ob-lights" viewBox={`0 0 ${COLS} ${ROWS}`} role="img" aria-label="1,000">
        <path className="ob-off" d={board.off.join('')} />
        <path className="ob-on" d={board.on.join('')} />
        {members > 0 && (
          <g className="ob-in">
            <path className="ob-in-field" d={board.offIn.join('')} />
            <path className="ob-in-number" d={board.onIn.join('')} />
          </g>
        )}
      </svg>
      <figcaption className="ob-words">
        <Words members={members} />
      </figcaption>
    </figure>
  );
}

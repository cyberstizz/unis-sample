// src/listener/InviteTree.jsx
// The picture on top of the Invite tab: you, the people you invited, the
// people they invited, and the ones after that.
//
// The first row are real faces, and each one's lights are the people they
// brought (`brought`). Past that only the counts are known, so the last dots
// just hang off the row before. A big network shows its first few of each; the
// numbers beside the picture are always the full count.
import React, { useMemo } from 'react';
import { fmt, seeded } from '../artistFans/fansUtils';
import { ribbon } from '../artistMoney/ribbon';
import Face from './Face';

const SHOW = [9, 14, 6];
const spread = (n, from, to) => Array.from({ length: n }, (_, i) => (n === 1 ? (from + to) / 2 : from + ((to - from) * i) / (n - 1)));

const InviteTree = ({ width, me, people, counts, colours }) => {
  const down = width < 700;
  const height = down ? 640 : 560;

  const art = useMemo(() => {
    const rand = seeded(21);
    const at = (row, along, i) => { // rows go right on a wide card, down on a phone
      const side = i % 2 ? 1 : -1;
      return down
        ? [along, [300, 432, 540][row] + side * [14, 14, 0][row]]
        : [[0.418, 0.671, 0.875][row] * width + side * [24, 22, 16][row], along];
    };
    const ends = down ? [[28, width - 28], [22, width - 22], [54, width - 54]] : [[150, 478], [142, 493], [190, 440]];
    const you = down ? [width / 2, 150] : [150, 300];
    const line = (key, from, to, w, colour) => ribbon({ key, from, to, width: w, colour, down, rand, blur: 'lx-tree' });

    const first = people.slice(0, SHOW[0]);
    const row1 = spread(first.length, ...ends[0]).map((v, i) => at(0, v, i));
    const parents = [];
    first.forEach((p, i) => { for (let k = 0; k < (Number(p.brought) || 0); k += 1) parents.push(i); });
    const kids = parents.slice(0, SHOW[1]);
    const row2 = spread(kids.length, ...ends[1]).map((v, i) => at(1, v, i));
    const later = Math.min(counts[2], SHOW[2], kids.length ? SHOW[2] : 0);
    const from3 = Array.from({ length: later }, (_, i) => Math.min(kids.length - 1, Math.floor((i * kids.length) / later)));
    const row3 = spread(later, ...ends[2]).map((v, i) => at(2, v, i));
    const hue = (i) => colours[i % colours.length];

    return {
      you, first, row1, row2, row3,
      dot2: kids.map(hue),
      dot3: from3.map((k) => hue(kids[k])),
      lines: [
        ...row1.map((p, i) => line(`a${i}`, you, p, 9, hue(i))),
        ...row2.map((p, i) => line(`b${i}`, row1[kids[i]], p, 3.4, hue(kids[i]))),
        ...row3.map((p, i) => line(`c${i}`, row2[from3[i]], p, 3, hue(kids[from3[i]]))),
      ],
    };
  }, [width, down, people, counts, colours]);

  const labels = [[counts[0], 'you invited', '10%'], [counts[1], 'they invited', '5%'], [counts[2], 'after that', '2%']];
  const dot = ([x, y], colour, key, last) => <i key={key} className={last ? 'is-last' : ''} style={{ left: x, top: y, '--c': colour }} />;

  return (
    <div className={`lx-tree ${down ? 'is-down' : ''}`} style={{ height }}>
      <div aria-hidden="true">
        <svg width={width} height={height} fill="none">
          <defs><filter id="lx-tree" x="0" y="0" width={width} height={height} filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="9" /></filter></defs>
          {art.lines}
        </svg>
        {art.row1.map(([x, y], i) => <Face key={art.first[i].userId || i} src={art.first[i].photoUrl} name={art.first[i].username} className="lx-tree__face" style={{ left: x, top: y }} />)}
        {art.row2.map((p, i) => dot(p, art.dot2[i], `d${i}`))}
        {art.row3.map((p, i) => dot(p, art.dot3[i], `e${i}`, true))}
        <Face src={me.photo} name={me.name} className="lx-tree__me" style={{ left: art.you[0], top: art.you[1] }} />
      </div>
      <ul className="lx-tree__cuts">
        {labels.map(([n, text, cut]) => <li key={text}><b>{cut}</b><span>{fmt(n)} {text}</span></li>)}
      </ul>
    </div>
  );
};

export default InviteTree;

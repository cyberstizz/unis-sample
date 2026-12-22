// CharLimit — says how much room is left in a text box, and says so out loud
// when it runs out. A plain maxLength just stops typing (or cuts a paste) with
// no word why. Quiet until 80% full, amber near the end, red at the limit.
import React from 'react';
import './charLimit.scss';

const CharLimit = ({ id, length, max }) => {
  const left = max - length;
  const state = left <= 0 ? 'full' : length >= max * 0.8 ? 'near' : 'ok';
  return (
    <div id={id} className={`chl is-${state}`}>
      <div className="chl__row">
        <span role="status">
          {state === 'full' && <><b>That&rsquo;s the limit.</b> Anything past {max} characters is cut off.</>}
          {state === 'near' && `${left} character${left === 1 ? '' : 's'} left`}
        </span>
        <span className="chl__n" aria-hidden="true">{length} / {max}</span>
      </div>
      <div className="chl__bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (length / max) * 100)}%` }} /></div>
    </div>
  );
};

export default CharLimit;

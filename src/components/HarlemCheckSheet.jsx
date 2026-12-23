// =============================================================================
// HarlemCheckSheet — the one honest answer on the sign-up's "Your Hood" step.
//
// Shown once, when someone who picked a Harlem area presses Continue (not on
// every tap). It names the exact area, says the choice is permanent and what a
// wrong answer costs, needs a ticked box, and gives anyone who isn't from
// Harlem a way in as a visitor with their referral code carried over.
//
// Fits any screen (Dec 21 2026): only the middle scrolls, and only if it has
// to. The tick box and buttons stay pinned at the bottom, always in view.
//
// Rendered INSIDE the sign-up wizard's dialog (so the wizard's focus trap
// covers it); Escape closes only this sheet.
// =============================================================================
import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, MapPin, X } from 'lucide-react';
import viaduct from '../assets/harlem-viaduct.webp';
import './visitor.scss';
import './harlemCheck.scss';

const HarlemCheckSheet = ({ areaName, referrerName = '', referralCode = '', onConfirm, onChangeArea, onVisitor }) => {
  const [checked, setChecked] = useState(false);
  const [panel, setPanel] = useState('check');   // 'check' | 'visitor'
  const firstRef = useRef(null);

  useEffect(() => {
    firstRef.current?.focus({ preventScroll: true });
  }, [panel]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      // Close this sheet, not the whole sign-up.
      e.stopPropagation();
      onChangeArea?.();
    }
  };

  const credit = referrerName ? `@${referrerName}’s credit for inviting you` : 'The credit for whoever invited you';

  return (
    <div className="vl-overlay vl-overlay--contained" onKeyDown={onKeyDown}>
      <div className="hck" role="dialog" aria-modal="true" aria-labelledby="hc-title">
        <div className="hck__art" aria-hidden="true"><img src={viaduct} alt="" /></div>
        <button type="button" className="hck__close" onClick={onChangeArea} aria-label="Change area"><X size={19} /></button>

        {panel === 'check' ? (
          <>
            <div className="hck__body">
              <span className="hck__pin"><MapPin size={15} aria-hidden="true" />Your home area</span>
              <h2 id="hc-title" className="hck__title">Do you live in <em>{areaName}?</em></h2>
              <p className="hck__lead">
                The people who live here decide its charts, so <b>this can&rsquo;t be changed later.</b>
              </p>
              <div className="hck__cost">
                <p>The only fix is deleting your account. You&rsquo;d lose:</p>
                <ul>
                  <li>Your username, for good</li>
                  <li>{credit}</li>
                  <li>Your artist, points and playlists</li>
                  <li>Any earnings under $50</li>
                </ul>
              </div>
            </div>
            <div className="hck__foot">
              <label className={`hck__tick${checked ? ' is-on' : ''}`}>
                <input ref={firstRef} type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                <span>I live in {areaName}</span>
              </label>
              <button type="button" className="vl-btn vl-btn--primary" disabled={!checked} onClick={onConfirm}>
                {checked ? 'This is home' : 'Tick the box to continue'}
              </button>
              <button type="button" className="hck__else" onClick={() => setPanel('visitor')}>
                <span><b>Not from Harlem?</b> You can still join</span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="hck__body">
              <h2 id="hc-title" className="hck__title">Come in as a <em>visitor.</em></h2>
              <p className="hck__lead">
                Listen, make playlists and vote in the Unis-wide race today. Your city&rsquo;s own races start when it opens.
              </p>
              {referralCode && (
                <p className="hck__lead">
                  Your code <b className="hc-code">{referralCode}</b> comes with you
                  {referrerName ? `, so @${referrerName} still gets the credit.` : '.'}
                </p>
              )}
            </div>
            <div className="hck__foot">
              <button ref={firstRef} type="button" className="vl-btn vl-btn--primary" onClick={onVisitor}>
                Continue to visitor sign-up
              </button>
              <button type="button" className="hck__else" onClick={() => { setChecked(false); setPanel('check'); }}>
                <span>Back. I do live in Harlem</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default HarlemCheckSheet;

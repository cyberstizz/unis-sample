// =============================================================================
// ExplainerVideo.jsx — a video button and the video it opens. Used twice on the
// Coming soon page: "What is Unis?" and "How do I earn?" (title, length and
// spokenLength set the words; the defaults are the first video's).
//
// The button sits beside Sign up on the Coming soon page. Tapping it opens the
// short explainer in a pop-up that grows out of the button itself, and starts
// it playing (the tap counts as permission to play with sound). The video is
// vertical with its captions burned in, so it works with the sound off.
//
// When the video ends, an end card covers it: Sign up (closes the video and
// opens the sign-up wizard through onSignup), Watch again, and where to get a
// code. X, Escape or a tap outside closes it, and the video pauses.
//
// The pop-up is portaled into #root: inside the page it would sit in the
// buttons row, whose fade-in animation moves it (a moving parent drags a fixed
// pop-up along), and #root carries the theme colours that <body> doesn't.
//
// The page only renders each one when its video address is set (see
// getExplainerVideo and getEarnVideo in prelaunchConfig.js).
// =============================================================================

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useModalA11y from '../hooks/useModalA11y';
import UnisWordmark from '../components/UnisWordmark';
import './ExplainerVideo.scss';

// Where the pop-up grows from: the button's centre, as a share of the window.
function originOf(el) {
  if (!el || typeof window === 'undefined' || !window.innerWidth || !window.innerHeight) return '50% 50%';
  const r = el.getBoundingClientRect();
  const x = ((r.left + r.width / 2) / window.innerWidth) * 100;
  const y = ((r.top + r.height / 2) / window.innerHeight) * 100;
  return `${x.toFixed(1)}% ${y.toFixed(1)}%`;
}

function tryPlay(video) {
  try {
    const p = video?.play?.();
    // Some browsers refuse to start with sound; the controls are there to tap.
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch { /* the controls are there to tap */ }
}

const host = () => (typeof document === 'undefined' ? null : document.getElementById('root') || document.body);

export default function ExplainerVideo({
  src,
  poster = null,
  onSignup,
  className = '',
  title = 'What is Unis?',
  length = '1 min',
  spokenLength = 'one-minute',
}) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [ended, setEnded] = useState(false);
  const [origin, setOrigin] = useState('50% 50%');
  const triggerRef = useRef(null);
  const dialogRef = useRef(null);
  const videoRef = useRef(null);

  const close = useCallback(() => {
    try { videoRef.current?.pause?.(); } catch { /* already gone */ }
    setOpen(false);
  }, []);

  useModalA11y({ active: open, onClose: close, modalRef: dialogRef });

  // Start playing as soon as it opens.
  useEffect(() => {
    if (open) tryPlay(videoRef.current);
  }, [open]);

  const openPlayer = () => {
    setOrigin(originOf(triggerRef.current));
    setEnded(false);
    setOpen(true);
  };

  const watchAgain = () => {
    setEnded(false);
    const v = videoRef.current;
    if (v) {
      try { v.currentTime = 0; } catch { /* not seekable yet */ }
      tryPlay(v);
    }
  };

  const signUp = () => {
    close();
    onSignup?.();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`ev-trigger ${className}`.trim()}
        onClick={openPlayer}
        aria-haspopup="dialog"
        aria-label={`Watch ${title} A ${spokenLength} video`}
      >
        <span className="ev-trigger__play" aria-hidden="true">
          <svg width="12" height="14" viewBox="0 0 12 14" focusable="false">
            <path d="M1 1.2v11.6c0 .6.7 1 1.2.7l9.3-5.8c.5-.3.5-1.1 0-1.4L2.2.5C1.7.2 1 .6 1 1.2z" />
          </svg>
        </span>
        <span className="ev-trigger__label">{title}</span>
        <span className="ev-trigger__len" aria-hidden="true">{length}</span>
      </button>

      {open && host() && createPortal(
        <div
          className="ev-overlay"
          onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        >
          <div
            ref={dialogRef}
            className="ev-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            style={{ '--ev-origin': origin }}
          >
            <div className="ev-head">
              <h2 id={titleId} className="ev-title">
                {title} <span className="ev-title__len">· {length}</span>
              </h2>
              <button type="button" className="ev-close" aria-label="Close video" onClick={close}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                  <path d="M3 3l10 10M13 3L3 13" />
                </svg>
              </button>
            </div>

            <div className="ev-frame">
              <video
                ref={videoRef}
                className="ev-video"
                src={src}
                poster={poster || undefined}
                controls
                playsInline
                preload="metadata"
                onPlay={() => setEnded(false)}
                onEnded={() => setEnded(true)}
              />
              {/* No caption track: the captions are burned into the video. */}

              {ended && (
                <div className="ev-end" data-testid="ev-end">
                  <UnisWordmark height={28} decorative />
                  <p className="ev-end__line">Harlem&rsquo;s waiting<br />on your vote.</p>
                  <button type="button" className="ev-end__signup" onClick={signUp}>Sign up</button>
                  <button type="button" className="ev-end__again" onClick={watchAgain}>Watch again</button>
                  <p className="ev-end__note">
                    No code? Ask anyone on Unis, or look for a Unis poster in a Harlem shop.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>,
        host(),
      )}
    </>
  );
}

// =============================================================================
// FindMyCode.jsx — "Find your invite code" on the Coming soon page.
//
// For someone who signed up and lost their code (the card you gave them, the
// email). Two ways in:
//   1. Email + password → their code on the spot, big, with a scannable code
//      a friend can point their phone at, Share and Copy link. This checks the
//      password the way sign-in does but signs nobody in, so the pre-launch
//      gate stays shut (POST /auth/my-invite-code).
//   2. Forgot the password → "Email me my code" (POST /auth/email-my-invite-code).
//      The answer is the same whether or not the email has an account.
//
// A sheet from the bottom on phones, a card in the middle on wide screens.
// Portaled into #root for the same reason as ExplainerVideo: the theme colours
// live there, and the page's buttons row moves while it fades in.
// =============================================================================

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import axiosInstance from '../components/axiosInstance';
import { useFeedback, errorMessage } from '../context/FeedbackContext';
import useModalA11y from '../hooks/useModalA11y';
import { joinLink } from '../utils/referralLink';
import { qrPath, QUIET, codeInk } from '../utils/shareCode';
import './FindMyCode.scss';

const host = () => (typeof document === 'undefined' ? null : document.getElementById('root') || document.body);

/** The code as a scannable picture: dark squares on white, with a quiet border. */
function ScanCode({ link }) {
  const { size, d } = useMemo(() => qrPath(link), [link]);
  const box = size + QUIET * 2;
  return (
    <svg
      className="fmc-qr"
      viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`}
      role="img"
      aria-label="Scannable code that opens your invite link"
      shapeRendering="crispEdges"
    >
      <rect x={-QUIET} y={-QUIET} width={box} height={box} fill="#fff" />
      <path d={d} fill={codeInk()} />
    </svg>
  );
}

export default function FindMyCode({ open, onClose }) {
  const [step, setStep] = useState('signin'); // signin | code | email | sent
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [found, setFound] = useState(null); // { username, referralCode }
  const sheetRef = useRef(null);
  const feedback = useFeedback();

  useModalA11y({ active: open, onClose, modalRef: sheetRef });

  // Closing forgets everything, the password first.
  useEffect(() => {
    if (!open) {
      setStep('signin');
      setPassword('');
      setError('');
      setFound(null);
      setBusy(false);
    }
  }, [open]);

  if (!open || !host()) return null;

  const go = (next) => {
    setError('');
    setStep(next);
  };

  const showCode = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) {
      setError('Enter the email and password you signed up with.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data } = await axiosInstance.post('/auth/my-invite-code', { email: email.trim(), password });
      setFound(data);
      setPassword('');
      setStep('code');
    } catch (err) {
      setError(errorMessage(err, 'Couldn’t find your code. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const emailCode = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!email.trim()) {
      setError('Enter the email you signed up with.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await axiosInstance.post('/auth/email-my-invite-code', { email: email.trim() });
      setStep('sent');
    } catch (err) {
      setError(errorMessage(err, 'Couldn’t send it. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const code = found?.referralCode || '';
  const link = code ? joinLink(code) : '';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      feedback.success('Invite link copied');
    } catch {
      feedback.info(`Your code: ${code}`);
    }
  };

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join me on Unis',
          text: `Unis is invite-only. Here’s my invite: ${code}`,
          url: link,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    copyLink();
  };

  const field = (id, label, props) => (
    <label className="fmc-field" htmlFor={id}>
      <span>{label}</span>
      <input id={id} className="fmc-input" {...props} />
    </label>
  );

  return createPortal(
    <div className="fmc-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={sheetRef}
        className="fmc-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fmc-title"
        tabIndex={-1}
      >
        <div className="fmc-grip" aria-hidden="true" />
        <div className="fmc-head">
          <p className="fmc-kicker">Your invite code</p>
          <button type="button" className="fmc-close" aria-label="Close" onClick={onClose}>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 3l10 10M13 3L3 13" /></svg>
          </button>
        </div>

        {step === 'signin' && (
          <form className="fmc-body" onSubmit={showCode} noValidate>
            <h2 id="fmc-title" className="fmc-title">Find your code</h2>
            <p className="fmc-text">
              Sign in with the email and password you signed up with. Unis isn&rsquo;t open yet, so this only shows your code.
            </p>
            {field('fmc-email', 'Email', {
              type: 'email', autoComplete: 'email', inputMode: 'email', value: email,
              placeholder: 'you@example.com', onChange: (e) => setEmail(e.target.value),
            })}
            {field('fmc-password', 'Password', {
              type: 'password', autoComplete: 'current-password', value: password,
              placeholder: 'Your password', onChange: (e) => setPassword(e.target.value),
            })}
            {error && <p className="fmc-error" role="alert">{error}</p>}
            <button type="submit" className="fmc-primary" disabled={busy}>
              {busy ? 'Finding your code…' : 'Show my code'}
            </button>
            <button type="button" className="fmc-link" onClick={() => go('email')}>
              Forgot your password? Email me my code
            </button>
          </form>
        )}

        {step === 'code' && (
          <div className="fmc-body">
            <h2 id="fmc-title" className="fmc-title">
              Here&rsquo;s your code{found?.username ? `, @${found.username}` : ''}.
            </h2>
            <div className="fmc-card">
              <p className="fmc-code" aria-label={`Your code: ${code.split('').join(' ')}`}>{code}</p>
              <ScanCode link={link} />
              <p className="fmc-small">A friend can scan this, or join at {link.replace(/^https?:\/\//, '')}</p>
            </div>
            <div className="fmc-pair">
              <button type="button" className="fmc-primary" onClick={share}>Share my invite</button>
              <button type="button" className="fmc-secondary" onClick={copyLink}>Copy link</button>
            </div>
            <button type="button" className="fmc-link fmc-link--quiet" onClick={onClose}>Done</button>
          </div>
        )}

        {step === 'email' && (
          <form className="fmc-body" onSubmit={emailCode} noValidate>
            <h2 id="fmc-title" className="fmc-title">Email me my code</h2>
            <p className="fmc-text">Type the email you signed up with. We&rsquo;ll send your code there.</p>
            {field('fmc-email', 'Email', {
              type: 'email', autoComplete: 'email', inputMode: 'email', value: email,
              placeholder: 'you@example.com', onChange: (e) => setEmail(e.target.value),
            })}
            {error && <p className="fmc-error" role="alert">{error}</p>}
            <button type="submit" className="fmc-primary" disabled={busy}>
              {busy ? 'Sending…' : 'Email my code'}
            </button>
            <button type="button" className="fmc-link" onClick={() => go('signin')}>Back</button>
          </form>
        )}

        {step === 'sent' && (
          <div className="fmc-body fmc-body--center">
            <div className="fmc-check" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" focusable="false"><path d="M5.5 12.4l4.1 4.1 8.9-9" /></svg>
            </div>
            <h2 id="fmc-title" className="fmc-title">Check your inbox</h2>
            <p className="fmc-text">
              If that email has a Unis account, your code is on its way. Give it a minute, and check spam too.
            </p>
            <button type="button" className="fmc-secondary" onClick={onClose}>Done</button>
          </div>
        )}
      </div>
    </div>,
    host(),
  );
}

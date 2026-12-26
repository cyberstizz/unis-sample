import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import UnisWordmark from '../components/UnisWordmark';
import CreateAccountWizard from '../createAccountWizard';
import ForgotPasswordWizard from '../forgotPasswordWizard';
import { apiCall } from '../components/axiosInstance';
import AdminTwoFactor from '../components/AdminTwoFactor';
import { useFeedback } from '../context/FeedbackContext';
import { OPENS_AT, countLabel, hasCount, num, percentOf } from '../utils/waitlistCount';
import { isBackstagePath, grantBackstagePass } from '../prelaunch/prelaunchConfig';
import './Login.scss';

// ─────────────────────────────────────────────────────────────────────────────
// Log in (Scout, Sketch, Ship, Dec 2026, canvas "Unis login redesign").
//
//   • Labels above the fields, not placeholders (NN/g, Baymard).
//   • Show / Hide on the password; "Forgot password?" beside its label.
//   • Browser and password-manager fill: autocomplete email / current-password.
//   • "Log in" paired with "Sign up" (different verbs; the app says Log out).
//   • Every failure says what to do next, in place: wrong password, email not
//     verified (before this, that case showed nothing at all), too many tries,
//     waitlist. Staff two-factor is unchanged.
//   • Desktop: the empty half of the screen says what Unis is.
// ─────────────────────────────────────────────────────────────────────────────

const AlertIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.5" />
  </svg>
);
const ClockIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
  </svg>
);
const MailIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" />
  </svg>
);
const ClockBigIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" />
  </svg>
);
const Spinner = () => (
  <svg className="lg-spin" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
    <path d="M21 12a9 9 0 1 1-6.2-8.6" />
  </svg>
);
const CheckIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
);
const NoteIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
);
const CoinIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
);

/** The server's answer → which message the form shows. */
const describeFailure = (result) => {
  const text = String(result?.error || '');
  if (/too many/i.test(text)) return { kind: 'wait', text };
  if (/invalid email or password/i.test(text)) return { kind: 'wrong' };
  return { kind: 'other', text: text || 'Something went wrong. Please try again.' };
};

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [failure, setFailure] = useState(null);       // { kind: 'wrong' | 'wait' | 'other', text }
  const [loading, setLoading] = useState(false);
  const { login, completeLogin } = useAuth();
  const [mfa, setMfa] = useState(null);   // staff accounts: { setupRequired, mfaToken }
  // /login?signup=1 (where /join/CODE sends people after launch) opens sign-up
  // straight away; the wizard fills in the code from the link.
  const [searchParams] = useSearchParams();
  const [showWizard, setShowWizard] = useState(searchParams.get('signup') === '1');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [waitlistInfo, setWaitlistInfo] = useState(null);
  const [copied, setCopied] = useState(false);
  const feedback = useFeedback();
  // ★ Email not verified: the "Check your inbox" panel (it used to show nothing).
  const [unverified, setUnverified] = useState(null);   // { email, message }
  const [resend, setResend] = useState('idle');          // idle | sending | sent | failed
  const passwordRef = useRef(null);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFailure(null);
    setWaitlistInfo(null);
    setLoading(true);

    const result = await login({ email: email.trim(), password });

    if (result.success) {
      // Signed in on the hidden backstage page: this account gets the full app
      // in this browser before launch (see BACKSTAGE PASS in prelaunchConfig).
      if (isBackstagePath(window.location.pathname)) grantBackstagePass(result.userId);
      navigate('/');
      return;
    }
    if (result.mfa) {
      setMfa(result.mfa);
    } else {
      const data = result.data;
      if (data?.unverified) {
        setUnverified({ email: data.email || email.trim(), message: data.message || '' });
        setResend('idle');
      } else if (data?.waitlist) {
        setWaitlistInfo(data);
      } else {
        const f = describeFailure(result);
        setFailure(f);
        if (f.kind === 'wrong') {
          // Keep the email; clear the password and put the cursor back in it.
          setPassword('');
          requestAnimationFrame(() => passwordRef.current?.focus());
        }
      }
    }
    setLoading(false);
  };

  const handleCopyCode = () => {
    if (!waitlistInfo?.referralCode) return;
    navigator.clipboard.writeText(waitlistInfo.referralCode)
      .then(() => {
        setCopied(true);
        feedback.success('Code copied');
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => feedback.info(`Copy your code: ${waitlistInfo.referralCode}`));
  };

  const handleResendVerification = async () => {
    if (!unverified?.email) return;
    setResend('sending');
    try {
      await apiCall({ url: '/auth/resend-verification', method: 'post', data: { email: unverified.email } });
      setResend('sent');
      feedback.success('Verification email sent');
    } catch {
      setResend('failed');
      feedback.error('Couldn’t resend right now. Try again shortly.');
    }
  };

  const backToForm = () => {
    setUnverified(null);
    setWaitlistInfo(null);
    setFailure(null);
    setPassword('');
  };

  // The authenticator code was accepted: start the session.
  const handleTwoFactorDone = async (token) => {
    const result = await completeLogin(token);
    if (result.success) {
      navigate('/');
    } else {
      setMfa(null);
      setFailure({ kind: 'other', text: result.error || 'Sign-in failed. Please try again.' });
    }
  };

  const handleTwoFactorCancel = () => {
    setMfa(null);
    setPassword('');
    setFailure(null);
  };

  const waitlistProgress = Math.round(percentOf(waitlistInfo?.regionSignupCount));

  const showForm = !mfa && !unverified && !waitlistInfo;

  return (
    <div className="lg">
      {/* Desktop: the other half of the screen says what Unis is. */}
      <aside className="lg-brand" aria-label="About Unis">
        {/* Sized by letter height (the old square image made "28px tall" mean 5px letters). */}
        <UnisWordmark height={36} className="lg-brand__logo" />
        <div className="lg-brand__body">
          <p className="lg-brand__title">Harlem&rsquo;s music, voted by <em>Harlem.</em></p>
          <ul className="lg-brand__points">
            <li><span aria-hidden="true"><CheckIcon /></span>Vote every day for the song and artist of the day</li>
            <li><span aria-hidden="true"><NoteIcon /></span>Hear what&rsquo;s moving on your block right now</li>
            <li><span aria-hidden="true"><CoinIcon /></span>Your listening helps pay Harlem&rsquo;s artists</li>
          </ul>
        </div>
      </aside>

      <main className="lg-main">
        <div className="lg-panel">
          <UnisWordmark height={32} className="lg-logo" />

          {mfa && (
            <AdminTwoFactor mfa={mfa} onComplete={handleTwoFactorDone} onCancel={handleTwoFactorCancel} />
          )}

          {showForm && (
            <>
              <h1 className="lg-title">
                <span className="lg-title--phone">Harlem&rsquo;s music, voted by <em>Harlem.</em></span>
                <span className="lg-title--desk">Welcome back</span>
              </h1>
              <p className="lg-sub">Log in to vote today and pick up where you left off.</p>

              {failure && (
                <div className={`lg-alert lg-alert--${failure.kind === 'wait' ? 'wait' : 'error'}`} role="alert">
                  {failure.kind === 'wait' ? <ClockIcon /> : <AlertIcon />}
                  <span>
                    {failure.kind === 'wrong' && <>That email and password don&rsquo;t match. Try again, or{' '}</>}
                    {failure.kind === 'wait' && <>{failure.text} You can also{' '}</>}
                    {failure.kind === 'other' && failure.text}
                    {failure.kind !== 'other' && (
                      <button type="button" className="lg-inline" onClick={() => setShowForgotPassword(true)}>
                        reset your password
                      </button>
                    )}
                    {failure.kind !== 'other' && '.'}
                  </span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="lg-form" noValidate={false}>
                <div className="lg-field">
                  <label htmlFor="email">Email</label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={loading}
                  />
                </div>

                <div className="lg-field">
                  <div className="lg-field__row">
                    <label htmlFor="current-password">Password</label>
                    <button type="button" className="lg-link" onClick={() => setShowForgotPassword(true)} disabled={loading}>
                      Forgot password?
                    </button>
                  </div>
                  <div className="lg-password">
                    <input
                      id="current-password"
                      name="password"
                      ref={passwordRef}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      aria-invalid={failure?.kind === 'wrong' || undefined}
                      required
                      disabled={loading}
                    />
                    <button
                      type="button"
                      className="lg-reveal"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <button type="submit" className="lg-btn lg-btn--solid" disabled={loading} aria-busy={loading || undefined}>
                  {loading ? <><Spinner />Logging in&hellip;</> : 'Log in'}
                </button>
              </form>

              <div className="lg-divider"><span>New to Unis?</span></div>
              <button type="button" className="lg-btn lg-btn--outline" onClick={() => setShowWizard(true)} disabled={loading}>
                Sign up free
              </button>
              <button type="button" className="lg-guest" onClick={() => navigate('/')}>
                Browse as a guest
              </button>
            </>
          )}

          {/* ★ Email not verified: say so, and offer to resend the link. */}
          {unverified && !mfa && (
            <section className="lg-state" aria-live="polite">
              <span className="lg-state__icon"><MailIcon /></span>
              <h1 className="lg-state__title">Check your inbox</h1>
              <p className="lg-state__text">
                We sent a link to <b>{unverified.email}</b>. Open it to finish setting up your account, then log in.
              </p>
              <button type="button" className="lg-btn lg-btn--solid" onClick={handleResendVerification} disabled={resend === 'sending'}>
                {resend === 'sending' ? <><Spinner />Sending&hellip;</> : 'Resend the email'}
              </button>
              {resend === 'sent' && <p className="lg-state__ok">Sent. It can take a minute, so check spam too.</p>}
              {resend === 'failed' && <p className="lg-state__bad">Couldn&rsquo;t resend right now. Try again shortly.</p>}
              <button type="button" className="lg-guest" onClick={backToForm}>Use a different email</button>
            </section>
          )}

          {/* Waitlist / visitor held (VisitorService on the backend) */}
          {waitlistInfo && !mfa && (
            <section className="lg-state" aria-live="polite">
              <span className="lg-state__icon"><ClockBigIcon /></span>
              {waitlistInfo.held ? (
                <>
                  <h1 className="lg-state__title">You&rsquo;re on the list, {waitlistInfo.metroRegion}</h1>
                  <p className="lg-state__text">
                    We&rsquo;re letting out-of-town visitors in a few at a time right now. Your username and
                    your spot are held, and your code already counts for {waitlistInfo.metroRegion}. We&rsquo;ll
                    email you the moment you&rsquo;re in.
                  </p>
                </>
              ) : (
                <>
                  <h1 className="lg-state__title">You&rsquo;re on the waitlist, {waitlistInfo.username}</h1>
                  <p className="lg-state__text">
                    Unis isn&rsquo;t in <b>{waitlistInfo.metroRegion}</b>, <b>{waitlistInfo.stateName}</b> yet.
                    Share your code to unlock it faster.
                  </p>
                </>
              )}

              {waitlistInfo.referralCode && (
                <div className="lg-code">
                  <span className="lg-code__label">Your code</span>
                  <span className="lg-code__value">{waitlistInfo.referralCode}</span>
                </div>
              )}

              {waitlistInfo.regionThreshold > 0 && (
                <div className="lg-progress">
                  <div className="lg-progress__row">
                    <span>
                      {hasCount(waitlistInfo.regionSignupCount)
                        ? `${num(waitlistInfo.regionSignupCount)} of ${num(OPENS_AT)} sign-ups`
                        : `${countLabel(waitlistInfo.regionSignupCount)} sign-ups so far. It can open at ${num(OPENS_AT)}.`}
                    </span>
                    {hasCount(waitlistInfo.regionSignupCount) && <b>{waitlistProgress}%</b>}
                  </div>
                  <div className="lg-progress__track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={waitlistProgress} aria-label="Sign-ups in your area">
                    <span style={{ width: `${waitlistProgress}%` }} />
                  </div>
                </div>
              )}

              {waitlistInfo.referralCode && (
                <button type="button" className="lg-btn lg-btn--solid" onClick={handleCopyCode}>
                  {copied ? 'Copied' : 'Copy your code'}
                </button>
              )}
              <button type="button" className="lg-guest" onClick={backToForm}>Back to log in</button>
            </section>
          )}

          <footer className="lg-foot">
            <span>&copy; 2026 Unis Music Corporation</span>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
          </footer>
        </div>
      </main>

      {showForgotPassword && (
        <ForgotPasswordWizard
          show={showForgotPassword}
          onClose={() => setShowForgotPassword(false)}
        />
      )}

      <CreateAccountWizard
        show={showWizard}
        onClose={() => setShowWizard(false)}
        onSuccess={() => {
          setShowWizard(false);
          navigate('/feed');
        }}
      />
    </div>
  );
};

export default Login;

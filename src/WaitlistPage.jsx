import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiCall } from './components/axiosInstance';
import { useFeedback } from './context/FeedbackContext';
import useAreaMap from './hooks/useAreaMap';
import useRegionProgress from './hooks/useRegionProgress';
import useZipPlace from './hooks/useZipPlace';
import { cleanZip } from './utils/harlemZips';
import { countLabel, hasCount, nextLine, num, OPENS_AT } from './utils/waitlistCount';
import AreaBars from './components/AreaBars';
import UnisWordmark from './components/UnisWordmark';
import UnisMap from './map/UnisMap';
import './waitlistPage.scss';

// The visitor sign-up — /waitlist/join. Standalone page (no sidebar/player).
//
// Unis opens city by city. People outside an open area join here and come in
// right away as VISITORS: they can listen, like, make playlists, follow,
// comment, message and vote Unis-wide; local races and uploads wait until
// their own area opens.
// Every sign-up also counts toward the 1,000 their area needs. The server makes
// both the waitlist entry and the account (VisitorService).
//
// The page at /waitlist (WaitlistLanding) and the Harlem sign-up's "Not from
// Harlem?" links pass along: ?ref (whoever told them about Unis), ?zip (the ZIP
// they checked), ?area (the id of the area picked on the map), ?type=artist.
//
// The ZIP picks the area (useZipPlace) and the map beside the form flies there;
// the server looks the ZIP up again on submit. Listener or artist can't be
// changed later, so the form says so.
//
// A referral code is required: everyone hears about Unis from someone, and
// that person gets the credit. A birth date is required too (13 or older),
// because visitors can message people. Email is confirmed before sign-in.

const MIN_AGE = 13;

const cleanCode = (raw) => (raw || '').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase().slice(0, 40);

const initialForm = (params) => {
  return {
    email: '',
    username: '',
    password: '',
    dateOfBirth: '',
    userType: params.get('type') === 'artist' ? 'ARTIST' : 'LISTENER',
    zipCode: cleanZip(params.get('zip')),
    referredByCode: cleanCode(params.get('ref')),
  };
};

const ageOn = (isoDate) => {
  const dob = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return -1;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age -= 1;
  return age;
};

// "Poughkeepsie, New York"; "Newark, New York" already says its state.
const withState = ({ name, stateName }) => (name.endsWith(`, ${stateName}`) ? name : `${name}, ${stateName}`);

const todayIso = () => new Date().toISOString().slice(0, 10);
const shortName = (name) => String(name || '').split(', ')[0];

// ─── Page ────────────────────────────────────────────────────────────────────
const WaitlistPage = () => {
  const [params] = useSearchParams();
  const feedback = useFeedback();

  const [form, setForm] = useState(() => initialForm(params));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const [referralValid, setReferralValid] = useState(null);
  const [referralChecking, setReferralChecking] = useState(false);
  const [referrerName, setReferrerName] = useState('');
  const [usernameStatus, setUsernameStatus] = useState(null);   // null | 'checking' | 'ok' | 'taken'
  const [resending, setResending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const errorRef = useRef(null);

  const { place, status: zipStatus } = useZipPlace(form.zipCode);
  const isOpenArea = Boolean(place?.open);
  const areaName = place && !isOpenArea ? place.name : '';
  const { progress } = useRegionProgress(areaName ? place.stateCode : '', areaName);

  // The map beside the form: the ZIP's area, or the one picked on /waitlist.
  const map = useAreaMap();
  const { goChain, goId } = map;
  const pickedArea = params.get('area');
  useEffect(() => {
    if (place?.chain?.length) goChain(place.chain);
  }, [place, goChain]);
  useEffect(() => {
    if (pickedArea && !cleanZip(params.get('zip'))) goId(pickedArea);
    // Only once, for the area the page opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After sign-up, the count includes them.
  const done = useRegionProgress(result?.stateCode, result?.metroRegion, { fresh: true });

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (field === 'username') setUsernameStatus(null);
    setError('');
  };

  const checkReferral = useCallback(async (code) => {
    if (!code || code.trim().length < 3) {
      setReferralValid(null);
      setReferrerName('');
      return;
    }
    setReferralChecking(true);
    try {
      const res = await apiCall({
        url: `/v1/waitlist/check-referral/${encodeURIComponent(code.trim())}`,
        method: 'get',
        useCache: false,
      });
      setReferralValid(Boolean(res.data?.valid));
      setReferrerName(res.data?.valid ? res.data.referrerUsername || '' : '');
    } catch (err) {
      console.error('[VisitorSignup] referral check failed:', err?.response?.status, err?.message);
      setReferralValid(null);
      setReferrerName('');
    } finally {
      setReferralChecking(false);
    }
  }, []);

  // A code that arrived in the link is checked right away, as if typed.
  useEffect(() => {
    if (form.referredByCode) checkReferral(form.referredByCode);
    // Only once, for the code the page opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkUsername = async () => {
    const name = form.username.trim();
    if (name.length < 3) return;
    setUsernameStatus('checking');
    try {
      const res = await apiCall({
        url: `/v1/users/check-username?username=${encodeURIComponent(name)}`
          + (form.email ? `&email=${encodeURIComponent(form.email.trim())}` : ''),
        method: 'get',
        useCache: false,
      });
      setUsernameStatus(res.data?.available ? 'ok' : 'taken');
    } catch (err) {
      console.error('[VisitorSignup] username check failed:', err?.response?.status, err?.message);
      setUsernameStatus(null);
    }
  };

  const fail = (msg) => {
    setError(msg);
    setTimeout(() => errorRef.current?.focus?.(), 30);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.zipCode.length !== 5) return fail('Please enter your 5-digit ZIP code.');
    if (zipStatus === 'unknown') return fail('We don’t know that ZIP code. Check it and try again.');
    if (isOpenArea) return fail(`${place.name} is open. Sign up as a resident instead.`);
    if (!form.email || !form.username || !form.password) return fail('Email, username and password are required.');
    if (form.username.trim().length < 3) return fail('Usernames are at least 3 characters.');
    if (usernameStatus === 'taken') return fail('That username is taken. Try another.');
    if (form.password.length < 8) return fail('Password must be at least 8 characters.');
    if (!form.dateOfBirth) return fail('Please enter your date of birth.');
    if (ageOn(form.dateOfBirth) < MIN_AGE) return fail('You need to be 13 or older to join Unis.');
    if (!form.referredByCode.trim()) {
      return fail('A referral code is required. Ask the person who told you about Unis for theirs.');
    }
    if (referralValid === false) return fail('That code isn’t valid. Check it with the person who gave it to you.');

    setLoading(true);
    setError('');
    try {
      const res = await apiCall({
        url: '/v1/waitlist/register',
        method: 'post',
        useCache: false,
        data: {
          email: form.email.trim(),
          username: form.username.trim(),
          password: form.password,
          dateOfBirth: form.dateOfBirth,
          userType: form.userType,
          zipCode: form.zipCode,
          referredByCode: form.referredByCode.trim(),
        },
      });
      setResult({ ...res.data, email: form.email.trim() });
      feedback.success(res.data?.visitorHeld ? 'You’re on the list' : 'Your visitor account is ready');
      window.scrollTo?.({ top: 0 });
    } catch (err) {
      console.error('[VisitorSignup] register failed:', err?.response?.status, err?.message);
      fail(err?.response?.data?.error || 'We couldn’t create your account. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // ─── Success actions ──
  const copyCode = async () => {
    if (!result?.referralCode) return;
    try {
      await navigator.clipboard.writeText(result.referralCode);
      feedback.success(`Copied ${result.referralCode}`);
    } catch {
      feedback.info(`Your code: ${result.referralCode}`);
    }
  };

  const shareCode = async () => {
    if (!result?.referralCode) return;
    const text = `I just joined Unis from ${result.metroRegion}. Use my code ${result.referralCode} to help open it here.`;
    const url = `${window.location.origin}/waitlist?ref=${encodeURIComponent(result.referralCode)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join me on Unis', text, url });
        feedback.success('Shared');
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    copyCode();
  };

  const resendEmail = async () => {
    if (!result?.email) return;
    setResending(true);
    try {
      await apiCall({ url: '/auth/resend-verification', method: 'post', data: { email: result.email }, useCache: false });
      feedback.success('Sent. Check your inbox and spam folder.');
    } catch (err) {
      console.error('[VisitorSignup] resend failed:', err?.response?.status, err?.message);
      feedback.error(err?.response?.data?.message || 'We couldn’t send it just now. Try again in a minute.');
    } finally {
      setResending(false);
    }
  };

  // ─── What the map side says ──
  const isArtist = form.userType === 'ARTIST';
  const typed = result ? result.metroRegion : place?.name || '';
  const name = shortName(typed || map.selected?.name || '');
  const signups = (result ? done.progress : progress)?.signupCount ?? null;

  let sideKicker = 'Joining for';
  let sideLine = `Type your ZIP code to join for ${name}.`;
  if (result) {
    sideKicker = hasCount(signups) ? `You’re one of ${num(signups)} from` : 'You’re on the list for';
    sideLine = nextLine(name, signups);
  } else if (isOpenArea) {
    sideKicker = 'You live in';
    sideLine = `${name} is open. Sign up as a resident.`;
  } else if (typed) sideLine = nextLine(name, signups);

  // The area is drawn last, so its outline isn't cut by its neighbours'.
  const here = map.selected?.jurisdictionId;
  const territories = map.children
    .map((j) => ({ ...j, label: shortName(j.name), heat: j.jurisdictionId === here ? 0.45 : 0 }))
    .sort((a, b) => Number(a.jurisdictionId === here) - Number(b.jurisdictionId === here));

  // ─── Render ──
  return (
    <main className="wj">
      <section className="wj-side" aria-label="Your area">
        <div className="wj-side__map" aria-hidden="true" inert>
          <UnisMap bare selectedPad={1} mode={map.mode} focusState={map.focusState} territories={territories}
            selectedId={map.selected?.jurisdictionId || null} stateHeat={{}} loading={map.loading}
            liveStates={map.open.liveStates}
            liveTerritories={map.children.filter((j) => map.open.pathIds.has(j.jurisdictionId)).map((j) => j.name)} />
        </div>
        <Link to="/waitlist" className="wj-side__logo" aria-label="Unis waitlist"><UnisWordmark height={30} decorative /></Link>
        <div className="wj-side__text">
          {name ? (
            <>
              <p>{sideKicker}</p>
              <h1>{name}</h1>
              {hasCount(signups) && <AreaBars count={signups} mine={Boolean(result)} className="wj-side__bars" />}
              <p className="wj-side__line">
                {typed && !isOpenArea && <b>{hasCount(signups) ? `${num(signups)} of ${num(OPENS_AT)}` : `${countLabel(signups)} so far`}. </b>}
                {sideLine}
              </p>
            </>
          ) : (
            <>
              <h1>Use Unis from <em>anywhere.</em></h1>
              <p className="wj-side__line">Type your ZIP code and the map finds your area.</p>
            </>
          )}
        </div>
      </section>

      {result ? (
        <section className="wj-form" aria-label="You’re on the list">
          <div>
            <h2 className="wj-done">{result.visitorHeld ? 'Your spot is held.' : hasCount(signups) ? 'You moved it.' : 'You’re early.'}</h2>
            <p className="wj-lede">
              {result.visitorHeld
                ? `We’re letting visitors in a few at a time right now. Your name and your code are yours, and your code already counts for ${name}. We’ll email you the moment you’re in.`
                : isArtist
                  ? `Your artist name is held. You’ll upload your songs the day ${name} opens. Until then, everything on Unis is yours to play.`
                  : `You’re on the list for ${name}. While it fills, everything on Unis is yours to play.`}
            </p>
          </div>

          <div className="wj-box">
            <b>{result.visitorHeld ? 'Confirm your email now' : 'Check your email'}</b>
            <p>
              Tap the link we sent to {result.email}
              {result.visitorHeld ? ' so you can sign in the day you’re let in.' : ' and you’re in.'}
            </p>
            <button type="button" className="wj-btn wj-btn--quiet" onClick={resendEmail} disabled={resending}>
              {resending ? 'Sending…' : 'Send it again'}
            </button>
          </div>

          <div className="wj-box wj-box--theme">
            <b>Now bring your people</b>
            <p>Every friend from {name} who joins with your code moves it closer.</p>
            <p className="wj-code">{result.referralCode}</p>
            <div className="wj-actions">
              <button type="button" className="wj-btn wj-btn--white" onClick={shareCode}>Share your code</button>
              <button type="button" className="wj-btn wj-btn--quiet" onClick={copyCode}>Copy</button>
            </div>
          </div>

          <p className="wj-links">
            {!result.visitorHeld && <Link to="/login">Sign in to Unis</Link>}
            <Link to="/waitlist">See the whole map</Link>
          </p>
        </section>
      ) : (
        <form className="wj-form" onSubmit={handleSubmit} noValidate>
          <div>
            <h2>Create your account</h2>
            <p className="wj-help">Takes about a minute. Free.</p>
          </div>

          {error && (
            <div className="wj-error" role="alert" tabIndex={-1} ref={errorRef}>{error}</div>
          )}

          <div className="wj-field">
            <label htmlFor="wj-zip">ZIP code</label>
            <input id="wj-zip" type="text" inputMode="numeric" autoComplete="postal-code" placeholder="12601"
              value={form.zipCode} aria-invalid={zipStatus === 'unknown'} aria-describedby="wj-zip-help"
              onChange={(e) => handleChange('zipCode', cleanZip(e.target.value))} />
            <span id="wj-zip-help" aria-live="polite"
              className={`wj-help ${areaName ? 'is-ok' : ''} ${zipStatus === 'unknown' ? 'is-bad' : ''}`}>
              {zipStatus === 'idle' && 'It places you in your area. Never shown to anyone.'}
              {zipStatus === 'loading' && 'Finding your area…'}
              {areaName && `Your area is ${withState(place)}.`}
              {zipStatus === 'unknown' && 'We don’t know that ZIP code. Check it and try again.'}
              {zipStatus === 'error' && 'We couldn’t look that up just now. You can still sign up.'}
            </span>
          </div>
          {isOpenArea && (
            <div className="wj-open">
              <b>You live in {place.name}. {place.name} is open.</b>
              <span>Sign up as a resident and vote in its races from day one.</span>
              <Link to="/login?signup=1">Sign up as a {place.name} resident</Link>
            </div>
          )}

          <fieldset>
            <legend>How will you use Unis?</legend>
            <div className="wj-pair">
              {[
                ['LISTENER', 'Listener', 'Play, vote and bring people in.'],
                ['ARTIST', 'Artist', 'Everything a listener does, plus your own music.'],
              ].map(([value, label, text]) => (
                <button key={value} type="button" className="wj-role" aria-pressed={form.userType === value}
                  aria-label={label} aria-describedby={`wj-role-${value}`} onClick={() => handleChange('userType', value)}>
                  <b>{label}</b><span id={`wj-role-${value}`}>{text}</span>
                </button>
              ))}
            </div>
            <p className="wj-help" aria-live="polite">
              {isArtist
                ? `You’ll upload your songs when ${name && !isOpenArea ? name : 'your area'} opens, not today. This choice is permanent.`
                : 'This choice is permanent. If you make music, choose Artist.'}
            </p>
          </fieldset>

          <div className="wj-pair wj-pair--stack">
            <div className="wj-field">
              <label htmlFor="wj-email">Email</label>
              <input id="wj-email" type="email" autoComplete="email" value={form.email}
                onChange={(e) => handleChange('email', e.target.value)} />
            </div>
            <div className="wj-field">
              <label htmlFor="wj-user">{isArtist ? 'Artist name' : 'Username'}</label>
              <input id="wj-user" type="text" autoComplete="username" maxLength={50} value={form.username}
                aria-invalid={usernameStatus === 'taken'} aria-describedby="wj-user-help"
                onChange={(e) => handleChange('username', e.target.value)} onBlur={checkUsername} />
              <span id="wj-user-help" aria-live="polite"
                className={`wj-help ${usernameStatus === 'ok' ? 'is-ok' : ''} ${usernameStatus === 'taken' ? 'is-bad' : ''}`}>
                {usernameStatus === 'checking' && 'Checking…'}
                {usernameStatus === 'ok' && 'Available. It’s yours from today.'}
                {usernameStatus === 'taken' && 'That username is taken. Try another.'}
              </span>
            </div>
          </div>

          <div className="wj-pair wj-pair--stack">
            <div className="wj-field">
              <label htmlFor="wj-pw">Password</label>
              <div className="wj-pw">
                <input id="wj-pw" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={form.password}
                  aria-describedby="wj-pw-help" onChange={(e) => handleChange('password', e.target.value)} />
                <button type="button" aria-pressed={showPassword} aria-label="Show what you typed"
                  onClick={() => setShowPassword((v) => !v)}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <span id="wj-pw-help" className="wj-help">At least 8 characters.</span>
            </div>
            <div className="wj-field">
              <label htmlFor="wj-dob">Date of birth</label>
              <input id="wj-dob" type="date" max={todayIso()} value={form.dateOfBirth}
                aria-describedby="wj-dob-help" onChange={(e) => handleChange('dateOfBirth', e.target.value)} />
              <span id="wj-dob-help" className="wj-help">13 or older. Never shown.</span>
            </div>
          </div>

          <div className="wj-field">
            <label htmlFor="wj-ref">Referral code</label>
            <input id="wj-ref" type="text" className="wj-code-input" value={form.referredByCode}
              aria-invalid={referralValid === false} aria-describedby="wj-ref-help"
              onChange={(e) => { handleChange('referredByCode', cleanCode(e.target.value)); setReferralValid(null); setReferrerName(''); }}
              onBlur={() => checkReferral(form.referredByCode)} />
            <span id="wj-ref-help" aria-live="polite"
              className={`wj-help ${referralValid ? 'is-ok' : ''} ${referralValid === false ? 'is-bad' : ''}`}>
              {referralChecking && 'Checking…'}
              {!referralChecking && referralValid && (referrerName ? `${referrerName} gets the credit for bringing you.` : 'Code accepted.')}
              {!referralChecking && referralValid === false && 'That code isn’t valid. Check it with the person who gave it to you.'}
              {!referralChecking && referralValid === null && 'From whoever told you about Unis. They get the credit.'}
            </span>
          </div>

          <button type="submit" className="wj-btn" disabled={loading}>
            {loading ? 'Creating your account…' : areaName ? `Join for ${name}` : 'Join the waitlist'}
          </button>
          <p className="wj-help">
            By joining you agree to the <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.
            Live in Harlem? <Link to="/login?signup=1">Sign up as a resident</Link>
          </p>
        </form>
      )}
    </main>
  );
};

export default WaitlistPage;

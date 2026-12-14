// src/earnings.jsx
//
// Earnings (Scout, Sketch, Ship, Dec 2026, canvas "Unis earnings redesign").
//
// COMMUNITY SHARE (replaces per-ad-view earnings):
//   Once a month has ended and Unis has been paid for it, an admin closes the
//   month. Unis's income for that month is divided by counted listening
//   (signed in, someone else's song, at most 50 plays a day per person), and
//   15% of each listener's part goes to the artist they supported when they
//   played, 10/5/2% to the three people above them in the referral chain.
//   Nothing is earned per ad seen, so this page never shows a running "this
//   month" amount: it shows what closed months paid, and how much listening
//   your network has done so far this month.
//
// The design (research on the canvas):
//   • One number first: what you can withdraw now (Patreon's payouts page).
//   • "When do I get paid?" answered on the card: earned → added monthly →
//     withdraw at the minimum → Stripe pays on the 1st.
//   • A plain sentence instead of a progress bar ("$18.80 more and you can
//     withdraw"); Patreon removed its bar because it confused people.
//   • This month is plays, never a guessed dollar figure.
//   • Where the money came from as one list with a total.
//   • Withdraw always visible, with a confirm sheet before money moves.
//   • One page, no tabs; ?tab=referrals / ?tab=payouts scroll to that part.
//
// Kept from the QA pass: shared buildUrl, theme tokens, Stripe redirect URLs
// validated (https + stripe.com), window.open with noopener, per-endpoint
// logging, in-flight guard, useCache: false on every request (balances must
// not outlive the session on a shared device).

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from './context/AuthContext';
import { apiCall } from './components/axiosInstance';
import { buildUrl } from './utils/buildUrl';
import Layout from './layout';
import UnisLoader from './components/UnisLoader';
import { useFeedback } from './context/FeedbackContext';
import backimage from './assets/randomrapper.jpeg';
import './earnings.scss';

// ── Config ──────────────────────────────────────────────────────────────────

const HISTORY_MONTHS = 12;

// Fallbacks only. The server sends the real values in the summary.
const DEFAULT_PAYOUT_THRESHOLD = 50;
const DEFAULT_DAILY_PLAY_CAP = 50;

// The network preview shows a few people; "See all" opens the rest in pages
// (the referral and payout endpoints are unpaginated).
const NETWORK_PREVIEW = 5;
const NETWORK_PAGE_SIZE = 25;
const PAYOUTS_PAGE_SIZE = 12;

// Only these hosts may be navigated to from a Stripe API response.
const ALLOWED_STRIPE_HOSTS = ['stripe.com'];

const SITE_URL = 'https://unismusic.com';

// ── Logging ─────────────────────────────────────────────────────────────────

const log = (msg, ...rest) => console.log(`[Earnings] ${msg}`, ...rest);
const logWarn = (msg, ...rest) => console.warn(`[Earnings] ${msg}`, ...rest);
const logError = (msg, ...rest) => console.error(`[Earnings] ${msg}`, ...rest);

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Guard against open redirects: only https stripe.com links are followed. */
function isSafeStripeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_STRIPE_HOSTS.some(
      (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
    );
  } catch {
    return false;
  }
}

const toNumber = (value, fallback = 0) => {
  const num = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(num) ? num : fallback;
};

/**
 * Money. Early on, one listener's monthly share can be a fraction of a cent,
 * so tiny amounts keep 4 decimals instead of rounding to $0.00.
 */
const formatMoney = (amount) => {
  const num = toNumber(amount, 0);
  if (num > 0 && num < 0.0001) return 'under $0.0001';
  if (num > 0 && num < 0.01) return `$${num.toFixed(4)}`;
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** "2026-11" → "November" (or "Nov" / "N"). */
const monthName = (ym, style = 'long') => {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m) return '';
  const d = new Date(y, m - 1, 1);
  if (style === 'letter') return d.toLocaleDateString('en-US', { month: 'narrow' });
  return d.toLocaleDateString('en-US', { month: style === 'short' ? 'short' : 'long' });
};

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const plural = (n, word, many = `${word}s`) => `${toNumber(n, 0).toLocaleString('en-US')} ${n === 1 ? word : many}`;

/** The next 1st of the month, when Stripe pays out ("Jan 1"). */
const nextFirst = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 1)
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/** A payout's status in plain words, and its tone. */
const payoutStatus = (status) => {
  const s = String(status || '').toLowerCase();
  if (['paid', 'completed', 'succeeded'].includes(s)) return { label: 'Paid', tone: 'ok' };
  if (['failed', 'canceled', 'cancelled', 'returned'].includes(s)) return { label: 'Didn’t go through', tone: 'bad' };
  if (['in_transit', 'processing'].includes(s)) return { label: 'On the way', tone: 'wait' };
  return { label: 'Requested', tone: 'wait' };
};

// ── Icons (inline, stroke) ──────────────────────────────────────────────────

const RefreshIcon = ({ spinning }) => (
  <svg className={spinning ? 'er-spin' : ''} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5" />
  </svg>
);
const OutIcon = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8" /></svg>
);
const Chevron = ({ open }) => (
  <svg className={`er-chev${open ? ' is-open' : ''}`} viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
);

// ═════════════════════════════════════════════════════════════════════════════

const Earnings = () => {
  const { user, authLoaded } = useAuth();
  const feedback = useFeedback();

  const [summary, setSummary] = useState(null);
  const [referrals, setReferrals] = useState([]);
  const [history, setHistory] = useState([]);
  const [stripeStatus, setStripeStatus] = useState(null);
  const [payouts, setPayouts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // error = { source: 'load' | 'stripe', message } — a ?stripe=refresh warning
  // must survive the data load that follows it.
  const [error, setError] = useState(null);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [referralsOpen, setReferralsOpen] = useState(false);
  const [networkShown, setNetworkShown] = useState(NETWORK_PREVIEW);
  const [payoutsShown, setPayoutsShown] = useState(PAYOUTS_PAGE_SIZE);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const scrollToRef = useRef(null);   // 'network' | 'payouts' | 'balance' after load
  const networkRef = useRef(null);
  const payoutsRef = useRef(null);
  const balanceRef = useRef(null);
  const confirmBtnRef = useRef(null);

  const isArtist = user?.role === 'artist' || user?.isArtist;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // ── Deep links and the Stripe return trip ─────────────────────────────────

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'referrals') scrollToRef.current = 'network';
    if (tab === 'payouts') scrollToRef.current = 'payouts';

    const stripeParam = params.get('stripe');
    if (!stripeParam) return;
    const cleanPath = `${window.location.pathname}${window.location.hash || ''}`;
    if (stripeParam === 'complete') {
      log('Returned from Stripe onboarding');
      scrollToRef.current = 'balance';
      feedback.success('Payout setup saved');
      window.history.replaceState({}, '', cleanPath);
    } else if (stripeParam === 'refresh') {
      logWarn('Returned from Stripe onboarding without completing it');
      setError({ source: 'stripe', message: 'Payout setup wasn’t finished. Pick up where you left off below.' });
      window.history.replaceState({}, '', cleanPath);
    }
    // Runs once, on arrival: the toast and the URL clean-up must not repeat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Data loading ──────────────────────────────────────────────────────────

  /**
   * 'full'      — all five endpoints (mount, manual refresh)
   * 'financial' — balance, Stripe status and payouts only (after a withdrawal)
   */
  const fetchAllData = useCallback(async (scope = 'full') => {
    if (!user?.userId) return;
    if (inFlightRef.current) {
      log('Fetch already in flight — ignoring duplicate request');
      return;
    }
    inFlightRef.current = true;

    const requests = [
      { key: 'summary',      url: '/v1/earnings/my-summary', apply: (d) => setSummary(d ?? null) },
      { key: 'stripeStatus', url: '/v1/stripe/status',       apply: (d) => setStripeStatus(d ?? null) },
      { key: 'payouts',      url: '/v1/stripe/payouts',      apply: (d) => setPayouts(Array.isArray(d) ? d : []) },
    ];
    if (scope === 'full') {
      requests.push(
        { key: 'referrals', url: '/v1/earnings/my-referrals', apply: (d) => setReferrals(Array.isArray(d) ? d : []) },
        { key: 'history',   url: `/v1/earnings/my-history?months=${HISTORY_MONTHS}`, apply: (d) => setHistory(Array.isArray(d) ? d : []) },
      );
    }
    log(`Loading earnings (scope: ${scope}, ${requests.length} endpoints)`);

    try {
      const results = await Promise.allSettled(
        requests.map((req) => apiCall({ url: req.url, useCache: false }))
      );
      if (!mountedRef.current) return;

      const failed = [];
      results.forEach((result, index) => {
        const { key, apply } = requests[index];
        if (result.status === 'fulfilled') {
          apply(result.value?.data);
          log(`✓ ${key} loaded`);
        } else {
          failed.push(key);
          logError(`✗ ${key} failed (status ${result.reason?.response?.status ?? 'n/a'})`, result.reason?.message || result.reason);
        }
      });

      if (failed.length === requests.length) {
        setError({ source: 'load', message: 'Couldn’t load your earnings. Try Refresh in a moment.' });
      } else {
        if (failed.length) logWarn(`Partial load — degraded sections: ${failed.join(', ')}`);
        setError((prev) => (prev?.source === 'load' ? null : prev));
      }
    } catch (err) {
      logError('Unexpected failure while loading earnings', err);
      if (mountedRef.current) setError({ source: 'load', message: 'Couldn’t load your earnings. Try Refresh in a moment.' });
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [user?.userId]);

  useEffect(() => {
    if (!user?.userId) {
      if (authLoaded) setLoading(false);
      return;
    }
    fetchAllData('full');
  }, [user?.userId, authLoaded, fetchAllData]);

  // After the first load, jump to the part a link asked for.
  useEffect(() => {
    if (loading || !scrollToRef.current) return;
    const target = { network: networkRef, payouts: payoutsRef, balance: balanceRef }[scrollToRef.current];
    scrollToRef.current = null;
    requestAnimationFrame(() => target?.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [loading]);

  const handleRefresh = () => {
    if (refreshing || inFlightRef.current) return;
    setRefreshing(true);
    fetchAllData('full');
  };

  // ── Stripe actions ────────────────────────────────────────────────────────

  const handleStartOnboarding = async () => {
    if (stripeLoading) return;
    setStripeLoading(true);
    log('Requesting Stripe onboarding link');
    try {
      const res = await apiCall({ url: '/v1/stripe/onboard', method: 'post' });
      const url = res?.data?.url;
      if (!url || !isSafeStripeUrl(url)) {
        logError('Onboarding link missing or not a Stripe URL', url);
        setError({ source: 'stripe', message: 'Couldn’t open payout setup. Please try again.' });
        return;
      }
      log('Onboarding link received — redirecting to Stripe');
      window.location.href = url;
    } catch (err) {
      logError('Stripe onboarding request failed', err?.response?.status, err?.message);
      setError({ source: 'stripe', message: 'Couldn’t open payout setup. Please try again.' });
    } finally {
      if (mountedRef.current) setStripeLoading(false);
    }
  };

  const handleRequestPayout = async () => {
    if (payoutLoading) return;
    setPayoutLoading(true);
    log('Requesting payout');
    try {
      const res = await apiCall({ url: '/v1/stripe/payout', method: 'post' });
      if (res?.data?.success) {
        log(`Payout requested for ${formatMoney(res.data.amount)}`);
        feedback.success(`Withdrawal of ${formatMoney(res.data.amount)} requested`);
        setConfirmOpen(false);
        fetchAllData('financial');
      } else {
        logWarn('Payout was not accepted by the server', res?.data);
        feedback.error(res?.data?.error || 'The withdrawal didn’t go through. Please try again.');
      }
    } catch (err) {
      const msg = err?.response?.data?.error || 'The withdrawal didn’t go through. Please try again.';
      logError('Payout request failed', err?.response?.status, msg);
      feedback.error(msg);
    } finally {
      if (mountedRef.current) setPayoutLoading(false);
    }
  };

  const handleOpenStripeDashboard = async () => {
    log('Requesting Stripe dashboard link');
    try {
      const res = await apiCall({ url: '/v1/stripe/dashboard-link', useCache: false });
      const url = res?.data?.url;
      if (!url || !isSafeStripeUrl(url)) {
        logError('Dashboard link missing or not a Stripe URL', url);
        feedback.error('Couldn’t open your Stripe dashboard.');
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      logError('Stripe dashboard link request failed', err?.response?.status, err?.message);
      feedback.error('Couldn’t open your Stripe dashboard.');
    }
  };

  // Brand new: share your invite link so you start earning from listening.
  const inviteCode = user?.referralCode;
  const handleShareInvite = async () => {
    if (!inviteCode) return;
    const link = `${SITE_URL}/join/${encodeURIComponent(inviteCode)}`;
    const text = 'Join me on Unis, where Harlem votes on its music.';
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Join me on Unis', text, url: link });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${link}`);
      feedback.success('Invite link copied');
    } catch (err) {
      if (err?.name === 'AbortError') return; // closed the share sheet
      feedback.info(`Your invite code: ${inviteCode}`);
    }
  };

  // ── Confirm sheet: Escape closes, focus lands on Confirm ─────────────────

  useEffect(() => {
    if (!confirmOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !payoutLoading) setConfirmOpen(false); };
    window.addEventListener('keydown', onKey);
    requestAnimationFrame(() => confirmBtnRef.current?.focus());
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmOpen, payoutLoading]);

  // ── Derived values ────────────────────────────────────────────────────────

  const payoutThreshold = useMemo(() => {
    const fromApi = toNumber(summary?.payoutThreshold, 0);
    return fromApi > 0 ? fromApi : DEFAULT_PAYOUT_THRESHOLD;
  }, [summary?.payoutThreshold]);

  const available = toNumber(summary?.currentBalance, 0);
  const toGo = Math.max(0, payoutThreshold - available);
  const hasAccount = !!stripeStatus?.hasAccount;
  const stripeReady = !!(stripeStatus?.onboardingComplete && stripeStatus?.payoutsEnabled);
  const overMinimum = available >= payoutThreshold;
  const canWithdraw = stripeReady && overMinimum;

  const lastClosed = summary?.lastClosedMonth || null;
  const lifetimeTotal = toNumber(summary?.totalEarnings?.lifetime, 0);
  const brandNew = !lastClosed && lifetimeTotal === 0 && available === 0;
  const hasPendingPayout = payouts.some((p) => payoutStatus(p.status).tone === 'wait');

  const steps = [
    { label: 'Earned', on: true },
    { label: 'Added monthly', on: !!lastClosed },
    { label: `Withdraw at ${formatMoney(payoutThreshold).replace('.00', '')}`, on: overMinimum },
    { label: 'Paid on the 1st', on: hasPendingPayout },
  ];

  // This month so far (plays, not money).
  const listening = summary?.listeningThisMonth || null;
  const networkPlays = toNumber(listening?.networkPlays, toNumber(summary?.referralViewsThisMonth, 0));
  const supporterPlays = toNumber(listening?.supporterPlays, 0);
  const thisMonth = monthName(listening?.month) || 'This month';
  const dailyPlayCap = toNumber(summary?.rates?.dailyPlayCap, DEFAULT_DAILY_PLAY_CAP);

  // Where it's come from (all time).
  const lvl = (n) => toNumber(summary?.referralEarnings?.[`level${n}`]?.lifetime, 0);
  const adjustments = toNumber(summary?.adjustments?.lifetime, 0);

  // Months, oldest → newest (left to right).
  const months = useMemo(() => history
    .slice()
    .sort((a, b) => String(a.month).localeCompare(String(b.month)))
    .slice(-HISTORY_MONTHS), [history]);
  const hasHistory = months.some((m) => toNumber(m.total, 0) !== 0);
  const maxMonth = Math.max(0, ...months.map((m) => toNumber(m.total, 0)));
  const bestMonth = months.reduce((best, m) => (
    m.closed !== false && toNumber(m.total, 0) > toNumber(best?.total, 0) ? m : best
  ), null);
  const openMonth = months.find((m) => m.closed === false);
  const chartLabel = hasHistory
    ? `Monthly earnings, ${monthName(months[0]?.month)} to ${monthName(months[months.length - 1]?.month)}.`
      + (bestMonth ? ` Best month ${monthName(bestMonth.month)}, ${formatMoney(bestMonth.total)}.` : '')
    : '';

  // ── Loading ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <Layout backgroundImage={backimage}>
        <div className="er">
          <UnisLoader label="Loading your earnings..." />
        </div>
      </Layout>
    );
  }

  // ── The balance card's action, by situation ──────────────────────────────

  let action;
  if (!hasAccount) {
    action = (
      <>
        <p className="er-balance__line">
          {brandNew
            ? <>Your first share arrives after your first full month. Set up payouts now so it&rsquo;s ready.</>
            : <>Connect your bank through Stripe so you can withdraw. It takes about 3 minutes.</>}
        </p>
        <button type="button" className="er-btn er-btn--solid" onClick={handleStartOnboarding} disabled={stripeLoading}>
          {stripeLoading ? 'Opening Stripe…' : <>Set up payouts <OutIcon /></>}
        </button>
      </>
    );
  } else if (!stripeReady) {
    action = (
      <>
        <p className="er-note er-note--wait">Stripe still needs a few details before it can pay you.</p>
        <button type="button" className="er-btn er-btn--solid" onClick={handleStartOnboarding} disabled={stripeLoading}>
          {stripeLoading ? 'Opening Stripe…' : <>Finish payout setup <OutIcon /></>}
        </button>
      </>
    );
  } else {
    action = (
      <>
        <p className="er-balance__line">
          {overMinimum
            ? <>You&rsquo;re over the {formatMoney(payoutThreshold)} minimum.</>
            : <><b>{formatMoney(toGo)} more</b> and you can withdraw. The minimum is {formatMoney(payoutThreshold)}; anything under it rolls over.</>}
        </p>
        <button
          type="button"
          className="er-btn er-btn--solid"
          onClick={() => setConfirmOpen(true)}
          disabled={!canWithdraw}
          aria-describedby={!canWithdraw ? 'er-why' : undefined}
        >
          {canWithdraw ? `Withdraw ${formatMoney(available)}` : 'Withdraw'}
        </button>
        {!canWithdraw && <span id="er-why" className="er-sr">Available once your balance reaches {formatMoney(payoutThreshold)}.</span>}
        <button type="button" className="er-link" onClick={handleOpenStripeDashboard}>
          Stripe dashboard <OutIcon /><span className="er-sr"> (opens in a new tab)</span>
        </button>
      </>
    );
  }

  return (
    <Layout backgroundImage={backimage}>
      <div className="er">
        <div className="er-head">
          <h1 className="er-title">Earnings</h1>
          <button
            type="button"
            className="er-refresh"
            onClick={handleRefresh}
            disabled={refreshing}
            aria-label={refreshing ? 'Refreshing earnings' : 'Refresh earnings'}
          >
            <RefreshIcon spinning={refreshing} />
            <span className="er-refresh__text">{refreshing ? 'Refreshing' : 'Refresh'}</span>
          </button>
        </div>

        {error && (
          <div className="er-note er-note--error" role="alert">
            <span>{error.message}</span>
            <button type="button" className="er-note__close" onClick={() => setError(null)} aria-label="Dismiss message">&times;</button>
          </div>
        )}

        <div className="er-grid">
          {/* ── Left: balance + this month ── */}
          <div className="er-col">
            <section className="er-card er-balance" aria-label="Balance" ref={balanceRef}>
              <p className="er-label">Available to withdraw</p>
              <p className="er-balance__amount">{formatMoney(available)}</p>
              <p className="er-balance__sub">
                {lastClosed
                  ? <>{monthName(lastClosed)}&rsquo;s share: {formatMoney(summary?.totalEarnings?.lastMonth)}</>
                  : 'Shares are added once a month, after each month closes'}
              </p>

              {action}

              {brandNew && inviteCode && (
                <button type="button" className="er-btn er-btn--outline" onClick={handleShareInvite}>
                  Share your invite link
                </button>
              )}

              <ol className="er-steps" aria-label="How you get paid">
                {steps.map((s) => (
                  <li key={s.label} className={s.on ? 'is-on' : ''}>
                    <span className="er-steps__bar" aria-hidden="true" />
                    <span className="er-steps__label">{s.label}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="er-card er-card--low er-month" aria-label={`${thisMonth} so far`}>
              <p className="er-label">{thisMonth} so far</p>
              <p className="er-month__plays">
                {networkPlays.toLocaleString('en-US')} <span>counted {networkPlays === 1 ? 'play' : 'plays'} in your network</span>
              </p>
              {isArtist && (
                <p className="er-month__fans"><b>{supporterPlays.toLocaleString('en-US')}</b> more from fans who support you</p>
              )}
              <p className="er-small">
                Money for {thisMonth === 'This month' ? 'this month' : thisMonth} is worked out after the month closes, usually in the second half of the next month.
                Plays count when someone is signed in, listening to someone else&rsquo;s song, up to {dailyPlayCap} a day.
              </p>
            </section>
          </div>

          {/* ── Right: sources + months ── */}
          <div className="er-col">
            <section aria-labelledby="er-src">
              <h2 className="er-h2" id="er-src">Where it&rsquo;s come from</h2>
              <div className="er-card er-card--low er-list">
                <button
                  type="button"
                  className="er-row er-row--button"
                  onClick={() => setReferralsOpen((v) => !v)}
                  aria-expanded={referralsOpen}
                  aria-controls="er-levels"
                >
                  <span className="er-dot er-dot--ref" aria-hidden="true" />
                  <span className="er-row__name">
                    Referrals <span className="er-row__meta">&middot; {plural(toNumber(summary?.referralCount, 0), 'person', 'people')} you invited</span>
                  </span>
                  <span className="er-row__amount">{formatMoney(summary?.referralEarnings?.lifetime)}</span>
                  <Chevron open={referralsOpen} />
                </button>
                {referralsOpen && (
                  <div className="er-levels" id="er-levels">
                    <div><span>Level 1, people you invited &middot; 10%</span><b>{formatMoney(lvl(1))}</b></div>
                    <div><span>Level 2, who they invited &middot; 5%</span><b>{formatMoney(lvl(2))}</b></div>
                    <div><span>Level 3 &middot; 2%</span><b>{formatMoney(lvl(3))}</b></div>
                  </div>
                )}
                {isArtist && (
                  <div className="er-row">
                    <span className="er-dot er-dot--fans" aria-hidden="true" />
                    <span className="er-row__name">
                      Supporters <span className="er-row__meta">&middot; {plural(toNumber(summary?.supporterCount, 0), 'fan')}</span>
                    </span>
                    <span className="er-row__amount">{formatMoney(summary?.supporterEarnings?.lifetime)}</span>
                  </div>
                )}
                {isArtist && (
                  <div className="er-row">
                    <span className="er-dot er-dot--plus" aria-hidden="true" />
                    <span className="er-row__name">Unis Plus</span>
                    <span className="er-row__amount">{formatMoney(summary?.plusEarnings?.lifetime)}</span>
                  </div>
                )}
                {adjustments !== 0 && (
                  <div className="er-row">
                    <span className="er-dot" aria-hidden="true" />
                    <span className="er-row__name">Adjustments</span>
                    <span className="er-row__amount">{formatMoney(adjustments)}</span>
                  </div>
                )}
                <div className="er-row er-row--total">
                  <span className="er-row__name">Earned so far</span>
                  <span className="er-row__amount">{formatMoney(lifetimeTotal)}</span>
                </div>
              </div>
            </section>

            <section aria-labelledby="er-hist">
              <h2 className="er-h2" id="er-hist">Last {HISTORY_MONTHS} months</h2>
              <div className="er-card er-card--low er-chart">
                {hasHistory ? (
                  <>
                    <div className="er-chart__bars" role="img" aria-label={chartLabel}>
                      {months.map((m) => {
                        const val = toNumber(m.total, 0);
                        const open = m.closed === false;
                        const height = open && val === 0 ? 28 : maxMonth > 0 ? Math.max(val > 0 ? 6 : 3, (val / maxMonth) * 100) : 3;
                        const best = bestMonth && m.month === bestMonth.month;
                        return (
                          <div
                            key={m.month}
                            className={`er-bar${open ? ' is-open' : ''}${best ? ' is-best' : ''}`}
                            style={{ height: `${height}%` }}
                            title={`${monthName(m.month)}: ${open ? 'not closed yet' : formatMoney(val)}`}
                          />
                        );
                      })}
                    </div>
                    <div className="er-chart__labels" aria-hidden="true">
                      {months.map((m) => (
                        <span key={m.month}>
                          <span className="er-chart__l">{monthName(m.month, 'letter')}</span>
                          <span className="er-chart__s">{monthName(m.month, 'short')}</span>
                        </span>
                      ))}
                    </div>
                    <p className="er-small">
                      {bestMonth && <>Best month: {monthName(bestMonth.month)}, {formatMoney(bestMonth.total)}. </>}
                      {openMonth && <>The outlined bar is {monthName(openMonth.month)}, still open.</>}
                    </p>
                  </>
                ) : (
                  <p className="er-empty">
                    No earnings yet. Your first share shows up here after your first month closes.
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>

        <div className="er-grid">
          {/* ── Your network ── */}
          <section aria-labelledby="er-net" ref={networkRef} className="er-anchor">
            <div className="er-h2row">
              <h2 className="er-h2" id="er-net">Your network <span className="er-h2__count">{referrals.length}</span></h2>
              {referrals.length > NETWORK_PREVIEW && networkShown <= NETWORK_PREVIEW && (
                <button type="button" className="er-link" onClick={() => setNetworkShown(NETWORK_PAGE_SIZE)}>See all</button>
              )}
            </div>
            {referrals.length > 0 ? (
              <>
                <ul className="er-card er-card--low er-people">
                  {referrals.slice(0, networkShown).map((ref, i) => (
                    <li key={ref.userId || i} className="er-person">
                      <img
                        src={buildUrl(ref.photoUrl) || backimage}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onError={(e) => { e.currentTarget.src = backimage; }}
                      />
                      <span className="er-person__text">
                        <span className="er-person__name">
                          {ref.username}
                          {ref.level && <span className="er-chip">L{ref.level}</span>}
                        </span>
                        <span className="er-person__sub">
                          {ref.leftUnis ? 'Left Unis' : `${plural(toNumber(ref.playsThisMonth, 0), 'play')} this month`}
                        </span>
                      </span>
                      <span className="er-person__amount">{formatMoney(ref.earnings)}</span>
                    </li>
                  ))}
                </ul>
                {networkShown > NETWORK_PREVIEW && referrals.length > networkShown && (
                  <button type="button" className="er-more" onClick={() => setNetworkShown((n) => n + NETWORK_PAGE_SIZE)}>
                    Show more ({referrals.length - networkShown} left)
                  </button>
                )}
              </>
            ) : (
              <p className="er-card er-card--low er-empty">
                Nobody yet. Share your invite code: every month, part of the Community Share from each person you bring, and the people they bring, comes to you.
              </p>
            )}
          </section>

          {/* ── Payouts ── */}
          <section aria-labelledby="er-pay" ref={payoutsRef} className="er-anchor">
            <h2 className="er-h2" id="er-pay">Payouts</h2>
            {payouts.length > 0 ? (
              <>
                <ul className="er-card er-card--low er-payouts">
                  {payouts.slice(0, payoutsShown).map((p, i) => {
                    const st = payoutStatus(p.status);
                    return (
                      <li key={p.payoutId || i} className="er-payout">
                        <span className="er-payout__text">
                          <span className="er-payout__amount">{formatMoney(p.amount)}</span>
                          <span className="er-payout__date">{formatDate(p.createdAt)}</span>
                        </span>
                        <span className={`er-pill er-pill--${st.tone}`}>{st.label}</span>
                      </li>
                    );
                  })}
                </ul>
                {payouts.length > payoutsShown && (
                  <button type="button" className="er-more" onClick={() => setPayoutsShown((n) => n + PAYOUTS_PAGE_SIZE)}>
                    Show more ({payouts.length - payoutsShown} left)
                  </button>
                )}
              </>
            ) : (
              <p className="er-card er-card--low er-empty">
                No payouts yet. Each withdrawal shows up here with its status, from requested to paid.
              </p>
            )}

            <details className="er-card er-card--low er-how">
              <summary>How it&rsquo;s worked out <Chevron open={false} /></summary>
              <div className="er-how__body">
                <p>
                  Each month Unis adds up what it kept (ad income, other income, and what&rsquo;s left of its fees on song sales
                  and support after card costs) and shares it with the community by listening. From each listener&rsquo;s slice:
                  15% to the artist they support, 10% / 5% / 2% to the three people above them in the invite chain, and the
                  rest stays with Unis. Your place in the chain is permanent.
                </p>
                <p>
                  Unis Plus: half of each member&rsquo;s fee ($2.50 of $4.99) goes to the artist they support. Of the rest after
                  Stripe&rsquo;s fees, half goes to the artists they played, by plays, and half joins the Community Share.
                </p>
                <p>
                  You don&rsquo;t earn from your own listening or from seeing ads. Minimum withdrawal {formatMoney(payoutThreshold)};
                  anything under it rolls over. Stripe pays your bank on the 1st of each month, and Unis covers the payout fee.
                  Unis files 1099 tax forms through Stripe when US tax law requires it.
                </p>
              </div>
            </details>
          </section>
        </div>
      </div>

      {/* ── Confirm a withdrawal ── */}
      {confirmOpen && createPortal(
        <div className="er-sheet" role="presentation" onClick={() => !payoutLoading && setConfirmOpen(false)}>
          <div
            className="er-sheet__panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="er-confirm-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="er-confirm-title" className="er-sheet__title">Withdraw {formatMoney(available)}?</h2>
            <dl className="er-sheet__rows">
              <div><dt>Amount</dt><dd>{formatMoney(available)}</dd></div>
              <div><dt>Payout fee</dt><dd className="is-ok">Covered by Unis</dd></div>
              <div className="is-total"><dt>You receive</dt><dd>{formatMoney(available)}</dd></div>
              <div><dt>Arrives</dt><dd>Stripe pays on {nextFirst()}</dd></div>
            </dl>
            <button
              ref={confirmBtnRef}
              type="button"
              className="er-btn er-btn--solid"
              onClick={handleRequestPayout}
              disabled={payoutLoading}
            >
              {payoutLoading ? 'Requesting…' : 'Confirm withdrawal'}
            </button>
            <button type="button" className="er-btn er-btn--ghost" onClick={() => setConfirmOpen(false)} disabled={payoutLoading}>
              Cancel
            </button>
          </div>
        </div>,
        document.body,
      )}
    </Layout>
  );
};

export default Earnings;

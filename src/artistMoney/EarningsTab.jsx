// src/artistMoney/EarningsTab.jsx
// The artist dashboard's Earnings tab (Dec 2026 craft pass, canvas "Unis
// artist dashboard craft pass", page "Drop 5 · Earnings, Profile, Settings").
//
// Two kinds of money, drawn as one picture (MoneyFlow):
//   • Song sales and tips are paid to the artist's own Stripe account.
//   • Supporters, Unis Plus and invites are added to the Unis balance once a
//     month, after the month closes. It can be withdrawn at the minimum.
// Stripe pays the bank on the 1st either way.
//
// This month is plays, never a guessed dollar amount. A withdrawal is always
// the whole balance: that's what POST /v1/stripe/payout sends.
//
// Colour: the picture wears the featured song's cover, the rest the theme.
// A team member sees the same numbers without payouts, bank or invite code.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Clock, Copy, ExternalLink, Heart, Landmark, Lock, Megaphone, Plus, RefreshCw, Share2, SlidersHorizontal, SquareCheckBig, X } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { useFeedback, errorMessage } from '../context/FeedbackContext';
import useArtworkPalette from '../hooks/useArtworkPalette';
import VerificationGate from '../verificationGate';
import { joinLink } from '../utils/referralLink';
import { fmt, plural, rgb, useThemeColours, useWidth } from '../artistFans/fansUtils';
import MoneyFlow from './MoneyFlow';
import { isStripeUrl, longDate, money, monthAfter, monthName, nextPayday, num, payoutState, ribbonColours, shortMoney } from './moneyUtils';
import '../artistFans/artistFans.scss';
import './artistMoney.scss';

const HISTORY_MONTHS = 12;
const PAYOUTS_SHOWN = 3;

// ── What the top card says, by situation ───────────────────────────────────
function words({ made, balance, minimum, waiting, sent, sales, stripe, phoneVerified, readOnly, artistName }) {
  const enough = balance >= minimum && balance > 0;
  const title = made > 0 ? `You’ve made ${money(made)}.` : 'Your first dollar is close.';

  let sub = 'It adds up from here.';
  if (!(made > 0)) sub = 'Four ways it can come in.';
  else if (enough && stripe === 'on') sub = `${money(balance)} is ready for you.`;
  else if (stripe === 'off' || stripe === 'unfinished') sub = 'Now give it somewhere to go.';
  else if (waiting > 0) sub = `${money(waiting)} is on its way to your bank.`;
  else if (sent > 0) sub = `${money(sent)} has already gone to your bank.`;
  else if (sales > 0) sub = `${money(sales)} went straight to your bank.`;

  let head = `${money(minimum - balance)} more and you can withdraw.`;
  let text = `Anything under ${shortMoney(minimum)} rolls over to the next month.`;
  if (readOnly) {
    return {
      title: made > 0 ? `${artistName} has made ${money(made)}.` : 'The first dollar is close.',
      sub: made > 0 ? `${money(balance)} is in the balance.` : 'Four ways it can come in.',
      head: 'Payouts stay with the artist.',
      text: `Only ${artistName} can withdraw or change where the money goes.`,
      enough,
    };
  }
  if (!phoneVerified) {
    head = made > 0 ? 'Verify your phone first.' : 'Set up once, get paid every month.';
    text = made > 0
      ? 'Your monthly share can’t reach you until it’s verified. It takes a minute.'
      : 'Verify your phone and add your bank now, so your first share lands on time.';
  } else if (stripe === 'off') {
    head = made > 0 ? 'Add your bank.' : 'Set up once, get paid every month.';
    text = made > 0
      ? 'Stripe handles it, and it takes about 3 minutes. You’ll need it for song sales too.'
      : 'Add your bank now, so your first share lands on time.';
  } else if (stripe === 'unfinished') {
    head = 'Stripe needs a few more details.';
    text = 'Finish them and your money can go to your bank.';
  } else if (stripe === 'unknown') {
    head = 'Couldn’t check your payouts.';
    text = 'Your money is safe. Try again in a moment.';
  } else if (enough) {
    head = 'It’s yours. Take it out.';
    text = `It leaves Unis today and Stripe sends it to your bank on ${nextPayday()}.`;
  }
  return { title, sub, head, text, enough };
}

// ── The top card ───────────────────────────────────────────────────────────
const Hero = ({ summary, sales, payouts, stripeStatus, phoneVerified, onVerifyPhone, onChanged, cover, theme, readOnly, artistName, openStripe }) => {
  const feedback = useFeedback();
  const [ref, width] = useWidth();
  const [busy, setBusy] = useState(null); // 'bank' | 'withdraw'
  const palette = useArtworkPalette(cover);
  const colours = useMemo(() => ribbonColours(palette.ready ? palette.glow : theme.p), [palette, theme.p]);

  const balance = num(summary.currentBalance);
  const minimum = num(summary.payoutThreshold) || 50;
  const direct = (num(sales?.netCents) + num(sales?.tipsNetCents)) / 100;
  const made = num(summary.totalEarnings?.lifetime ?? (num(summary.referralEarnings?.lifetime) + num(summary.supporterEarnings?.lifetime) + num(summary.plusEarnings?.lifetime))) + direct;
  const waiting = payouts.filter((p) => payoutState(p.status) === 'waiting').reduce((n, p) => n + num(p.amount), 0);
  const sent = payouts.filter((p) => payoutState(p.status) === 'sent').reduce((n, p) => n + num(p.amount), 0);

  let stripe = 'unknown';
  if (stripeStatus) {
    if (stripeStatus.onboardingComplete && stripeStatus.payoutsEnabled) stripe = 'on';
    else stripe = stripeStatus.hasAccount ? 'unfinished' : 'off';
  }
  const on = stripe === 'on';
  const say = words({ made, balance, minimum, waiting, sent, sales: direct, stripe, phoneVerified, readOnly, artistName });

  const started = made > 0;
  const me = readOnly ? 'them' : 'you';
  const copies = num(sales?.copies);
  const tips = num(sales?.tips);
  const sources = useMemo(() => [
    { key: 'supporters', label: 'Supporters', amount: num(summary.supporterEarnings?.lifetime), note: num(summary.supporterCount) > 0 ? `${plural(summary.supporterCount, 'person', 'people')} ${num(summary.supporterCount) === 1 ? 'backs' : 'back'} ${me}` : '15% of their share' },
    { key: 'plus', label: 'Unis Plus', amount: num(summary.plusEarnings?.lifetime), note: num(summary.plusEarnings?.lifetime) > 0 ? `members who back ${me}` : '$2.50 a month each' },
    { key: 'invites', label: readOnly ? 'People they invited' : 'People you invited', amount: num(summary.referralEarnings?.lifetime), note: num(summary.referralCount) > 0 ? plural(summary.referralCount, 'person', 'people') : '10% of their share' },
  ], [summary, me, readOnly]);
  const direction = useMemo(() => ({
    label: tips > 0 ? 'Sales and tips' : 'Song sales',
    amount: direct,
    note: direct > 0 ? `${[copies > 0 && plural(copies, 'copy', 'copies'), tips > 0 && plural(tips, 'tip')].filter(Boolean).join(', ')}, straight to ${readOnly ? 'their' : 'your'} bank` : `${readOnly ? 'they keep' : 'you keep'} 90%`,
  }), [direct, copies, tips, readOnly]);

  const addBank = async () => {
    if (busy) return;
    setBusy('bank');
    try {
      const res = await apiCall({ url: '/v1/stripe/onboard', method: 'post' });
      if (!isStripeUrl(res.data?.url)) throw new Error('No Stripe link came back');
      window.location.href = res.data.url;
    } catch (err) {
      console.error('Stripe setup failed:', err);
      feedback.error('Couldn’t open Stripe. Try again in a moment.');
      setBusy(null);
    }
  };

  const withdraw = async () => {
    if (busy) return;
    const ok = await feedback.confirm({
      title: `Withdraw ${money(balance)}?`,
      message: `That’s your whole balance. Unis covers the payout fee, and Stripe sends it to your bank on ${nextPayday()}.`,
      confirmLabel: `Withdraw ${money(balance)}`,
      cancelLabel: 'Not now',
    });
    if (!ok) return;
    setBusy('withdraw');
    try {
      const res = await apiCall({ url: '/v1/stripe/payout', method: 'post' });
      if (!res.data?.success) {
        feedback.error(res.data?.error || 'That withdrawal didn’t go through. Try again.');
        return;
      }
      feedback.success(`${money(res.data.amount ?? balance)} is on its way. Stripe pays your bank on ${nextPayday()}.`);
      onChanged();
    } catch (err) {
      console.error('Withdrawal failed:', err);
      feedback.error(errorMessage(err, 'That withdrawal didn’t go through. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const bankButton = (stripe === 'off' || stripe === 'unfinished') && (
    <button type="button" className={`artist-btn ${phoneVerified || !started ? 'artist-btn--primary' : 'artist-btn--ghost'}`} onClick={addBank} disabled={busy === 'bank'}>
      <Landmark size={18} aria-hidden="true" /> {busy === 'bank' ? 'Opening Stripe…' : stripe === 'off' ? 'Add your bank' : 'Finish setup'}
    </button>
  );

  return (
    <section
      ref={ref}
      className={`ae-hero ${width > 0 && width < 620 ? 'is-narrow' : ''}`}
      style={palette.ready ? { '--af-glow': palette.glow, '--af-a1': `color-mix(in oklab, ${palette.rest1}, ${palette.rest2} 50%)`, '--af-a2': palette.rest2 } : undefined}
      aria-labelledby="ae-h"
    >
      <div className="ae-hero__head">
        <div>
          <h2 className="af-h1" id="ae-h">{say.title}</h2>
          <p>{say.sub}</p>
        </div>
        {!readOnly && stripe !== 'unknown' && (
          <span className="ae-pill">{on ? <Check size={15} strokeWidth={2.6} aria-hidden="true" /> : <Lock size={14} strokeWidth={2.4} aria-hidden="true" />}{on ? 'Payouts are on' : 'Payouts are off'}</span>
        )}
      </div>

      {width > 0 && (
        <MoneyFlow
          width={width}
          sources={sources}
          sales={direction}
          balance={{ amount: balance, note: say.enough ? 'ready' : `of ${shortMoney(minimum)}` }}
          minimum={minimum}
          bank={readOnly || on || stripe === 'unknown'
            ? { on: true, title: readOnly ? 'Their bank' : 'Your bank', note: `Paid on ${nextPayday()}` }
            : { on: false, title: 'No bank yet', note: 'Add it to get paid' }}
          colours={colours}
        />
      )}

      <div className="ae-hero__foot">
        <div><strong>{say.head}</strong><p>{say.text}</p></div>
        {readOnly ? <Lock size={22} aria-hidden="true" /> : (
          <div className="ae-hero__acts">
            {!phoneVerified && (
              <button type="button" className={`artist-btn ${started ? 'artist-btn--primary' : 'artist-btn--ghost'}`} onClick={onVerifyPhone}>Verify your phone</button>
            )}
            {bankButton}
            {on && <button type="button" className="artist-btn artist-btn--ghost" onClick={openStripe}><ExternalLink size={17} aria-hidden="true" /> Open Stripe</button>}
            {on && phoneVerified && (
              <button type="button" className={`artist-btn ${say.enough ? 'artist-btn--primary' : 'artist-btn--ghost'}`} disabled={!say.enough || busy === 'withdraw'} onClick={withdraw}>
                {busy === 'withdraw' ? 'Sending…' : say.enough ? `Withdraw ${money(balance)}` : 'Withdraw'}
              </button>
            )}
            {stripe === 'unknown' && <button type="button" className="artist-btn artist-btn--ghost" onClick={onChanged}><RefreshCw size={16} aria-hidden="true" /> Try again</button>}
          </div>
        )}
      </div>
    </section>
  );
};

// ── This month, in plays ───────────────────────────────────────────────────
const SoFar = ({ summary, me }) => {
  const l = summary.listeningThisMonth || {};
  const fans = num(l.supporterPlays);
  const invited = num(l.networkPlays ?? summary.referralViewsThisMonth);
  const total = fans + invited;
  return (
    <section className="af-panel ae-card" aria-labelledby="ae-now-h">
      <div className="af-panel__head"><h3 id="ae-now-h">{monthName(l.month) || 'This month'} so far</h3></div>
      <p className="ae-big"><b>{fmt(total)}</b>{total === 1 ? 'play' : 'plays'} that will pay {me}</p>
      {[['From your supporters', fans], ['From people you invited', invited]].map(([name, n]) => (
        <div className="ae-bar" key={name}>
          <span>{name}</span><b>{fmt(n)}</b>
          <i aria-hidden="true"><u style={{ width: total ? `${(n / total) * 100}%` : 0 }} /></i>
        </div>
      ))}
    </section>
  );
};

// ── Month by month ─────────────────────────────────────────────────────────
const Months = ({ months }) => {
  const total = (m) => Math.max(num(m.total), 0);
  const best = Math.max(...months.map(total), 0);
  const last = [...months].reverse().find((m) => m.closed && total(m) > 0);
  const open = months.filter((m) => m.closed === false && !total(m)).slice(-2);
  const [picked, setPicked] = useState(null);
  const shown = picked || last?.month;
  return (
    <section className="af-panel ae-card" aria-labelledby="ae-mo-h">
      <div className="af-panel__head"><h3 id="ae-mo-h">Month by month</h3><span>Sales not included</span></div>
      {best > 0 ? (
        <ol className="ae-months">
          {months.map((m) => {
            const isOpen = open.includes(m);
            const v = total(m);
            return (
              <li key={m.month} className={`${isOpen ? 'is-open' : v ? '' : 'is-zero'} ${m.month === shown ? 'is-on' : ''}`} onMouseEnter={() => v > 0 && setPicked(m.month)} onMouseLeave={() => setPicked(null)}>
                <span className="sr-only">{monthName(m.month)}: {isOpen ? 'not added yet' : money(v)}</span>
                {m.month === shown && <b aria-hidden="true">{money(v)}</b>}
                <i aria-hidden="true" style={isOpen ? undefined : { height: Math.max((v / best) * 118, 3) }} />
                <span aria-hidden="true">{monthName(m.month, 'letter')}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="ae-note">Your first month shows up here once it closes.</p>
      )}
      {best > 0 && open.length > 0 && (
        <p className="ae-note">
          {open.length === 1
            ? `${monthName(open[0].month)} is added once the month closes, usually in the second half of ${monthAfter(open[0].month)}.`
            : `${open.map((m) => monthName(m.month)).join(' and ')} are added once each month closes, usually in the second half of the next one.`}
        </p>
      )}
    </section>
  );
};

// ── How each one pays ──────────────────────────────────────────────────────
const HowItPays = ({ summary, sales }) => {
  const closed = summary.lastClosedMonth;
  const month = (v) => (closed ? money(v) : null);
  const adjustments = num(summary.adjustments?.lifetime);
  const rows = [
    { icon: <Heart size={20} />, name: 'Supporters', text: 'You get 15% of each supporter’s share of the monthly pot.', amount: month(summary.supporterEarnings?.lastMonth) },
    { icon: <Plus size={20} />, name: 'Unis Plus', text: '$2.50 a month from every Plus member who backs you, and more when members play your songs.', amount: month(summary.plusEarnings?.lastMonth) },
    { icon: <Megaphone size={20} />, name: 'People you invited', text: '10% of their share, 5% from the people they invite, 2% from the next.', amount: month(summary.referralEarnings?.lastMonth) },
    { icon: <SquareCheckBig size={20} />, name: num(sales?.tips) > 0 ? 'Song sales and tips' : 'Song sales', text: 'You keep 90%. On small sales the fee is only the card fee and 1¢.', amount: closed && sales?.month === closed ? money(num(sales.monthNetCents) / 100) : null },
  ];
  if (adjustments) rows.push({ icon: <SlidersHorizontal size={20} />, name: 'Adjustments', text: 'Corrections Unis made to your balance, all time.', amount: money(adjustments) });
  return (
    <section className="af-panel ae-card" aria-labelledby="ae-how-h">
      <div className="af-panel__head"><h3 id="ae-how-h">How each one pays</h3>{closed && <span>{monthName(closed)}</span>}</div>
      <ul className="ae-rows">
        {rows.map(({ icon, name, text, amount }) => (
          <li key={name}>
            <span className="ae-ico" aria-hidden="true">{icon}</span>
            <div><strong>{name}</strong><p>{text}</p></div>
            {amount && <b>{amount}</b>}
          </li>
        ))}
      </ul>
    </section>
  );
};

// ── The invite code ────────────────────────────────────────────────────────
// Shared with the listener page (listener/ListenerInvite).
export const Invite = ({ code, joined, points = 'points on your score' }) => {
  const feedback = useFeedback();
  const copy = async (text, done) => {
    try {
      await navigator.clipboard.writeText(text);
      feedback.success(done);
    } catch {
      feedback.info(`Your code: ${code}`);
    }
  };
  const share = async () => {
    const url = joinLink(code);
    const text = 'Join me on Unis, where Harlem votes on its music.';
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join me on Unis', text, url });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return; // they closed the share sheet
      }
    }
    copy(`${text} ${url}`, 'Invite link copied');
  };
  return (
    <section className="af-panel ae-card ae-invite" aria-labelledby="ae-inv-h">
      <div>
        <h3 id="ae-inv-h">Bring your people.</h3>
        <p>When someone joins with your code, you earn 10% of their share every month, and {points}.</p>
      </div>
      <div className="ae-invite__code">
        <b>{code || 'Not ready yet'}</b>
        <button type="button" className="artist-btn artist-btn--ghost" disabled={!code} onClick={() => copy(code, 'Code copied')}><Copy size={17} aria-hidden="true" /> Copy</button>
      </div>
      <div className="ae-invite__acts">
        <button type="button" className="artist-btn artist-btn--primary" disabled={!code} onClick={share}><Share2 size={18} aria-hidden="true" /> Share your invite</button>
        {joined > 0 && <Link to="/earnings?tab=referrals" className="ae-link">{fmt(joined)} joined <ChevronRight size={15} aria-hidden="true" /></Link>}
      </div>
    </section>
  );
};

// ── Withdrawals ────────────────────────────────────────────────────────────
const PAYOUT_LOOK = {
  sent: { icon: Check, text: 'Balance withdrawal' },
  waiting: { icon: Clock, text: 'On its way' },
  failed: { icon: X, text: 'Didn’t go through' },
};

const Sent = ({ payouts, paidOut, openStripe, stripeOn }) => (
  <section className="af-panel ae-card" aria-labelledby="ae-sent-h">
    <div className="af-panel__head"><h3 id="ae-sent-h">Sent to your bank</h3>{paidOut > 0 && <span>{money(paidOut)} so far</span>}</div>
    {payouts.length > 0 ? (
      <ul className="ae-rows">
        {payouts.slice(0, PAYOUTS_SHOWN).map((p, i) => {
          const state = payoutState(p.status);
          const { icon: Icon, text } = PAYOUT_LOOK[state];
          return (
            <li key={p.payoutId || i}>
              <span className={`ae-ico is-${state}`} aria-hidden="true"><Icon size={20} strokeWidth={2.4} /></span>
              <div><strong>{longDate(p.createdAt)}</strong><p>{text}</p></div>
              <b>{money(p.amount)}</b>
            </li>
          );
        })}
      </ul>
    ) : (
      <p className="ae-note">Nothing yet. Each withdrawal shows up here.</p>
    )}
    {(stripeOn || payouts.length > PAYOUTS_SHOWN) && (
      <div className="ae-sent__more">
        {payouts.length > PAYOUTS_SHOWN && <Link to="/earnings?tab=payouts" className="ae-link">All {payouts.length} withdrawals <ChevronRight size={15} aria-hidden="true" /></Link>}
        {stripeOn && <p>Sales payouts are listed in Stripe.</p>}
        {stripeOn && <button type="button" className="ae-link" onClick={openStripe}>Open Stripe <ChevronRight size={15} aria-hidden="true" /></button>}
      </div>
    )}
  </section>
);

// ── The tab ────────────────────────────────────────────────────────────────
const EarningsTab = ({
  artistId, artistName, summary, loaded, stripeStatus, payouts, phoneVerified, onVerifyPhone,
  referralCode, featuredCover, readOnly = false, onChanged,
}) => {
  const feedback = useFeedback();
  const theme = useThemeColours();
  const [sales, setSales] = useState(undefined); // undefined = loading, null = failed
  const [months, setMonths] = useState([]);
  const closed = summary?.lastClosedMonth || '';

  useEffect(() => {
    if (!loaded) return undefined;
    let stale = false;
    apiCall({ url: `/v1/artist-analytics/artist/${artistId}/sales-total${closed ? `?month=${closed}` : ''}`, method: 'get', useCache: false })
      .then((res) => { if (!stale) setSales(res.data || null); })
      .catch((err) => { console.error('Sales total failed:', err); if (!stale) setSales(null); });
    return () => { stale = true; };
  }, [artistId, loaded, closed]);

  // The month history answers for the signed-in person, so a team member
  // would get their own: only the artist asks for it.
  useEffect(() => {
    if (readOnly) return undefined;
    let stale = false;
    apiCall({ url: `/v1/earnings/my-history?months=${HISTORY_MONTHS}`, method: 'get', useCache: false })
      .then((res) => { if (!stale) setMonths((Array.isArray(res.data) ? res.data : []).slice().sort((a, b) => String(a.month).localeCompare(String(b.month)))); })
      .catch((err) => console.error('Earnings history failed:', err));
    return () => { stale = true; };
  }, [readOnly, artistId, closed]);

  const openStripe = useCallback(async () => {
    try {
      const res = await apiCall({ url: '/v1/stripe/dashboard-link', method: 'get', useCache: false });
      if (!isStripeUrl(res.data?.url)) throw new Error('No Stripe link came back');
      window.open(res.data.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error('Stripe dashboard failed:', err);
      feedback.error('Couldn’t open Stripe. Try again in a moment.');
    }
  }, [feedback]);

  if (!summary || sales === undefined) {
    const failed = loaded && !summary;
    return (
      <div className="af ae">
        <section className="ae-hero is-waiting" aria-busy={!failed}>
          <div className="ae-hero__head"><div>
            <h2 className="af-h1">{failed ? 'Couldn’t load your earnings.' : 'Adding it up…'}</h2>
            {failed && <p>Your money is safe. This is only the page.</p>}
          </div></div>
          {failed && <div className="ae-hero__foot"><button type="button" className="artist-btn artist-btn--primary" onClick={onChanged}><RefreshCw size={16} aria-hidden="true" /> Try again</button></div>}
        </section>
      </div>
    );
  }

  const list = Array.isArray(payouts) ? payouts : [];
  const paidOut = list.filter((p) => payoutState(p.status) === 'sent').reduce((n, p) => n + num(p.amount), 0);
  const stripeOn = Boolean(stripeStatus?.onboardingComplete && stripeStatus?.payoutsEnabled);

  return (
    <div className="af ae" style={{ '--af-lit': rgb(theme.lit) }}>
      <Hero
        summary={summary} sales={sales} payouts={list} stripeStatus={stripeStatus} phoneVerified={phoneVerified}
        onVerifyPhone={onVerifyPhone} onChanged={onChanged} cover={featuredCover} theme={theme}
        readOnly={readOnly} artistName={artistName} openStripe={openStripe}
      />
      {sales === null && <p className="ae-note" role="status">Couldn’t load your song sales, so they’re missing from the total above.</p>}
      <div className={readOnly ? '' : 'ae-pair ae-pair--now'}>
        <SoFar summary={summary} me={readOnly ? 'them' : 'you'} />
        {!readOnly && <Months months={months} />}
      </div>
      <HowItPays summary={summary} sales={sales} />
      {!readOnly && (
        <div className="ae-pair">
          <VerificationGate title="Verify your phone to invite people">
            <Invite code={referralCode} joined={num(summary.referralCount)} />
          </VerificationGate>
          <Sent payouts={list} paidOut={paidOut} openStripe={openStripe} stripeOn={stripeOn} />
        </div>
      )}
    </div>
  );
};

export default EarningsTab;

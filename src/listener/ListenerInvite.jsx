// src/listener/ListenerInvite.jsx
// Invite on the listener's own page: who came with you, who they brought, your
// code, and what it has made you. The full money page is /earnings.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import VerificationGate from '../verificationGate';
import { Invite } from '../artistMoney/EarningsTab';
import { money, monthAfter, num, ribbonColours, shortMoney } from '../artistMoney/moneyUtils';
import { fmt, plural, useThemeColours, useWidth } from '../artistFans/fansUtils';
import Face from './Face';
import InviteTree from './InviteTree';

const LISTED = 4;
const POINTS = 5; // a listener's points per invite (ScoreUpdateService)

const ListenerInvite = ({ me, code }) => {
  const theme = useThemeColours();
  const [ref, width] = useWidth();
  const [summary, setSummary] = useState(undefined); // undefined = loading, null = failed
  const [people, setPeople] = useState([]);

  const load = useCallback(async () => {
    setSummary(undefined);
    const get = (url) => apiCall({ method: 'get', url, useCache: false }).then((r) => r.data);
    const [s, p] = await Promise.allSettled([get('/v1/earnings/my-summary'), get('/v1/earnings/my-referrals')]);
    if (s.status === 'rejected') console.error('[Listener] earnings failed:', s.reason);
    if (p.status === 'rejected') console.error('[Listener] invites failed:', p.reason);
    setPeople(p.status === 'fulfilled' && Array.isArray(p.value) ? p.value : []);
    setSummary(s.status === 'fulfilled' ? s.value || null : null);
  }, []);
  useEffect(() => { load(); }, [load]);

  const network = summary?.listeningThisMonth;
  const counts = useMemo(() => [1, 2, 3].map((l) => num(network?.[`level${l}`]?.people)), [network]);
  const colours = useMemo(() => {
    const c = ribbonColours(theme.p);
    return [c.plus, c.supporters, c.invites, c.sales];
  }, [theme.p]);
  const [joined, second, third] = counts;
  const later = second + third;
  const minimum = num(summary?.payoutThreshold) || 50;

  return (
    <div className="af">
      <section ref={ref} className={`lx-hero lx-invite ${joined ? 'has-tree' : ''}`} aria-labelledby="lx-inv-h" aria-busy={summary === undefined}>
        <div className="lx-invite__say">
          {summary && !joined && <Face src={me.photo} name={me.name} className="lx-invite__me" />}
          <div>
            <h2 id="lx-inv-h" className="af-h1">
              {summary === undefined ? 'Finding your people…' : !summary ? 'Your invites didn’t load.' : joined ? `${plural(joined, 'person', 'people')} came with you.` : 'Who’s coming with you?'}
            </h2>
            {summary && <p className="lx-it">{!joined ? 'It starts with one friend.' : later ? `They brought ${fmt(later)} more.` : 'Now they can bring theirs.'}</p>}
            {summary === null && <button type="button" className="artist-btn artist-btn--primary" onClick={load}><RefreshCw size={16} aria-hidden="true" /> Try again</button>}
          </div>
        </div>
        {joined > 0 && width > 0 && <InviteTree width={width} me={me} people={people} counts={counts} colours={colours} />}
        {joined > 0 && <p className="lx-invite__foot">You earn a part of everyone’s monthly share, for as long as they listen.</p>}
      </section>

      <div className="ae-pair">
        <VerificationGate title="Verify your phone to invite people">
          <Invite code={code} joined={0} points={`${POINTS} points today`} />
        </VerificationGate>
        {summary && (
          <section className="af-panel ae-card is-right" aria-labelledby="lx-made-h">
            <div className="af-panel__head"><h3 id="lx-made-h">What it’s made you</h3><Link to="/earnings" className="ae-link">Earnings <ChevronRight size={15} aria-hidden="true" /></Link></div>
            <p className="ae-big"><b>{money(summary.referralEarnings?.lifetime)}</b>so far, and {plural(joined * POINTS, 'point')}</p>
            <i className="lx-track" aria-hidden="true"><u style={{ width: `${Math.min(100, (num(summary.currentBalance) / minimum) * 100)}%` }} /></i>
            <p className="ae-note">
              {num(summary.currentBalance) >= minimum
                ? `You have ${money(summary.currentBalance)} ready to withdraw.`
                : `You can withdraw at ${shortMoney(minimum)}. This month is added in the second half of ${monthAfter(network?.month)}.`}
            </p>
          </section>
        )}
      </div>

      {people.length > 0 && (
        <section className="af-panel ae-card is-top" aria-labelledby="lx-who-h">
          <div className="af-panel__head"><h3 id="lx-who-h">Who came with you</h3>{people.length > LISTED && <Link to="/earnings?tab=referrals" className="ae-link">All {fmt(people.length)} <ChevronRight size={15} aria-hidden="true" /></Link>}</div>
          <ul className="ae-rows">
            {people.slice(0, LISTED).map((p) => (
              <li key={p.userId}>
                <Face src={p.photoUrl} name={p.username} />
                <div><strong>{p.leftUnis ? 'Left Unis' : p.username}</strong><p>{num(p.playsThisMonth) ? `${plural(p.playsThisMonth, 'play')} this month` : 'No plays yet this month'}</p></div>
                <b>{money(p.earnings)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default ListenerInvite;

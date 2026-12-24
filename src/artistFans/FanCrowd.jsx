// src/artistFans/FanCrowd.jsx
// The artist's supporters as a crowd, seen from the stage. The one who plays
// them most sits front row, center; the newest fill the seats around them and
// are ringed. Tapping a face opens their card; See all lists everyone by name.
//
// GET /v1/artist-analytics/artist/{id}/supporters (newest 200, artist only)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { Megaphone, RefreshCw, X } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { useFeedback } from '../context/FeedbackContext';
import useModalA11y from '../hooks/useModalA11y';
import buildUrl from '../utils/buildUrl';
import { BroadcastComposer } from '../SupporterSection';
import { fmt, plural, sinceText, useWidth } from './fansUtils';

// Front row to back row. n seats, d size, y height on stage, c how far the
// row's ends curve toward the stage, dim how far back in the dark it is.
const WIDE = {
  w: 1028, top: 118, topY: 396, height: 590, clear: 176,
  rows: [
    { n: 7, d: 66, gap: 22, y: 392, c: 34, dim: 1 },
    { n: 12, d: 52, gap: 20, y: 302, c: 40, dim: 0.86 },
    { n: 17, d: 40, gap: 14, y: 228, c: 40, dim: 0.66 },
    { n: 25, d: 28, gap: 10, y: 168, c: 34, dim: 0.46 },
  ],
};
const PHONE = {
  w: 358, top: 96, topY: 326, height: 560, clear: 150,
  rows: [
    { n: 5, d: 46, gap: 10, y: 322, c: 20, dim: 1 },
    { n: 7, d: 38, gap: 11, y: 248, c: 18, dim: 0.84 },
    { n: 9, d: 28, gap: 9, y: 190, c: 16, dim: 0.62 },
    { n: 13, d: 19, gap: 7, y: 146, c: 12, dim: 0.46 },
  ],
};
const seatsIn = (plan) => plan.rows.reduce((n, r) => n + r.n, 0);
const MAX_RINGS = 7;

function seatPeople(top, others, plan, width) {
  const k = width / plan.w;
  const cx = width / 2;
  const seats = [{ person: top, x: cx, y: plan.topY, d: plan.top, dim: 1.05, front: true }];
  let next = 0;
  let lift = plan.topY - plan.top / 2 - plan.clear; // how far up the front row may move
  plan.rows.forEach((row, ri) => {
    const free = others.length - next;
    if (free <= 0) return;
    const front = ri === 0;
    const n = Math.min(front ? row.n - 1 : row.n, free);
    const side = (plan.top - row.d) / 2 + 10;
    // The front row fills outward from the center seat, right then left.
    const at = Array.from({ length: n }, (_, i) =>
      front ? (i % 2 ? -1 : 1) * (Math.floor(i / 2) + 1) : i - (n - 1) / 2);
    at.forEach((u) => {
      const x = cx + (u * (row.d + row.gap) + (front ? Math.sign(u) * side : 0)) * k;
      const bend = row.c * ((2 * (x - cx)) / width) ** 2;
      seats.push({ person: others[next], x, y: row.y + bend, d: row.d, dim: row.dim });
      next += 1;
    });
    lift = Math.min(lift, row.y - row.d / 2 - plan.clear);
  });
  const up = Math.max(0, lift);
  return { seats: seats.map((s) => ({ ...s, y: s.y - up })), height: plan.height - up };
}

const COLOURS = ['#d9822b', '#2f6f9f', '#8b4fa8', '#2f8f78', '#b8405e', '#a88a2c', '#4d5fb8', '#5f7a3a'];
const colourOf = (name) => {
  let h = 0;
  for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLOURS[h % COLOURS.length];
};

const Face = ({ person, size }) => {
  const [failed, setFailed] = useState(false);
  const src = buildUrl(person.photoUrl);
  if (src && !failed) return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />;
  return (
    <span className="af-face" style={{ background: `linear-gradient(160deg, ${colourOf(person.username)}, #141a2c)`, fontSize: Math.round(size * 0.4) }}>
      {(person.username || '?').charAt(0).toUpperCase()}
    </span>
  );
};

export const StageLights = () => (
  <div className="af-lights" aria-hidden="true"><i /><i /><i /></div>
);

const AllSupporters = ({ people, count, canMessage, onMessage, onClose }) => {
  const ref = useRef(null);
  useModalA11y({ active: true, onClose, modalRef: ref });
  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []);
  return createPortal(
    <div className="af-all" onMouseDown={onClose} role="presentation">
      <div className="af-all__box" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="af-all-h" onMouseDown={(e) => e.stopPropagation()}>
        <header>
          <h2 id="af-all-h">{plural(count, 'supporter')}</h2>
          <button type="button" className="af-all__x" aria-label="Close" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </header>
        <ul>
          {people.map((p) => (
            <li key={p.userId}>
              <span className="af-all__face"><Face person={p} size={44} /></span>
              <Link to={`/user/${p.userId}`}>
                <strong>{p.username || 'Supporter'}</strong>
                {p.since && <span>Since {sinceText(p.since, true)}</span>}
              </Link>
              {canMessage && <button type="button" className="af-quiet" onClick={() => onMessage(p)}>Message</button>}
            </li>
          ))}
        </ul>
        {count > people.length && <p>Showing your newest {fmt(people.length)}.</p>}
      </div>
    </div>,
    document.getElementById('root') || document.body
  );
};

const FanCrowd = ({ artistId, canMessage }) => {
  const navigate = useNavigate();
  const feedback = useFeedback();
  const [ref, width] = useWidth();
  const [state, setState] = useState({ data: null, loading: true, error: false });
  const [picked, setPicked] = useState(null);
  const [writing, setWriting] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const cardRef = useRef(null);
  const pickedFrom = useRef(null);

  const load = useCallback(() => {
    setState({ data: null, loading: true, error: false });
    apiCall({ url: `/v1/artist-analytics/artist/${artistId}/supporters`, method: 'get', useCache: false })
      .then((res) => setState({ data: res.data || null, loading: false, error: false }))
      .catch((err) => {
        console.error('Supporters failed:', err);
        setState({ data: null, loading: false, error: true });
      });
  }, [artistId]);
  useEffect(() => { load(); }, [load]);

  const people = useMemo(() => state.data?.recentSupporters || [], [state.data]);
  const top = state.data?.topSupporter || people[0] || null;
  const count = Math.max(Number(state.data?.supportersCount || 0), people.length);
  const phone = width > 0 && width < 620;
  const plan = phone ? PHONE : WIDE;

  const others = useMemo(() => people.filter((p) => p.userId !== top?.userId), [people, top]);
  const stage = useMemo(() => (width && top ? seatPeople(top, others, plan, width) : null), [width, top, others, plan]);

  // The newest of the past 30 days. When everyone is new, nobody is ringed.
  const joined = (state.data?.supporterGrowth || []).reduce((n, g) => n + Number(g.count || 0), 0);
  const ringCount = joined < count ? Math.min(joined, MAX_RINGS, people.length) : 0;
  const ringed = new Set(people.slice(0, ringCount).map((p) => p.userId));

  const closeCard = useCallback(() => {
    setPicked(null);
    pickedFrom.current?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!picked) return undefined;
    cardRef.current?.querySelector('button, a')?.focus({ preventScroll: true });
    const onDown = (e) => { if (!cardRef.current?.contains(e.target)) setPicked(null); };
    const onKey = (e) => { if (e.key === 'Escape') closeCard(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [picked, closeCard]);

  const message = (p) =>
    navigate('/messages', { state: { compose: { userId: p.userId, username: p.username, photoUrl: p.photoUrl } } });

  const sharePage = async () => {
    const url = `${window.location.origin}/artist/${artistId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'My page on Unis', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      feedback.success('Link to your page copied');
    } catch (err) {
      if (err?.name !== 'AbortError') feedback.error('Couldn’t copy the link. Open your page and copy it from the address bar.');
    }
  };

  // The card opens beside the face; on phones, centered under it.
  const CARD = phone ? Math.min(width - 24, 320) : 340;
  const cardAt = () => {
    if (!picked) return undefined;
    if (phone) return { left: (width - CARD) / 2, top: Math.min(picked.y + picked.d / 2 + 14, stage.height - 160), width: CARD };
    const right = picked.x + picked.d / 2 + 22;
    const left = right + CARD < width - 16 ? right : picked.x - picked.d / 2 - 22 - CARD;
    return { left, top: Math.max(120, Math.min(picked.y - 76, stage.height - 180)), width: CARD };
  };

  let body;
  if (state.loading) {
    body = <div className="af-crowd__wait" role="status"><span className="sr-only">Loading your supporters…</span></div>;
  } else if (state.error) {
    body = (
      <div className="af-crowd__empty">
        <h2 className="af-h1">Couldn’t load your supporters</h2>
        <button type="button" className="artist-btn artist-btn--primary" onClick={load}><RefreshCw size={16} aria-hidden="true" /> Try again</button>
      </div>
    );
  } else if (!top) {
    const n = phone ? 5 : 9;
    body = (
      <div className="af-crowd__empty">
        <h2 className="af-h1">The front row is open.</h2>
        <p>When a listener picks you as the artist they back, they take a seat here, by name.</p>
        <div className="af-open" aria-hidden="true">
          {Array.from({ length: n }, (_, i) => {
            const u = i - (n - 1) / 2;
            return <i key={i} className={u === 0 ? 'is-mid' : ''} style={{ transform: `translateY(${u * u * (phone ? 6 : 3)}px)` }} />;
          })}
        </div>
        <button type="button" className="artist-btn artist-btn--primary" onClick={sharePage}>Share your page</button>
      </div>
    );
  } else {
    const more = count > seatsIn(plan);
    const newest = ringCount === 0 ? '' : ringCount === 1 ? ' The newest is ringed.' : ` The ${ringCount} newest are ringed.`;
    body = (
      <>
        <div className="af-crowd__head">
          <div>
            <h2 className="af-h1" id="af-crowd-h">{count === 1 ? '1 person backs you.' : `${fmt(count)} people back you.`}</h2>
            <p>This is your crowd, from the stage.{newest}</p>
          </div>
          {!phone && (
            <div className="af-crowd__acts">
              {more && <button type="button" className="artist-btn artist-btn--ghost" onClick={() => setShowAll(true)}>See all {fmt(count)}</button>}
              {canMessage && (
                <button type="button" className="artist-btn artist-btn--primary" onClick={() => setWriting(true)}>
                  <Megaphone size={18} aria-hidden="true" /> {count === 1 ? 'Message them' : `Message all ${fmt(count)}`}
                </button>
              )}
            </div>
          )}
        </div>

        {stage && (
          <ul className={`af-seats ${picked ? 'is-dim' : ''}`} aria-label="Your supporters">
            {stage.seats.map((s) => (
              <li
                key={s.person.userId}
                className={`${s.front ? 'is-front' : ''} ${ringed.has(s.person.userId) ? 'is-new' : ''} ${picked?.person.userId === s.person.userId ? 'is-picked' : ''}`}
                style={{ left: s.x, top: s.y, width: s.d, height: s.d, '--dim': s.dim, '--soft': 0.5 + s.dim / 2 }}
              >
                <button
                  type="button"
                  aria-label={s.person.username || 'Supporter'}
                  title={s.person.username}
                  onClick={(e) => { pickedFrom.current = e.currentTarget; setPicked(s); }}
                >
                  <Face person={s.person} size={s.d} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="af-crowd__top">
          <span>Front row, center</span>
          <strong>{top.username || 'Supporter'}</strong>
          <p>
            {[top.plays != null ? plural(top.plays, 'play') : '', top.since ? `with you since ${sinceText(top.since)}` : ''].filter(Boolean).join(', ')}
          </p>
          {phone && (
            <div className="af-crowd__acts">
              {canMessage && (
                <button type="button" className="artist-btn artist-btn--primary" onClick={() => setWriting(true)}>
                  <Megaphone size={18} aria-hidden="true" /> {count === 1 ? 'Message them' : 'Message all'}
                </button>
              )}
              {count > 1 && <button type="button" className="artist-btn artist-btn--ghost" onClick={() => setShowAll(true)}>See all {fmt(count)}</button>}
            </div>
          )}
        </div>

        {picked && (
          <div className="af-card" ref={cardRef} style={cardAt()} role="dialog" aria-label={picked.person.username || 'Supporter'}>
            <strong>{picked.person.username || 'Supporter'}</strong>
            {picked.person.since && <p>Backing you since {sinceText(picked.person.since, true)}</p>}
            <div>
              {canMessage && <button type="button" className="artist-btn artist-btn--primary" onClick={() => message(picked.person)}>Message</button>}
              <Link className="artist-btn artist-btn--ghost" to={`/user/${picked.person.userId}`}>See profile</Link>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <section className="af-crowd" ref={ref} style={stage ? { height: stage.height } : undefined} aria-label="Your supporters">
      <StageLights />
      {body}
      {writing && <BroadcastComposer supporterCount={count} onClose={() => setWriting(false)} />}
      {showAll && <AllSupporters people={people} count={count} canMessage={canMessage} onMessage={message} onClose={() => setShowAll(false)} />}
    </section>
  );
};

export default FanCrowd;

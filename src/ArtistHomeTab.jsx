import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChevronDown, ChevronRight, Check, Megaphone, RefreshCw, Trophy } from 'lucide-react';
import { apiCall } from './components/axiosInstance';
import { useFeedback } from './context/FeedbackContext';
import useArtworkPalette from './hooks/useArtworkPalette';
import buildUrl from './utils/buildUrl';
import { BroadcastComposer } from './SupporterSection';
import { useLiveStanding } from './LiveStanding';
import { RELEASE_TYPE_LABEL } from './utils/releases';
import { fetchReach } from './utils/releaseAlerts';
import './artistHome.scss';

// =============================================================================
// ArtistHomeTab — the dashboard's first screen (Dec 2026 craft pass, Drop 2;
// canvas "Unis artist dashboard craft pass", page "Drop 2").
//
// Top to bottom:
//   setup strip (until done) · today's race · last 7 days beside balance and
//   supporters · latest release. On phones the release comes before balance.
//
// Colour: the race card wears the featured song's cover, the release card wears
// its own cover. Buttons, your bar in the race and the charts follow the theme.
//
// Data:
//   • What ArtistDashboard already loaded comes in as props.
//   • Small reads of its own, each failing quietly to its own card:
//       /v1/awards/standings (useLiveStanding)                 (today's race)
//       /v1/artist-analytics/artist/{id}/fanbase?period=week   (last 7 days)
//       /v1/artist-analytics/artist/{id}/supporters            (newest supporters)
//       /v1/release-alerts/reach                               (latest alert)
// =============================================================================

const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${Number(n) === 1 ? one : many}`;
const initialOf = (name) => (name ? name.charAt(0).toUpperCase() : '?');

const Delta = ({ value }) => {
  const n = Number(value);
  if (value == null || Number.isNaN(n) || n === 0) return null;
  return <span className={`ah-delta is-${n > 0 ? 'up' : 'down'}`}>{`${n > 0 ? '+' : '−'}${fmt(Math.abs(n))}`}</span>;
};

function useArtistRead(url) {
  const [state, setState] = useState({ data: null, loading: Boolean(url), error: false });

  const load = useCallback(() => {
    if (!url) return undefined;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: false }));
    apiCall({ url, method: 'get', useCache: false })
      .then((res) => {
        if (!cancelled) setState({ data: res.data ?? null, loading: false, error: false });
      })
      .catch((err) => {
        console.error(`Dashboard home read failed (${url}):`, err);
        if (!cancelled) setState({ data: null, loading: false, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => load(), [load]);

  return { ...state, retry: load };
}

const CardError = ({ onRetry }) => (
  <div className="ah-error">
    <span>Could not load this right now.</span>
    <button type="button" className="ah-link" onClick={onRetry}>
      <RefreshCw size={13} aria-hidden="true" /> Try again
    </button>
  </div>
);

// Round picture, or an initial on a colour picked from the name, so a row of
// people without photos doesn't read as one repeated dot.
const FACE_COLOURS = ['#8a4b2f', '#2f5d8a', '#6b4b8c', '#2f7d6b', '#8a2f55', '#6f6a2c'];
const colourFor = (name) => {
  let h = 0;
  for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return FACE_COLOURS[h % FACE_COLOURS.length];
};

const Face = ({ src, name, label }) => {
  const [failed, setFailed] = useState(false);
  if (src && !failed) return <img className="ah-face" src={src} alt={label || ''} onError={() => setFailed(true)} />;
  return (
    <span className="ah-face" style={{ background: colourFor(name) }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {initialOf(name)}
    </span>
  );
};

// A cover's colours as CSS variables. Bright hues (yellow to cyan) get a
// weaker glow so white text on the card stays readable. No cover: no
// variables, and the stylesheet falls back to the theme.
const artVars = (p) => {
  if (!p.ready) return undefined;
  const hue = Number(/hsl\((\d+)/.exec(p.glow)?.[1] || 0);
  return {
    '--ah-a1': `color-mix(in oklab, ${p.rest1}, ${p.rest2} 50%)`,
    '--ah-a2': p.rest2,
    '--ah-glow': `color-mix(in srgb, ${p.glow} ${hue >= 35 && hue <= 200 ? 20 : 42}%, transparent)`,
  };
};

// =============================================================================
// Setup — one strip with the next step; every step on request.
// =============================================================================
const RING_C = 2 * Math.PI * 22;

const SetupStrip = ({ steps, onAction }) => {
  const [open, setOpen] = useState(false);
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);

  return (
    <section className="ah-setup" aria-labelledby="ah-setup-title">
      <div className="ah-setup__row">
        <svg className="ah-setup__ring" viewBox="0 0 54 54" role="img" aria-label={`${done} of ${steps.length} steps done`}>
          <circle cx="27" cy="27" r="22" className="ah-setup__track" />
          <circle cx="27" cy="27" r="22" className="ah-setup__fill" strokeDasharray={`${(RING_C * done) / steps.length} ${RING_C}`} transform="rotate(-90 27 27)" />
          <text x="27" y="32" textAnchor="middle">{done}/{steps.length}</text>
        </svg>
        <div className="ah-setup__copy">
          <h2 id="ah-setup-title">Next: {next.title.charAt(0).toLowerCase() + next.title.slice(1)}</h2>
          <p>{next.text}</p>
        </div>
        <button type="button" className="ah-setup__all" aria-expanded={open} aria-controls="ah-setup-list" onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide steps' : 'All steps'} <ChevronDown size={14} aria-hidden="true" className={open ? 'is-flipped' : ''} />
        </button>
        <button type="button" className="artist-btn artist-btn--primary ah-setup__next" onClick={() => onAction(next.key)}>
          {next.action || next.title}
        </button>
      </div>
      {open && (
        <ol className="ah-setup__list" id="ah-setup-list">
          {steps.map((step) => (
            <li key={step.key} className={step.done ? 'is-done' : ''}>
              <span className="ah-setup__check" aria-hidden="true">{step.done && <Check size={14} strokeWidth={3} />}</span>
              <div>
                <strong>{step.title}{step.done && <span className="sr-only"> (done)</span>}</strong>
                {!step.done && <span>{step.text}</span>}
              </div>
              {!step.done && (
                <button type="button" className="artist-btn artist-btn--ghost artist-btn--small" onClick={() => onAction(step.key)}>
                  {step.action}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};

// =============================================================================
// Today's race — the artist's live rank, who is ahead and who is behind.
// =============================================================================
const raceWords = (s) => {
  if (!s.live) {
    return s.rank
      ? 'That’s yesterday’s final. Today’s race opens with the first play, like or vote.'
      : 'Today’s race opens with the first play, like or vote. Share your page to get it.';
  }
  const until = s.closes ? ` until ${s.closes}` : ' today';
  if (!s.rank) return `One play, like or vote puts you on it. Share your page to get the first one.`;
  if (s.rank === 1) {
    const hold = s.closes ? `Hold it until ${s.closes} and the day is yours.` : 'Hold it and the day is yours.';
    if (!s.below) return `You’re out in front. ${hold}`;
    return s.lead > 0
      ? `You lead ${s.below.name} by ${plural(s.lead, 'point')}. ${hold}`
      : `You’re level with ${s.below.name} on points. ${hold}`;
  }
  const gap = s.gap > 0 ? `${plural(s.gap, 'point')} behind ${s.above.name}.` : `Level with ${s.above.name} on points.`;
  return `${gap} Every play, like and vote counts${until}.`;
};

// Three rows: the one above you, you, and the one below. At the top or the
// bottom of the board (or off it) the window shifts to stay three rows.
const windowOf = (entries, index) => {
  const start = index < 0 ? 0 : Math.max(0, Math.min(index - 1, entries.length - 3));
  return entries.slice(start, start + 3);
};

const RaceCard = ({ artistId, jurisdictionId, placeName, latestWin, coverUrl, photoUrl, onOpenRaces }) => {
  const s = useLiveStanding(artistId, jurisdictionId);
  const palette = useArtworkPalette(coverUrl);
  const feedback = useFeedback();
  if (!jurisdictionId) return null;

  const place = placeName || 'your area';
  const when = s.live ? 'today' : 'yesterday';
  const rows = windowOf(s.entries, s.index);
  const top = Math.max(1, ...rows.map((e) => e.points));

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
      if (err?.name === 'AbortError') return;
      feedback.error('Couldn’t copy the link. Open your page and copy it from the address bar.');
    }
  };

  return (
    <section className="ah-race" style={artVars(palette)} aria-labelledby="ah-race-title">
      <div className="ah-race__grid">
        <div className="ah-race__copy">
          <p className="ah-eye">
            {s.live && !s.loading && !s.error && <span className="ah-dot" aria-hidden="true" />}
            {s.live ? 'Artist of the Day, live now' : 'Artist of the Day, final'}
          </p>
          {s.loading ? (
            <h2 id="ah-race-title" className="ah-race__line" role="status">Checking today’s race…</h2>
          ) : s.error ? (
            <h2 id="ah-race-title" className="ah-race__line">Couldn’t load today’s race</h2>
          ) : s.rank ? (
            <h2 id="ah-race-title" className="ah-race__rank"><b>#{fmt(s.rank)}</b> <span>in {place} {when}</span></h2>
          ) : (
            <h2 id="ah-race-title" className="ah-race__line">Not on {place}’s board {s.live ? 'yet today' : 'yesterday'}</h2>
          )}
          {!s.loading && !s.error && <p className="ah-race__say">{raceWords(s)}</p>}
          {s.error ? (
            <button type="button" className="artist-btn artist-btn--primary" onClick={s.retry}>Try again</button>
          ) : !s.loading && (s.rank ? (
            <button type="button" className="artist-btn artist-btn--primary" onClick={onOpenRaces}>See the race</button>
          ) : (
            <button type="button" className="artist-btn artist-btn--primary" onClick={sharePage}>Share your page</button>
          ))}
        </div>

        {rows.length > 0 && (
          <ol className="ah-ladder" aria-label={`The race around you ${when}`}>
            {rows.map((e) => {
              const me = s.entry === e;
              return (
                <li key={e.id} className={me ? 'is-me' : ''}>
                  <span className="ah-ladder__n">{fmt(e.rank)}</span>
                  <Face src={me ? photoUrl || e.artwork : e.artwork} name={e.name} />
                  <div>
                    {me ? <strong>You</strong> : <Link to={`/artist/${e.artistId || e.id}`}>{e.name}</Link>}
                    <span className="ah-ladder__bar" aria-hidden="true"><i style={{ width: `${Math.round((e.points / top) * 100)}%` }} /></span>
                  </div>
                  <span className="ah-ladder__pts">{fmt(e.points)}<span className="sr-only"> points</span></span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {latestWin && (
        <button type="button" className="ah-win" onClick={onOpenRaces}>
          <Trophy size={20} aria-hidden="true" />
          <span>Latest win: {latestWin}</span>
          <span className="ah-win__go">Your wins <ChevronRight size={14} aria-hidden="true" /></span>
        </button>
      )}
    </section>
  );
};

// =============================================================================
// Last 7 days — plays first with a bar a day, then the other five numbers.
// The bars add up to the plays total: the window is the past 7 x 24 hours, so
// it touches eight calendar days and the first and last are part days.
// =============================================================================
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayName = (iso) => {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] || '';
};
const STAGES = [
  ['listeners', 'Listeners'],
  ['likers', 'Liked a song'],
  ['voters', 'Voted for you'],
  ['followers', 'New followers'],
  ['supporters', 'New supporters'],
];

const WeekCard = ({ artistId, totals, onOpenFans }) => {
  const { data, loading, error, retry } = useArtistRead(
    artistId ? `/v1/artist-analytics/artist/${artistId}/fanbase?period=week` : null
  );
  const stage = Object.fromEntries((data?.funnel || []).map((x) => [x.key, x]));
  const plays = Number(stage.plays?.value || 0);
  const days = (data?.seriesUnit === 'day' ? data.series : null) || [];
  const peak = days.reduce((m, d) => Math.max(m, Number(d.plays || 0)), 0);
  const best = days.findIndex((d) => peak > 0 && Number(d.plays) === peak);

  return (
    <section className="ah-card ah-week" aria-labelledby="ah-week-title">
      <div className="ah-card__head">
        <h2 id="ah-week-title">Last 7 days</h2>
        <button type="button" className="ah-link" onClick={onOpenFans}>Open Fans <ChevronRight size={14} aria-hidden="true" /></button>
      </div>
      {loading ? (
        <div className="ah-skel" role="status"><span className="sr-only">Loading your week…</span><i /><i /><i /></div>
      ) : error ? (
        <CardError onRetry={retry} />
      ) : (
        <>
          <p className="ah-week__plays">
            <strong>{fmt(plays)}</strong> <b>{plays === 1 ? 'play' : 'plays'}</b>
            {Number(stage.plays?.delta) ? <span><Delta value={stage.plays.delta} /> on the 7 days before</span> : null}
          </p>
          {peak > 0 ? (
            <ol className="ah-bars" aria-label="Plays by day">
              {days.map((d, i) => {
                const today = i === days.length - 1;
                return (
                  <li key={d.t} className={i === best ? 'is-best' : ''} title={`${today ? 'Today' : dayName(d.t)}: ${plural(d.plays, 'play')}`}>
                    {i === best && <span aria-hidden="true">{fmt(d.plays)}</span>}
                    <i style={{ height: `${Math.round((Number(d.plays) / peak) * 82)}px` }} aria-hidden="true" />
                    <span>{today ? 'Today' : dayName(d.t)}<span className="sr-only">, {plural(d.plays, 'play')}</span></span>
                  </li>
                );
              })}
            </ol>
          ) : plays === 0 && <p className="ah-note">Your next plays show up here, day by day.</p>}
          <dl className="ah-nums">
            {STAGES.map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd><b>{fmt(stage[key]?.value)}</b> <Delta value={stage[key]?.delta} /></dd>
                {(key === 'followers' || key === 'supporters') && totals[key] != null && <dd className="ah-nums__all">{fmt(totals[key])} in all</dd>}
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
};

// =============================================================================
// Balance — what's waiting, and what is left before it can be cashed out.
// =============================================================================
const BalanceCard = ({ earningsSummary, phoneVerified, onVerify, onOpenEarnings }) => {
  const balance = Number.parseFloat(earningsSummary?.currentBalance || 0) || 0;
  const threshold = Number.parseFloat(earningsSummary?.payoutThreshold || 50) || 50;
  const pct = Math.min(100, Math.round((balance / threshold) * 100));
  const toGo = Math.max(0, threshold - balance);

  return (
    <section className="ah-card ah-balance" aria-labelledby="ah-balance-title">
      <div className="ah-card__head">
        <h2 id="ah-balance-title">Balance</h2>
        <button type="button" className="ah-link" onClick={onOpenEarnings}>Earnings <ChevronRight size={14} aria-hidden="true" /></button>
      </div>
      <strong className="ah-figure">
        ${balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </strong>
      <div className="ah-track" role="progressbar" aria-label="Progress toward the payout minimum" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="ah-note">
        {toGo > 0
          ? `$${toGo.toFixed(2)} more and you can cash out. The minimum is $${threshold.toFixed(0)}.`
          : 'Ready to cash out. Banks are paid on the 1st.'}
      </p>
      {!phoneVerified && (
        <div className="ad-warn ah-warn">
          <span>Verify your phone so this reaches you.</span>
          <button type="button" onClick={onVerify}>Verify</button>
        </div>
      )}
    </section>
  );
};

// =============================================================================
// Supporters — the count, the newest faces, one message to all of them.
// =============================================================================
const SupportersCard = ({ artistId, fallbackCount, canMessage }) => {
  const { data, loading, error, retry } = useArtistRead(
    artistId ? `/v1/artist-analytics/artist/${artistId}/supporters` : null
  );
  const [composerOpen, setComposerOpen] = useState(false);
  const count = Number(data?.supportersCount ?? fallbackCount ?? 0);
  const recent = (data?.recentSupporters || []).slice(0, 5);
  const newLast30 = (data?.supporterGrowth || []).reduce((sum, g) => sum + Number(g.count || 0), 0);

  return (
    <section className="ah-card ah-sup" aria-labelledby="ah-sup-title">
      <div className="ah-card__head">
        <h2 id="ah-sup-title">Supporters</h2>
        {newLast30 > 0 && <span className="ah-card__aside">{fmt(newLast30)} new in 30 days</span>}
      </div>
      <div className="ah-sup__row">
        <strong className="ah-figure">{fmt(count)}</strong>
        {recent.length > 0 && (
          <ul className="ah-faces" aria-label="Newest supporters">
            {recent.map((p) => (
              <li key={p.userId} title={p.username}><Face src={buildUrl(p.photoUrl)} name={p.username} label={p.username || 'Supporter'} /></li>
            ))}
          </ul>
        )}
      </div>
      {error ? (
        <CardError onRetry={retry} />
      ) : count === 0 ? (
        !loading && <p className="ah-note">When a listener picks you as their artist, they show up here by name.</p>
      ) : canMessage && (
        <button type="button" className="artist-btn artist-btn--ghost ah-sup__msg" onClick={() => setComposerOpen(true)}>
          <Megaphone size={18} aria-hidden="true" /> {count === 1 ? 'Message your supporter' : `Message all ${fmt(count)}`}
        </button>
      )}
      {composerOpen && <BroadcastComposer supporterCount={count} onClose={() => setComposerOpen(false)} />}
    </section>
  );
};

// =============================================================================
// Latest release — in its cover's colours. Each song opens its Song studio.
// =============================================================================
const MAX_TRACKS = 3;

const daysSince = (iso) => {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return null;
  const now = new Date();
  const then = new Date(t);
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(then.getFullYear(), then.getMonth(), then.getDate()).getTime();
  return Math.max(0, Math.round((a - b) / 86400000));
};

const outLine = (days) => {
  if (days == null) return '';
  return days === 0 ? ', out today' : `, out ${plural(days, 'day')}`;
};

const ReleaseCard = ({ releases, songs, onOpenSong }) => {
  const [reach, setReach] = useState(null);

  useEffect(() => {
    let active = true;
    fetchReach()
      .then((r) => {
        if (active) setReach(r);
      })
      .catch((err) => console.error('Release reach failed:', err));
    return () => {
      active = false;
    };
  }, []);

  // The latest alert when there is one (a release or a song); otherwise the latest release.
  const latest = releases?.[0] || null;
  let item = null;
  if (reach && (reach.kind === 'SONG' || reach.releaseId)) {
    const isRelease = reach.kind === 'RELEASE';
    item = {
      isRelease,
      id: isRelease ? reach.releaseId : reach.songId,
      title: reach.title,
      cover: reach.coverUrl,
      type: isRelease ? RELEASE_TYPE_LABEL[reach.releaseType] || 'Release' : 'Song',
      at: reach.at,
      reach: reach.reach,
      newFollowers: reach.newFollowersSince,
    };
  } else if (latest) {
    item = {
      isRelease: true,
      id: latest.releaseId,
      title: latest.title,
      cover: latest.coverUrl,
      type: RELEASE_TYPE_LABEL[latest.type] || 'Release',
      at: latest.releasedAt,
      reach: null,
    };
  }

  const cover = item ? buildUrl(item.cover) : null;
  const palette = useArtworkPalette(cover);
  if (!item) return null;

  const tracks = (songs || [])
    .filter((x) => (item.isRelease ? x.releaseId === item.id : (x.songId || x.id) === item.id))
    .sort((a, b) => (a.trackNumber ?? 999) - (b.trackNumber ?? 999));
  const sum = (pick) => tracks.reduce((n, x) => n + Number(pick(x) || 0), 0);
  const plays = sum((x) => x.playCount ?? x.plays);
  const likes = sum((x) => x.likes ?? x.likeCount);
  const votes = sum((x) => x.voteCount ?? x.votes);
  const href = item.isRelease ? `/release/${item.id}` : `/song/${item.id}`;

  return (
    <section className="ah-rel" style={artVars(palette)} aria-labelledby="ah-rel-title">
      <Link to={href} className="ah-rel__art" tabIndex={-1} aria-hidden="true">
        {cover ? <img src={cover} alt="" /> : <span />}
      </Link>
      <div className="ah-rel__copy">
        <p className="ah-eye">Latest release{outLine(daysSince(item.at))}</p>
        <h2 id="ah-rel-title"><Link to={href}>{item.title}</Link></h2>
        <p>
          {item.type}{item.isRelease && tracks.length > 0 ? `, ${plural(tracks.length, 'song')}` : ''}<br />
          {plural(plays, 'play')}, {plural(likes, 'like')}, {plural(votes, 'vote')}
        </p>
      </div>
      {item.reach != null && (
        <p className="ah-rel__reach">
          <Bell size={18} aria-hidden="true" />
          <span>Sent to {plural(item.reach, 'follower')}.{item.newFollowers > 0 ? ` ${fmt(item.newFollowers)} new since.` : ''}</span>
        </p>
      )}
      {tracks.length > 0 && (
        <ul className="ah-tracks" aria-label="Open in Song studio">
          {tracks.slice(0, MAX_TRACKS).map((x) => {
            const art = buildUrl(x.artworkUrl) || cover;
            return (
              <li key={x.songId || x.id}>
                <button type="button" onClick={() => onOpenSong(x, 'overview')}>
                  {art ? <img src={art} alt="" loading="lazy" /> : <span className="ah-tracks__blank" />}
                  <strong>{x.title}</strong>
                  <span>{plural(x.playCount ?? x.plays ?? 0, 'play')}</span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
          {tracks.length > MAX_TRACKS && <li><Link to={href} className="ah-tracks__all">All {tracks.length} songs</Link></li>}
        </ul>
      )}
    </section>
  );
};

// =============================================================================
// The tab
// =============================================================================
const ArtistHomeTab = ({
  artistId,
  setupSteps,
  onSetupAction,
  totals,
  latestWin,
  earningsSummary,
  phoneVerified,
  onVerifyPhone,
  supportersCount,
  onGoTab,
  jurisdictionId,
  placeName,
  releases,
  songs,
  onOpenSong,
  featuredCover,
  photoUrl,
  canEdit = true,
}) => (
  <div className="ah">
    {!setupSteps.every((s) => s.done) && <SetupStrip steps={setupSteps} onAction={onSetupAction} />}
    <RaceCard
      artistId={artistId}
      jurisdictionId={jurisdictionId}
      placeName={placeName}
      latestWin={latestWin}
      coverUrl={featuredCover}
      photoUrl={photoUrl}
      onOpenRaces={() => onGoTab('races')}
    />
    <div className="ah-mid">
      <WeekCard artistId={artistId} totals={totals} onOpenFans={() => onGoTab('fans')} />
      <BalanceCard
        earningsSummary={earningsSummary}
        phoneVerified={phoneVerified}
        onVerify={onVerifyPhone}
        onOpenEarnings={() => onGoTab('earnings')}
      />
      <SupportersCard artistId={artistId} fallbackCount={supportersCount} canMessage={canEdit} />
      <ReleaseCard releases={releases} songs={songs} onOpenSong={onOpenSong} />
    </div>
  </div>
);

export default ArtistHomeTab;

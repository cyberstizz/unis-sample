// src/FeaturesPage.jsx — /features
//
// Everything Unis does, laid out like an album: an opening, a tracklist of
// chapters, then every chapter open on the page (no accordions, no sideways
// scrolling). Each chapter shows its first three features big beside a
// visual, and the rest in a short list. A chapter bar at the bottom works like
// the mini player: previous / next chapter, and how far through you are. It
// shows once you reach the first chapter and hides again at the end.
//
// Linked from the Help center and open to everyone, including people on the
// pre-launch side (prelaunchConfig OPEN_PATHS). Words and screenshot names:
// data/featuresContent.js. A screenshot that isn't uploaded yet is left out.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import Layout from './layout';
import usePageTitle from './hooks/usePageTitle';
import { useAuth } from './context/AuthContext';
import { FEATURE_CHAPTERS, FEATURE_COUNT, HERO_SHOTS } from './data/featuresContent';
import './featuresPage.scss';

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const shotSrc = (name) => `/features/${name}`;

const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];
const inWords = (n) => NUMBER_WORDS[n] || String(n);

// The seven themes, for the swatches in "Make it yours". Same labels as the
// theme picker. Tapping one previews it on this page only.
// `ink` is the light version used for text, matching featuresPage.scss.
const SWATCHES = [
  { id: 'blue', label: 'Blue', hex: '#163387', ink: '#8fa8ff' },
  { id: 'orange', label: 'Orange', hex: '#C44B0A', ink: '#ffab7a' },
  { id: 'red', label: 'Red', hex: '#B51C24', ink: '#ff9096' },
  { id: 'green', label: 'Green', hex: '#0F7A3E', ink: '#6fe0a0' },
  { id: 'purple', label: 'Purple', hex: '#4A1A8C', ink: '#c3a2ff' },
  { id: 'yellow', label: 'Gold', hex: '#C49A0A', ink: '#f5cf4a', darkText: true },
  { id: 'dianna', label: 'Dianna', hex: '#5d4703', ink: '#d9b45a', cheetah: true },
];

// ── Small pieces ────────────────────────────────────────────────────

// A title with its one italic serif word.
const Title = ({ title, em }) => {
  if (!em || !title.includes(em)) return title;
  const at = title.indexOf(em);
  return (
    <>
      {title.slice(0, at)}
      <em>{em}</em>
      {title.slice(at + em.length)}
    </>
  );
};

const NewTag = ({ small }) => <span className={`ftp-new ${small ? 'ftp-new--small' : ''}`}>New</span>;

// A screenshot that removes itself if the file isn't there yet.
const Shot = ({ src, alt, className, onMissing }) => {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <img
      className={className}
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => { setGone(true); onMissing?.(); }}
    />
  );
};

const Icon = ({ d, size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {d.map((p) => <path key={p} d={p} />)}
  </svg>
);

// ── Chapter visuals ─────────────────────────────────────────────────

// Two songs' waveforms crossing, the way Unis Mix looks in Now Playing.
// Fixed shapes, so it draws the same every time.
const wave = (seed, fadeOut) => Array.from({ length: 48 }, (_, i) => {
  const v = Math.abs(Math.sin(i * 0.61 + seed) * 0.6 + Math.sin(i * 1.7 + seed * 2) * 0.4);
  const f = fadeOut ? Math.min(1, Math.max(0.15, (40 - i) / 20)) : Math.min(1, Math.max(0.15, (i - 18) / 16));
  return { h: Math.round(10 + v * 54 * f), o: 0.3 + 0.7 * f };
});
const WAVE_A = wave(0.4, true);
const WAVE_B = wave(2.1, false);

const MixArt = () => (
  <div className="ftp-card ftp-mix" aria-label="Unis Mix: one song blending into the next" role="img">
    <div className="ftp-mix__row"><span>Song one · 96 BPM</span><span className="ftp-ink">Bass swap in 0:12</span></div>
    <div className="ftp-mix__waves" aria-hidden="true">
      <div className="ftp-mix__window" />
      <div className="ftp-mix__wave">
        {WAVE_A.map((b, i) => <span key={i} style={{ height: b.h, opacity: b.o }} />)}
      </div>
      <div className="ftp-mix__wave ftp-mix__wave--b">
        {WAVE_B.map((b, i) => <span key={i} style={{ height: b.h, opacity: b.o }} />)}
      </div>
    </div>
    <div className="ftp-mix__row"><span>Song two · 98 BPM</span><span>Mix window · 8 bars</span></div>
    <div className="ftp-pills" aria-hidden="true">
      {['Fade', 'Rise', 'Bass swap', 'Echo out', 'Cut'].map((s) => (
        <span key={s} className={`ftp-pill ${s === 'Bass swap' ? 'is-on' : ''}`}>{s}</span>
      ))}
    </div>
  </div>
);

const LyricsArt = () => (
  <div className="ftp-card ftp-lyrics" role="img" aria-label="Lyrics lighting up word by word, with a translation, quality settings and an equalizer">
    <div className="ftp-lyrics__lines" aria-hidden="true">
      <p className="ftp-lyrics__dim">The last train rolls up Lenox</p>
      <p className="ftp-lyrics__now"><span>every light in the</span> window is mine</p>
      <p className="ftp-lyrics__tr">cada luz en la ventana es mía</p>
      <p className="ftp-lyrics__dim">so I sing it to the block</p>
    </div>
    <div className="ftp-pills" aria-hidden="true">
      {['Auto', 'Data saver', 'High', 'Lossless'].map((s) => (
        <span key={s} className={`ftp-pill ${s === 'Lossless' ? 'is-on' : ''}`}>{s}</span>
      ))}
    </div>
    <div className="ftp-eq" aria-hidden="true">
      {[['60', 62], ['250', 48], ['1k', 36], ['4k', 52], ['12k', 66]].map(([l, p]) => (
        <div key={l} className="ftp-eq__band">
          <div className="ftp-eq__track"><span style={{ bottom: `${p}%` }} /></div>
          <span>{l}</span>
        </div>
      ))}
    </div>
  </div>
);

const MONEY = [
  { big: '$0.94', small: 'A paid download can start here, under iTunes’ 99¢. Or make it free.' },
  { big: '50%', small: 'of every $4.99 Unis Plus goes to the artist that listener supports.', ink: true },
  { big: '10 · 5 · 2%', small: 'of the Community Share for the people you bring, three levels deep.' },
  { big: 'The 1st', small: 'of every month, paid to your bank once you pass $50. Unis covers the fee.', up: true },
];

const MoneyArt = () => (
  <div className="ftp-money">
    {MONEY.map((m) => (
      <div key={m.big} className="ftp-card ftp-money__cell">
        <span className={`ftp-money__big ${m.ink ? 'ftp-ink' : ''} ${m.up ? 'is-up' : ''}`}>{m.big}</span>
        <span className="ftp-money__small">{m.small}</span>
      </div>
    ))}
  </div>
);

const DEVICES = [
  { label: 'Offline', d: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'] },
  { label: 'Speakers and TVs', d: ['M3 7h18v10H3z', 'M8 21h8', 'M12 17v4'] },
  { label: 'CarPlay and Android Auto', d: ['M5 16l1.5-6h11L19 16', 'M4 16h16v3H4z', 'M7 19v2M17 19v2'] },
  { label: 'Home-screen widget', d: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'] },
  { label: 'Watch', d: ['M7 7h10v10H7z', 'M9 7V3h6v4', 'M9 17v4h6v-4'] },
  { label: 'Computer', d: ['M3 5h18v11H3z', 'M2 20h20'] },
];

const AnywhereArt = () => (
  <ul className="ftp-devices" aria-label="Where Unis plays">
    {DEVICES.map((v) => (
      <li key={v.label} className="ftp-card ftp-devices__cell">
        <span className="ftp-devices__icon"><Icon d={v.d} /></span>
        <span>{v.label}</span>
      </li>
    ))}
  </ul>
);

const ThemesArt = ({ preview, onPick }) => (
  <div className="ftp-card ftp-themes">
    <p className="ftp-themes__lead">Tap a colour. This page follows it.</p>
    <div className="ftp-themes__grid">
      {SWATCHES.map((s) => (
        <button
          key={s.id}
          type="button"
          className={`ftp-swatch ${preview === s.id ? 'is-on' : ''}`}
          aria-pressed={preview === s.id}
          aria-label={`Preview the ${s.label} theme`}
          onClick={() => onPick(s)}
        >
          <span className={`ftp-swatch__dot ${s.cheetah ? 'ftp-swatch__dot--cheetah' : ''}`} style={s.cheetah ? undefined : { background: s.hex }} />
          {s.label}
        </button>
      ))}
    </div>
    <p className="ftp-themes__note">Only on this page. Choose yours in Settings.</p>
  </div>
);

const SPEC = [
  ['Measured once', 'Loudness, true peak, tempo, beats, key, waveform'],
  ['Plays', 'Counted after real listening; repeats can’t be farmed'],
  ['Backups', 'Every day, with tested restores'],
  ['Staff sign-in', 'Two-factor for everyone who runs Unis'],
];

const SpecArt = () => (
  <dl className="ftp-card ftp-spec">
    {SPEC.map(([k, v]) => (
      <div key={k} className="ftp-spec__row"><dt>{k}</dt><dd>{v}</dd></div>
    ))}
  </dl>
);

const LADDER = ['Day', 'Week', 'Month', 'Quarter', 'Half-year', 'Year'];

const Ladder = () => (
  <div className="ftp-card ftp-ladder">
    <div className="ftp-ladder__head">
      <p className="ftp-ladder__title">Six ways to win, in every area</p>
      <p className="ftp-ladder__sub">Each race closes at its own local midnight.</p>
    </div>
    <ol className="ftp-ladder__steps">
      {LADDER.map((l, i) => (
        <li key={l}><span className={`ftp-ladder__bar ${i === LADDER.length - 1 ? 'is-gold' : ''}`} style={{ height: 28 + i * 22 }} />{l}</li>
      ))}
    </ol>
    <p className="ftp-ladder__chain">
      One vote counts in every race you share: <b>Downtown Harlem</b> → <b>Harlem</b> → <b>Manhattan</b> → <b>New York City</b> → <b className="ftp-ink">all of Unis</b>
    </p>
  </div>
);

// ── A chapter ───────────────────────────────────────────────────────

const Feature = ({ f, big, withThumb }) => (
  <li className={big ? 'ftp-feat' : 'ftp-also__item'}>
    {withThumb && f.shot && <Shot className="ftp-thumb" src={shotSrc(f.shot)} alt={f.caption || f.t} />}
    <div className="ftp-feat__text">
      <div className="ftp-feat__top">
        <h3>{f.t}</h3>
        {f.isNew && <NewTag small={!big} />}
      </div>
      <p>{f.d}</p>
    </div>
  </li>
);

const Chapter = ({ c, index, sectionRef, preview, onPick }) => {
  const big = c.features.slice(0, 3);
  const rest = c.features.slice(3);
  const isShots = c.visual === 'shots';
  const [missing, setMissing] = useState(() => new Set());
  const phones = isShots ? big.filter((f) => f.shot && !missing.has(f.shot)) : [];
  const markMissing = (name) => setMissing((prev) => {
    if (prev.has(name)) return prev;
    const next = new Set(prev);
    next.add(name);
    return next;
  });
  const solo = isShots && phones.length === 0;

  let visual = null;
  if (isShots && phones.length > 0) {
    visual = (
      <div className={`ftp-phones n${phones.length}`}>
        {phones.map((f) => (
          <figure key={f.shot} className="ftp-phone">
            <div className="ftp-phone__frame">
              <Shot src={shotSrc(f.shot)} alt={f.caption || f.t} onMissing={() => markMissing(f.shot)} />
            </div>
            <figcaption>{f.caption || f.t}</figcaption>
          </figure>
        ))}
      </div>
    );
  } else if (c.visual === 'mix') visual = <MixArt />;
  else if (c.visual === 'lyrics') visual = <LyricsArt />;
  else if (c.visual === 'money') visual = <MoneyArt />;
  else if (c.visual === 'anywhere') visual = <AnywhereArt />;
  else if (c.visual === 'themes') visual = <ThemesArt preview={preview} onPick={onPick} />;
  else if (c.visual === 'spec') visual = <SpecArt />;

  const n = String(index + 1).padStart(2, '0');
  return (
    <section
      id={`features-${c.id}`}
      className="ftp-ch"
      ref={sectionRef}
      data-index={index}
      aria-labelledby={`features-${c.id}-title`}
    >
      <div className={`ftp-ch__grid ${index % 2 ? 'is-flip' : ''} ${solo ? 'is-solo' : ''}`}>
        {visual && <div className="ftp-ch__visual">{visual}</div>}
        <div className="ftp-ch__text">
          <p className="ftp-ch__kicker"><span>{n}</span>{c.kicker}</p>
          <h2 id={`features-${c.id}-title`} className="ftp-h2"><Title title={c.title} em={c.em} /></h2>
          <p className="ftp-ch__blurb">{c.blurb}</p>
          <ul className="ftp-feats">
            {big.map((f) => <Feature key={f.t} f={f} big withThumb={!isShots} />)}
          </ul>
        </div>
      </div>

      {c.ladder && <Ladder />}

      {rest.length > 0 && (
        <div className="ftp-also">
          <p className="ftp-label">Also in this chapter</p>
          <ul className="ftp-also__grid">
            {rest.map((f) => <Feature key={f.t} f={f} withThumb />)}
          </ul>
        </div>
      )}
    </section>
  );
};

// ── The page ────────────────────────────────────────────────────────

const FeaturesPage = () => {
  usePageTitle('Every feature · Unis Music');
  const { user } = useAuth();
  // -1: the opening, tracklist or ending is on screen (the chapter bar hides).
  const [current, setCurrent] = useState(-1);
  const [preview, setPreview] = useState(null);
  const sections = useRef([]);
  const tracklist = useRef(null);
  const ending = useRef(null);
  const total = FEATURE_CHAPTERS.length;

  const scrollTo = useCallback((el) => {
    el?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }, []);

  const goTo = useCallback((i) => {
    const n = Math.max(0, Math.min(total - 1, i));
    setCurrent(n);
    scrollTo(sections.current[n]);
  }, [scrollTo, total]);

  // The chapter bar follows whichever chapter crosses the upper part of the screen.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) setCurrent(Number(e.target.dataset.index));
      });
    }, { rootMargin: '-35% 0px -60% 0px' });
    [tracklist.current, ...sections.current, ending.current].forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  // Previewing a theme re-colours only this page.
  const style = useMemo(() => {
    if (!preview) return undefined;
    const s = SWATCHES.find((x) => x.id === preview);
    return { '--ftp-accent': s.hex, '--ftp-ink': s.ink, '--ftp-on': s.darkText ? '#1a1300' : '#fff' };
  }, [preview]);

  const at = Math.max(0, current);
  const chapter = FEATURE_CHAPTERS[at];
  const progress = `${Math.round(((at + 1) / total) * 100)}%`;

  // The bar is fixed to the screen, so it lives directly in #root (where the
  // theme colours are) rather than inside the page, whose layout would pin it.
  const bar = (
    <nav className={`ftp-bar ${current >= 0 ? 'is-on' : ''}`} style={style} aria-label="Chapters">
      <div className="ftp-bar__inner">
        <span className="ftp-bar__n" aria-hidden="true">{String(at + 1).padStart(2, '0')}</span>
        <div className="ftp-bar__text" aria-live="polite">
          <span className="ftp-bar__of">Chapter {at + 1} of {total}</span>
          <span className="ftp-bar__title">{chapter.title}</span>
        </div>
        <button type="button" className="ftp-bar__btn" onClick={() => goTo(at - 1)} disabled={at === 0} aria-label="Previous chapter">
          <Icon d={['M15 6l-6 6 6 6']} size={20} />
        </button>
        <button type="button" className="ftp-bar__btn ftp-bar__btn--next" onClick={() => goTo(at + 1)} disabled={at === total - 1} aria-label="Next chapter">
          <Icon d={['M9 6l6 6-6 6']} size={20} />
        </button>
        <button type="button" className="ftp-bar__btn" onClick={() => scrollTo(tracklist.current)} aria-label="All chapters">
          <Icon d={['M4 7h11', 'M4 12h11', 'M4 17h7', 'M21 16.5V6l-2 1']} size={20} />
        </button>
      </div>
      <div className="ftp-bar__progress"><span style={{ width: progress }} /></div>
    </nav>
  );
  const host = typeof document !== 'undefined' ? document.getElementById('root') : null;

  return (
    <Layout>
      <div className="ftp" style={style}>
        <header className="ftp-hero">
          <div className="ftp-hero__text">
            <p className="ftp-kicker">Features</p>
            <h1 className="ftp-h1">The music next door, <em>ranked by</em> the people next door.</h1>
            <p className="ftp-hero__sub">
              Unis is where Harlem’s artists get heard, voted up and paid, and where listeners earn
              for bringing people in. Here’s everything it does.
            </p>
            <div className="ftp-actions">
              {user ? (
                <Link to="/" className="ftp-btn">Open Unis</Link>
              ) : (
                <Link to="/join" className="ftp-btn">Join Unis</Link>
              )}
              <button type="button" className="ftp-btn ftp-btn--ghost" onClick={() => scrollTo(tracklist.current)}>
                See the tracklist
              </button>
            </div>
            <p className="ftp-hero__stats">
              <b>{FEATURE_COUNT}</b> features · <b>{total}</b> chapters · one app
            </p>
          </div>
          <div className="ftp-fan" aria-hidden="true">
            {HERO_SHOTS.map((s, i) => (
              <div key={s.src} className={`ftp-fan__phone ftp-fan__phone--${i}`}>
                <Shot src={s.src} alt="" />
              </div>
            ))}
          </div>
        </header>

        <nav className="ftp-tracks" ref={tracklist} data-index="-1" aria-labelledby="features-tracklist">
          <p className="ftp-kicker">The tracklist</p>
          <h2 id="features-tracklist" className="ftp-tracks__title">{inWords(total)} chapters, one app.</h2>
          <ol className="ftp-tracks__list">
            {FEATURE_CHAPTERS.map((c, i) => (
              <li key={c.id}>
                <button type="button" className="ftp-track" onClick={() => goTo(i)}>
                  <span className="ftp-track__n">{String(i + 1).padStart(2, '0')}</span>
                  <span className="ftp-track__title"><Title title={c.title} em={c.em} /></span>
                  {c.features.some((f) => f.isNew) && <NewTag small />}
                  <span className="ftp-track__count">{c.features.length} features</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        {FEATURE_CHAPTERS.map((c, i) => (
          <Chapter
            key={c.id}
            c={c}
            index={i}
            sectionRef={(el) => { sections.current[i] = el; }}
            preview={preview}
            onPick={(s) => setPreview(s.id)}
          />
        ))}

        <footer className="ftp-end" ref={ending} data-index="-1">
          <p className="ftp-end__kicker">That’s the whole album.</p>
          <h2 className="ftp-h2">Hear Harlem first.</h2>
          <p className="ftp-end__sub">
            {user
              ? 'Want the rules behind votes, wins and payouts? They’re all in the Help center.'
              : 'Make your account now and your area is ready the day Unis opens.'}
          </p>
          <div className="ftp-actions ftp-actions--center">
            {user ? <Link to="/" className="ftp-btn">Open Unis</Link> : <Link to="/join" className="ftp-btn">Join Unis</Link>}
            <Link to="/help" className="ftp-btn ftp-btn--ghost">Read the Help center</Link>
          </div>
          <p className="ftp-end__mail">Questions? <a href="mailto:support@unismusic.com">support@unismusic.com</a></p>
        </footer>

        {host ? createPortal(<div className="ftp-bar-host">{bar}</div>, host) : bar}
      </div>
    </Layout>
  );
};

export default FeaturesPage;

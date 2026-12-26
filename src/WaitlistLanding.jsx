// ─────────────────────────────────────────────────────────────────────────────
// The waitlist page: /waitlist (public, no app chrome)
//
// For people outside Harlem. They arrive from "Not in Harlem? Join the
// waitlist" on the Coming Soon page, the sign-up wizard, the Find page, and
// friends' share links (/waitlist?ref=CODE).
//
// The map is the page: the Find page's map (map/UnisMap.jsx), brighter where an
// area is closer to opening, gold where Unis is open. Tap down to an area, or
// type a ZIP and it flies there. The card beside it (under it on a phone) says
// how many people have joined and what happens next.
//
// Two rules, both in utils/waitlistCount.js and enforced by the server:
//   - every area opens at 1,000 sign-ups
//   - a count under 100 is never given; the page says "Under 100"
//
// "Join" opens the form at /waitlist/join, carrying the friend's ?ref code, the
// ZIP typed here (or the ?area picked on the map) and ?type=artist.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import usePageTitle from './hooks/usePageTitle';
import useAreaMap from './hooks/useAreaMap';
import useRegionProgress from './hooks/useRegionProgress';
import useWaitlistAreas from './hooks/useWaitlistAreas';
import useZipPlace from './hooks/useZipPlace';
import UnisMap from './map/UnisMap';
import { US_STATES } from './map/geometry/usStates';
import AreaBars from './components/AreaBars';
import UnisWordmark from './components/UnisWordmark';
import { cleanZip } from './utils/harlemZips';
import { OPENS_AT, countLabel, hasCount, nextLine, num, percentOf } from './utils/waitlistCount';
import './waitlistLanding.scss';

const RESIDENT = '/login?signup=1';

const cleanRef = (raw) => (raw || '').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase().slice(0, 40);
// On the map the city around it is in view, so "East Side, Buffalo" is "East Side".
const shortName = (name) => String(name || '').split(', ')[0];
// Every lit area is clearly lit; the brightest are nearly there.
const heatOf = (count) => (hasCount(count) ? 0.15 + 0.85 * (percentOf(count) / 100) : 0);

const Icon = ({ d }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

const VISITOR = [
  ['Listen to everything', 'Every song, free.', 'M4 14v-2a8 8 0 0116 0v2M4 14h3v6H5a1 1 0 01-1-1zM20 14h-3v6h2a1 1 0 001-1z'],
  ['Vote in the Unis race', 'The one contest open to everybody.', 'M5 12l4.5 4.5L19 7'],
  ['Make playlists', 'Like songs and keep them.', 'M4 6h11M4 11h11M4 16h7M18 9v8m0 0a2.5 2.5 0 11-2.5-2.5'],
  ['Follow and message', 'Reach artists, comment on songs.', 'M4 5h16v11H9l-5 4z'],
];

const QUESTIONS = [
  ['Can I really use Unis if I don’t live in Harlem?',
    'Yes. You join as a visitor: listen, like, make playlists, follow, comment, message, and vote in the Unis race. On busy days we let visitors in a few at a time. Your spot is held, and we email you the moment you’re in.'],
  ['Do I need a code?',
    'Yes. Everyone hears about Unis from someone, and that person gets the credit. Ask whoever told you for theirs.'],
  ['Can I join as a listener and switch to artist?',
    'No. The choice is permanent, so if you make music, join as an artist.'],
  ['What does it cost?', 'Joining is free, and so is listening.'],
];

const WaitlistLanding = () => {
  usePageTitle('Bring Unis to your area · Unis Music');
  const [params] = useSearchParams();
  const ref = cleanRef(params.get('ref'));

  const map = useAreaMap();
  const { goChain, goCountry } = map;
  const areas = useWaitlistAreas();
  const [zip, setZip] = useState('');
  const { place, status: zipStatus } = useZipPlace(zip);
  // True while the card is about the ZIP they typed; a tap on the map ends it.
  const [byZip, setByZip] = useState(false);
  const heroRef = useRef(null);
  const chipsRef = useRef(null);

  // A full ZIP flies the map to its area.
  useEffect(() => {
    if (!place) return;
    setByZip(true);
    if (place.chain?.length) goChain(place.chain);
    else goCountry();
  }, [place, goChain, goCountry]);

  const tapped = (go) => (...args) => { setByZip(false); go(...args); };
  const goState = tapped(map.goState);
  const goInto = tapped(map.goInto);
  const goCrumb = tapped(map.goCrumb);

  // Keep the picked name in view in the row under the map.
  const selectedId = map.selected?.jurisdictionId || null;
  useEffect(() => {
    const row = chipsRef.current;
    const chip = selectedId && row?.querySelector('[aria-pressed="true"]');
    if (chip) row.scrollTo?.({ left: chip.offsetLeft - 60, behavior: 'smooth' });
  }, [selectedId, map.children]);

  /* ------------------------------------------------- what the card is about */
  const zipPlace = byZip ? place : null;
  // The map may not have this ZIP's area yet (most states aren't redrawn), so
  // its count comes by name.
  const offMap = Boolean(zipPlace && (zipPlace.chain?.length || 0) < 2);
  const { progress } = useRegionProgress(offMap ? zipPlace.stateCode : '', offMap ? zipPlace.name : '');

  const here = map.here;
  const isOpen = zipPlace ? zipPlace.open : map.isOpen;
  const isArea = Boolean(zipPlace || map.selected);
  const name = zipPlace ? zipPlace.name : here?.name || '';
  const said = shortName(name);
  const inside = zipPlace
    ? (offMap ? zipPlace.stateName : zipPlace.chain[zipPlace.chain.length - 2].name)
    : map.stack[map.stack.length - 1]?.name;
  const count = offMap ? progress?.signupCount ?? null : areas.counts[here?.jurisdictionId] ?? null;

  const joinHref = ({ type, area = true } = {}) => {
    const q = new URLSearchParams();
    if (ref) q.set('ref', ref);
    if (zipPlace) q.set('zip', zipPlace.zipCode);
    else if (area && map.selected && !isOpen) q.set('area', map.selected.jurisdictionId);
    if (type) q.set('type', type);
    const s = q.toString();
    return `/waitlist/join${s ? `?${s}` : ''}`;
  };

  /* --------------------------------------------------------- what's on the map */
  const stateHeat = useMemo(
    () => Object.fromEntries(Object.entries(areas.states).map(([state, n]) => [state, heatOf(n)])),
    [areas.states],
  );

  // The picked area is drawn last, so its outline isn't cut by its neighbours',
  // and always lit enough to stand out.
  const territories = useMemo(() => map.children.map((j) => ({
    ...j,
    label: shortName(j.name),
    heat: Math.max(heatOf(areas.best[j.jurisdictionId]), j.jurisdictionId === selectedId ? 0.3 : 0),
    sub: map.open.ids.has(j.jurisdictionId) ? 'Open' : countLabel(areas.counts[j.jurisdictionId]),
  })).sort((a, b) => Number(a.jurisdictionId === selectedId) - Number(b.jurisdictionId === selectedId)),
  [map.children, map.open, areas, selectedId]);

  const onPath = (j) => map.open.pathIds.has(j.jurisdictionId);
  const chips = map.stack.length
    ? [...map.children]
      .sort((a, b) => Number(onPath(b)) - Number(onPath(a)) || a.name.localeCompare(b.name))
      .map((j) => ({
        key: j.jurisdictionId, name: shortName(j.name), gold: onPath(j),
        on: j.jurisdictionId === selectedId, go: () => goInto(j),
      }))
    : [...US_STATES]
      .sort((a, b) => Number(map.open.liveStates.includes(b.name)) - Number(map.open.liveStates.includes(a.name))
        || a.name.localeCompare(b.name))
      .map((s) => ({ key: s.name, name: s.name, gold: map.open.liveStates.includes(s.name), on: false, go: () => goState(s.name) }));

  const crumbs = ['United States', ...map.stack.map((s) => s.name), ...(map.selected ? [map.selected.name] : [])];

  const fromList = (c) => {
    if (!c.jurisdictionId) return;
    tapped(map.goId)(c.jurisdictionId);
    heroRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  let zipHelp = 'The map takes you there. We never show your ZIP to anyone.';
  if (zipStatus === 'loading') zipHelp = 'Finding your area…';
  if (zipStatus === 'unknown') zipHelp = 'We don’t know that ZIP code. Check it and try again.';
  if (zipStatus === 'error') zipHelp = 'We couldn’t look that up just now. Try again in a moment.';
  if (place) zipHelp = `You’re in ${place.name}.`;

  let line = 'Tap the map, or type your ZIP, to find your area.';
  if (isOpen) line = 'Live here? Sign up as a resident and vote in its races. Live somewhere else? Find your area on the map.';
  else if (isArea) line = nextLine(said, count);
  else if (here) {
    line = map.children.length
      ? `${num(map.children.length)} ${map.children.length === 1 ? 'place' : 'places'} to choose from here. Pick yours.`
      : `Type your ZIP to find your own area in ${said}.`;
  }

  return (
    <div className="wq">
      <header className="wq-top">
        <Link to="/" className="wq-top__logo" aria-label="Unis home"><UnisWordmark height={30} decorative /></Link>
        <nav aria-label="Waitlist page">
          <a className="wq-top__wide" href="#today">What you get</a>
          <a className="wq-top__wide" href="#artists">For artists</a>
          <Link to="/login">Sign in</Link>
        </nav>
      </header>

      <main>
        <section className="wq-hero" ref={heroRef} aria-label="Find your area">
          <div className="wq-hero__side">
            <div className="wq-intro">
              <h1>Where should Unis open <em>next?</em></h1>
              <p>
                Unis is where a neighborhood votes on its own music. Harlem goes first.
                Your area opens when enough of you want it.
              </p>
              <div className="wq-zip">
                <label htmlFor="wq-zip">Your ZIP code</label>
                <input id="wq-zip" type="text" inputMode="numeric" autoComplete="postal-code" placeholder="11216"
                  value={zip} aria-describedby="wq-zip-help" aria-invalid={zipStatus === 'unknown'}
                  onChange={(e) => setZip(cleanZip(e.target.value))} />
                <p id="wq-zip-help" aria-live="polite">{zipHelp}</p>
              </div>
            </div>

            <section className={`wq-card ${isOpen ? 'is-open' : ''}`} aria-live="polite" aria-label="Selected place">
              {isOpen && (
                <div>
                  <p className="wq-card__kicker">Open</p>
                  <h2>{said} is open</h2>
                </div>
              )}
              {!isOpen && name && (
                <div className="wq-card__top">
                  <div>
                    <p className="wq-card__kicker">{isArea ? inside : 'All of'}</p>
                    <h2>{said}</h2>
                  </div>
                  <p className="wq-card__count">
                    <b>{countLabel(count)}</b>
                    {!isArea ? 'waiting' : hasCount(count) ? `of ${num(OPENS_AT)}` : 'so far'}
                  </p>
                </div>
              )}
              {!name && (
                <p className="wq-card__lead">
                  {hasCount(areas.total)
                    ? `${num(areas.total)} people are waiting across the country`
                    : 'Harlem is open. Yours could be next.'}
                </p>
              )}
              {isArea && !isOpen && hasCount(count) && <AreaBars count={count} />}
              <p className="wq-card__line">{map.error || line}</p>
              {ref && !isOpen && <p className="wq-card__ref">Invited with code <b>{ref}</b></p>}
              {isOpen
                ? <Link className="wq-btn wq-btn--gold" to={RESIDENT}>Sign up as a resident</Link>
                : <Link className="wq-btn" to={joinHref()}>{isArea ? `Join for ${said}` : 'Join the waitlist'}</Link>}
            </section>
          </div>

          <div className="wq-mapcol">
            <nav className="wq-crumbs" aria-label="Where you are on the map">
              {crumbs.map((c, i) => (i === crumbs.length - 1
                ? <b key={`${c}-${i}`} aria-current="page">{shortName(c)}</b>
                : (
                  <React.Fragment key={`${c}-${i}`}>
                    <button type="button" onClick={() => goCrumb(i)}>{shortName(c)}</button>
                    <span aria-hidden="true">›</span>
                  </React.Fragment>
                )))}
            </nav>
            <div className="wq-legend" aria-hidden="true">
              <span><i className="is-open" />Open</span>
              <span><i className="is-heat" />Closer to opening</span>
            </div>
            <div className="wq-map">
              <UnisMap
                bare
                selectedPad={0.75}
                mode={map.mode}
                focusState={map.focusState}
                territories={territories}
                selectedId={selectedId}
                stateHeat={stateHeat}
                liveStates={map.open.liveStates}
                liveTerritories={map.children.filter(onPath).map((j) => j.name)}
                onStateSelect={goState}
                onTerritorySelect={goInto}
                loading={map.loading}
              />
            </div>
            <div className="wq-chips" ref={chipsRef} role="group" aria-label="Places on the map">
              {chips.map((c) => (
                <button key={c.key} type="button" aria-pressed={c.on} className={c.gold ? 'is-gold' : ''} onClick={c.go}>
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="wq-sec wq-wrap" id="today" aria-labelledby="wq-today">
          <h2 id="wq-today" className="wq-h2">You don’t have to wait to <em>use it.</em></h2>
          <p className="wq-lede">
            Joining makes you a visitor. You hear everything on Unis from wherever you live, while your area fills up.
          </p>
          <div className="wq-two">
            <div className="wq-panel">
              <h3>As a visitor</h3>
              <ul className="wq-can">
                {VISITOR.map(([title, text, d]) => (
                  <li key={title}><Icon d={d} /><div><b>{title}</b><p>{text}</p></div></li>
                ))}
              </ul>
            </div>
            <div className="wq-panel wq-panel--gold">
              <h3>When your area opens</h3>
              <ul>
                <li><b>Your own charts and winners</b><p>Named after where you live.</p></li>
                <li><b>Your vote decides them</b><p>Only residents vote in a local race.</p></li>
                <li><b>Artists can upload</b><p>And race on day one.</p></li>
              </ul>
            </div>
          </div>
        </section>

        <section className="wq-sec wq-wrap wq-race" aria-labelledby="wq-race">
          <div>
            <h2 id="wq-race" className="wq-h2">
              {areas.closest.length ? <>Closest to <em>opening</em></> : <>How an area <em>opens</em></>}
            </h2>
            <p className="wq-lede">
              Every area needs {num(OPENS_AT)} people. Once it gets there it’s in line, and we open them one at a time.
            </p>
            <p className="wq-race__code">
              <b>You get a code when you join.</b> Everyone who uses it brings their area closer, and you get the credit.
            </p>
          </div>
          {areas.closest.length ? (
            <ol className="wq-rows">
              {areas.closest.map((c, i) => {
                const row = (
                  <>
                    <span className="wq-row__rank">{i + 1}</span>
                    <span className="wq-row__name"><b>{c.name}</b>{c.inside}</span>
                    <span className="wq-row__track" aria-hidden="true"><i style={{ width: `${percentOf(c.count)}%` }} /></span>
                    <span className="wq-row__count"><b>{num(c.count)}</b> of {num(OPENS_AT)}</span>
                  </>
                );
                return (
                  <li key={c.jurisdictionId || `${c.inside}-${c.name}`}>
                    {c.jurisdictionId
                      ? <button type="button" className="wq-row" onClick={() => fromList(c)}>{row}</button>
                      : <div className="wq-row">{row}</div>}
                  </li>
                );
              })}
            </ol>
          ) : (
            <ol className="wq-steps">
              <li><b>People join</b><p>Your ZIP counts you toward the area you live in.</p></li>
              <li><b>It reaches {num(OPENS_AT)}</b><p>That’s enough people for a real race.</p></li>
              <li><b>Unis opens there</b><p>Its own charts, its own winners, its own artists.</p></li>
            </ol>
          )}
        </section>

        <section className="wq-artists" id="artists" aria-labelledby="wq-artists">
          <div className="wq-wrap">
            <div>
              <h2 id="wq-artists" className="wq-h2">You make music? Get in line <em>first.</em></h2>
              <p>
                Join as an artist now. You’ll upload your songs when your area opens, so there’s nothing to upload today.
              </p>
              <Link className="wq-btn wq-btn--flip" to={joinHref({ type: 'artist' })}>Join as an artist</Link>
            </div>
            <ol>
              <li><b>Today</b><span>Your artist name is held, and you get a code for your fans.</span></li>
              <li><b>While it fills</b><span>Every fan who joins with your code moves your area closer, and you get the credit.</span></li>
              <li><b>Opening day</b><span>Upload your songs and race for the first number one your area has ever had.</span></li>
            </ol>
          </div>
        </section>

        <section className="wq-sec wq-wrap wq-faq" aria-labelledby="wq-faq">
          <h2 id="wq-faq" className="wq-h2">Before you join</h2>
          {QUESTIONS.map(([q, a], i) => (
            <details key={q} open={i === 0}>
              <summary>{q}<span aria-hidden="true">+</span></summary>
              <p>{a}</p>
            </details>
          ))}
        </section>

        <section className="wq-final wq-wrap">
          <h2 className="wq-h2">{isArea && !isOpen ? `${said} needs you.` : 'Put your area on the map.'}</h2>
          <Link className="wq-btn" to={joinHref()}>{isArea && !isOpen ? `Join for ${said}` : 'Join the waitlist'}</Link>
        </section>
      </main>

      <footer className="wq-foot wq-wrap">
        <span>&copy; {new Date().getFullYear()} Unis Music Corporation</span>
        <nav aria-label="Legal">
          <Link to="/help">Help</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/privacy">Privacy</Link>
        </nav>
      </footer>
    </div>
  );
};

export default WaitlistLanding;

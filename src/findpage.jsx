import React, { useState, useContext, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from './layout';
import AdSlot from './components/AdSlot';
import backimage from './assets/randomrapper.jpeg';
import { PlayerContext } from './context/playercontext';
import { apiCall } from './components/axiosInstance';
import { useFeedback } from './context/FeedbackContext';
import UnisMap from './map/UnisMap';
import { CANONICAL_GENRES } from './utils/idMappings';
import FindBoard from './FindBoard';
import { US_STATES } from './map/geometry/usStates';
import { unisIdFrom } from './utils/unisRace';
import { fetchStandings, describeBoard, playEntry } from './utils/standings';
import './findpage.scss';

/**
 * FindPage — territory discovery.
 *
 * The map and the chart share one panel, side by side (stacked on a phone), so
 * a new visitor sees both at once. The chart is never blank: before anyone
 * taps, it shows the Unis-wide race, across every genre.
 *
 * The map here is src/map/UnisMap.jsx, which replaced leaflet, react-leaflet,
 * react-simple-maps and topojson-client. There is no tile provider, no API
 * key, no attribution requirement, and nothing fetched from a third party at
 * render time. State outlines ship pre-projected in the bundle; jurisdiction
 * polygons come from our own API and are projected into the same coordinate
 * system on arrival.
 */

/*
 * Which places are open comes from the backend, never from this file.
 * GET /v1/jurisdictions/open returns every jurisdiction whose voting_enabled
 * flag is on, each with its chain from the root down to itself:
 *   [{ jurisdictionId, name, chain: [{ jurisdictionId, name }, ...] }]
 * Opening a neighborhood is a one-line UPDATE in Supabase; nothing here changes.
 *
 *   open      the jurisdiction itself is open (live dot, charts)
 *   on a path the jurisdiction is open or sits above an open one. A state is
 *             live when it is on a path.
 */

function buildOpenIndex(list) {
  const openIds = new Set();
  const openNames = [];
  const pathIds = new Set();
  const pathNames = new Set();
  for (const o of list) {
    openIds.add(o.jurisdictionId);
    openNames.push(o.name);
    for (const link of o.chain || []) {
      pathIds.add(link.jurisdictionId);
      pathNames.add(link.name);
    }
  }
  const liveStates = US_STATES.map((st) => st.name).filter((n) => pathNames.has(n));
  return { list, openIds, openNames, pathIds, pathNames, liveStates, unisId: unisIdFrom(list) };
}

const EMPTY_OPEN = buildOpenIndex([]);

/**
 * The one open place at or below `id`, and the steps to reach it.
 *   { target, steps }  steps run from just below `id` down to target; empty
 *                      when `id` is itself open
 *   null               `id` is not on any open path, or the way down splits
 *                      (two or more open places below it: the visitor picks)
 */
function openTargetBelow(index, id) {
  if (!id || !index.pathIds.has(id)) return null;
  const found = new Map();
  for (const o of index.list) {
    const chain = o.chain || [];
    const at = chain.findIndex((link) => link.jurisdictionId === id);
    if (at === -1) continue;
    const rest = chain.slice(at);
    const hit = rest.findIndex((link) => index.openIds.has(link.jurisdictionId));
    if (hit === -1) continue;
    const target = rest[hit];
    if (!found.has(target.jurisdictionId)) {
      found.set(target.jurisdictionId, { target, steps: rest.slice(1, hit + 1) });
    }
  }
  return found.size === 1 ? [...found.values()][0] : null;
}

/** Pause between levels of the automatic drill-down, so each one is seen. */
const DRILL_STEP_MS = 400;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ROOT_CRUMB = { name: 'United States', jurisdictionId: null, tier: 0 };

// Iterate CANONICAL_GENRES, never GENRE_IDS — the latter carries legacy
// aliases and is what produced the duplicate options in createAccountWizard.
const titleCase = (k) => k.charAt(0).toUpperCase() + k.slice(1);

// GENRE_NAMES is keyed by genre UUID, not by canonical key — looking it up by
// key returns undefined. The label comes from the key itself.
// "All" comes first and is the default: it's the overall race, with its own winner.
const GENRES = [
  { value: 'all', label: 'All' },
  ...CANONICAL_GENRES.map((key) => ({ value: key, label: titleCase(key) })),
];

const NO_TOPS = { artists: [], songs: [], status: null, quiet: false, place: null };

// Places the Charts page covers, by its own keys.
const CHART_PLACES = ['unis', 'harlem', 'uptown-harlem', 'downtown-harlem'];

// Top results come from /v1/awards/standings (utils/standings.js): this
// week, in the selected genre, ranked by the same formula that decides
// awards. Changing the genre pill refetches for the place on screen.

const shortName = (name) => String(name || '').split(', ')[0];

const FindPage = () => {
  const navigate = useNavigate();
  const feedback = useFeedback();
  const { requestPlay } = useContext(PlayerContext);

  const [navigationStack, setNavigationStack] = useState([ROOT_CRUMB]);
  const [currentJurisdictions, setCurrentJurisdictions] = useState([]);
  const [selectedJurisdiction, setSelectedJurisdiction] = useState(null);
  const [focusState, setFocusState] = useState(null);

  // The top three songs and artists for the place on screen, this week.
  const [rawTops, setRawTops] = useState(NO_TOPS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [genre, setGenre] = useState('all');
  const genreRef = useRef(genre);
  const lastTopsRef = useRef(null); // { id, name } of the place the chart is about
  const [isAnimating, setIsAnimating] = useState(false);
  const [spotlight, setSpotlight] = useState(null); // state lit during a random spin

  const spinTimer = useRef(null);
  const unmountedRef = useRef(false);

  // Open places, from the backend (see buildOpenIndex).
  const [openIndex, setOpenIndex] = useState(EMPTY_OPEN);
  const openPromiseRef = useRef(null);

  // True while the map walks itself down to the open neighborhood. Taps are
  // ignored until it lands.
  const drillingRef = useRef(false);
  const [drilling, setDrilling] = useState(false);

  /* ------------------------------------------------------------- helpers */

  const isOpen = (j) => Boolean(j && openIndex.openIds.has(j.jurisdictionId));

  // Tapping a place Unis hasn't opened yet. The app-wide toast carries it now,
  // with the same "Join the waitlist" way out.
  const showComingSoonToast = useCallback(
    (name) => {
      feedback.info(`Unis isn't in ${name} yet`, {
        id: 'findpage-coming-soon',
        action: { label: 'Join the waitlist', onClick: () => navigate('/waitlist') },
      });
    },
    [feedback, navigate]
  );

  useEffect(() => {
    unmountedRef.current = false; // development mode mounts a page twice
    return () => {
      unmountedRef.current = true;
      if (spinTimer.current) clearInterval(spinTimer.current);
    };
  }, []);

  /** Loads the open list once. Resolves to the index, or null if it failed. */
  const loadOpenIndex = useCallback(() => {
    if (!openPromiseRef.current) {
      openPromiseRef.current = apiCall({ method: 'get', url: '/v1/jurisdictions/open' })
        .then((res) => {
          const index = buildOpenIndex(Array.isArray(res?.data) ? res.data : []);
          if (!unmountedRef.current) setOpenIndex(index);
          return index;
        })
        .catch((err) => {
          console.error('[findpage] open jurisdictions fetch failed:', err?.message || err);
          openPromiseRef.current = null; // try again on the next click
          return null;
        });
    }
    return openPromiseRef.current;
  }, []);


  /* ------------------------------------------------------------- the API */

  const fetchChildren = useCallback(async (jurisdictionId) => {
    try {
      const res = await apiCall({
        method: 'get',
        url: `/v1/jurisdictions/${jurisdictionId}/children/detailed`,
      });
      return res.data || [];
    } catch (err) {
      console.warn(`[findpage] children/detailed failed for ${jurisdictionId}:`, err?.message || err);
      try {
        const fallback = await apiCall({
          method: 'get',
          url: `/v1/jurisdictions/${jurisdictionId}/children`,
        });
        return (fallback.data || []).map((j) => ({ ...j, hasChildren: true }));
      } catch (fallbackErr) {
        console.error(`[findpage] children fetch failed:`, fallbackErr?.message || fallbackErr);
        return [];
      }
    }
  }, []);

  const fetchTopResultsById = useCallback(
    async (jurisdictionId, name) => {
      setLoading(true);
      setError(null);

      lastTopsRef.current = { id: jurisdictionId, name };
      const wanted = genreRef.current;
      const stale = () => lastTopsRef.current?.id !== jurisdictionId || genreRef.current !== wanted;
      try {
        const [artistBoard, songBoard] = await Promise.all([
          fetchStandings({ type: 'artist', jurisdictionId, genre: wanted, period: 'weekly', limit: 3 }),
          fetchStandings({ type: 'song', jurisdictionId, genre: wanted, period: 'weekly', limit: 3 }),
        ]);
        // A newer place or genre was asked for while this was loading.
        if (stale()) return;

        // Before anyone scores, the board still ranks by all-time score. Show
        // that rather than nothing, without calling it "this week".
        const scored = (board) => board.entries.filter((e) => e.points > 0);
        const quiet = scored(artistBoard).length === 0 && scored(songBoard).length === 0;
        const rows = (board) => (quiet ? board.entries : scored(board));

        setRawTops({
          place: name,
          quiet,
          status: describeBoard(songBoard),
          artists: rows(artistBoard).map((a) => ({
            id: a.id,
            rank: a.rank,
            name: a.name,
            votes: a.points,
            movement: a.movement,
            isNew: a.isNew,
            artwork: a.artwork,
          })),
          songs: rows(songBoard).map((t) => ({
            id: t.id,
            rank: t.rank,
            title: t.name,
            artist: t.artistName || 'Unknown',
            artistId: t.artistId,
            votes: t.points,
            movement: t.movement,
            isNew: t.isNew,
            fileUrl: t.fileUrl,
            artwork: t.artwork,
          })),
        });
        setLoading(false);
      } catch (err) {
        console.error('[findpage] standings fetch failed:', err?.message || err);
        if (stale()) return;
        setError('Top results are unavailable right now. Try again in a moment.');
        setRawTops({ ...NO_TOPS, place: name });
        setLoading(false);
      }
    },
    []
  );

  // Genre changed: refetch the place on screen in the new genre.
  useEffect(() => {
    genreRef.current = genre;
    const last = lastTopsRef.current;
    if (last) fetchTopResultsById(last.id, last.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genre]);

  /** No charts to show (a closed place, or a place where the way down splits). */
  const clearTops = useCallback(() => {
    lastTopsRef.current = null;
    setRawTops(NO_TOPS);
    setLoading(false);
  }, []);

  // The whole country on screen: the Unis-wide race. If the backend doesn't
  // name one, the widest open place stands in, so the chart is never blank.
  const showNational = useCallback(async () => {
    const index = await loadOpenIndex();
    if (unmountedRef.current || lastTopsRef.current) return;
    const first = index?.list?.[0];
    if (index?.unisId) fetchTopResultsById(index.unisId, 'Unis');
    else if (first) fetchTopResultsById(first.jurisdictionId, first.name);
    else {
      setError('The map could not load right now. Try again in a moment.');
      setLoading(false);
    }
  }, [loadOpenIndex, fetchTopResultsById]);

  useEffect(() => {
    showNational();
  }, [showNational]);

  /**
   * Walks the map down one level at a time to an open neighborhood, so the
   * visitor sees where it is instead of tapping through every level.
   * `siblings` are the places on screen now (they hold the full map data for
   * the first step); `steps` come from openTargetBelow. The last step's charts
   * are loaded on arrival.
   */
  const autoDrill = useCallback(
    async (siblings, steps) => {
      if (!steps.length) return;
      drillingRef.current = true;
      setDrilling(true);
      setLoading(true);
      let onScreen = siblings;
      try {
        for (let i = 0; i < steps.length; i += 1) {
          const step = steps[i];
          const isTarget = i === steps.length - 1;
          await wait(DRILL_STEP_MS);
          if (unmountedRef.current) return;

          const full = onScreen.find((j) => j.jurisdictionId === step.jurisdictionId) || step;
          setSelectedJurisdiction(full);

          const [children] = await Promise.all([
            full.hasChildren === false ? Promise.resolve([]) : fetchChildren(step.jurisdictionId),
            isTarget ? fetchTopResultsById(step.jurisdictionId, step.name) : Promise.resolve(),
          ]);
          if (unmountedRef.current) return;

          if (children.length > 0) {
            setNavigationStack((prev) => [
              ...prev,
              { name: step.name, jurisdictionId: step.jurisdictionId, tier: prev[prev.length - 1].tier + 1 },
            ]);
            setCurrentJurisdictions(children);
            onScreen = children;
          }
        }
      } finally {
        drillingRef.current = false;
        if (!unmountedRef.current) setDrilling(false);
      }
    },
    [fetchChildren, fetchTopResultsById]
  );

  /* -------------------------------------------------------- interactions */

  /**
   * Every state is enterable, live or not.
   *
   * Clicking California flies in and draws its regions exactly as New York
   * does, then shows the waitlist panel instead of charts. The point is that a
   * visitor sees their own state already mapped and subdivided — "this is
   * coming" reads very differently when you can see your own neighbourhood
   * outlined than when a click just produces a toast.
   *
   * The difference between live and dormant is depth, not access: a dormant
   * state opens one level and stops there, because that is as far as the
   * geometry goes. See handleTerritorySelect.
   */
  const handleStateSelect = useCallback(
    async (stateName) => {
      if (drillingRef.current || focusState === stateName) return;

      setLoading(true);
      setError(null);

      try {
        const [stateRes, index] = await Promise.all([
          apiCall({
            method: 'get',
            url: `/v1/jurisdictions/byName/${encodeURIComponent(stateName)}`,
          }),
          loadOpenIndex(),
        ]);
        const jurisdiction = stateRes.data?.[0];

        // Without the open list there's no telling live from dormant.
        if (!index) {
          setLoading(false);
          setError('The map could not load right now. Try again in a moment.');
          return;
        }

        // No row at all — nothing to fly to, so say so and stay put.
        if (!jurisdiction) {
          setLoading(false);
          showComingSoonToast(stateName);
          return;
        }

        const isLive = index.pathIds.has(jurisdiction.jurisdictionId);
        const way = isLive ? openTargetBelow(index, jurisdiction.jurisdictionId) : null;
        const opensHere = Boolean(way && way.steps.length === 0);

        // Charts only where there is something to rank: the state itself when
        // it is open. A dormant state, or one where the way down splits, has
        // none; when there's one way down, the drill loads the charts on arrival.
        const [children] = await Promise.all([
          fetchChildren(jurisdiction.jurisdictionId),
          opensHere ? fetchTopResultsById(jurisdiction.jurisdictionId, stateName) : Promise.resolve(),
        ]);

        setFocusState(stateName);
        setNavigationStack([
          ROOT_CRUMB,
          { name: stateName, jurisdictionId: jurisdiction.jurisdictionId, tier: 2 },
        ]);
        setCurrentJurisdictions(children);
        setSelectedJurisdiction(jurisdiction);

        if (way && way.steps.length > 0) {
          await autoDrill(children, way.steps);
        } else if (!opensHere) {
          clearTops();
        }
      } catch (err) {
        console.error('[findpage] state select failed:', err?.message || err);
        setError(`${stateName} could not be loaded. Try again in a moment.`);
        setLoading(false);
      }
    },
    [fetchChildren, fetchTopResultsById, showComingSoonToast, focusState, loadOpenIndex, autoDrill, clearTops]
  );

  const handleTerritorySelect = useCallback(
    async (jurisdiction) => {
      if (drillingRef.current) return;
      const { jurisdictionId, name, hasChildren } = jurisdiction;

      // Select immediately so the camera starts moving before data lands.
      setSelectedJurisdiction(jurisdiction);

      // Inside a dormant state there is only one level of geometry, so a click
      // highlights the region and stops. Descending would fly the camera into
      // an empty frame.
      if (!openIndex.pathNames.has(focusState)) return; // the board shows its sign

      setError(null);

      // Open: its own charts. Above exactly one open place: walk down to it.
      // Closed, or the way down splits: no charts (the panel says why).
      const way = openTargetBelow(openIndex, jurisdictionId);
      const opensHere = Boolean(way && way.steps.length === 0);
      const drillTo = way && way.steps.length > 0 ? way.steps : null;

      if (drillTo) setLoading(true);
      const [children] = await Promise.all([
        hasChildren ? fetchChildren(jurisdictionId) : Promise.resolve([]),
        opensHere ? fetchTopResultsById(jurisdictionId, name) : Promise.resolve(),
      ]);
      if (!opensHere && !drillTo) clearTops();

      // Descend only when there is somewhere to descend to. A leaf stays put
      // and simply becomes the selection — the old build silently ignored
      // leaf clicks, so the map never moved for them.
      if (hasChildren && children.length > 0) {
        setNavigationStack((prev) => [
          ...prev,
          { name, jurisdictionId, tier: prev[prev.length - 1].tier + 1 },
        ]);
        setCurrentJurisdictions(children);
      }

      if (drillTo) await autoDrill(children, drillTo);
    },
    [fetchChildren, fetchTopResultsById, focusState, openIndex, autoDrill, clearTops]
  );

  const resetToNational = useCallback(() => {
    setNavigationStack([ROOT_CRUMB]);
    setCurrentJurisdictions([]);
    setSelectedJurisdiction(null);
    setFocusState(null);
    setRawTops(NO_TOPS);
    lastTopsRef.current = null;
    setError(null);
    setLoading(true);
    showNational();
  }, [showNational]);

  // Going back up never auto-drills, so a visitor can look at New York without
  // being pulled back down to the neighborhood.
  const navigateToCrumb = useCallback(
    async (targetIndex) => {
      if (drillingRef.current) return;
      if (targetIndex >= navigationStack.length - 1) return;

      const target = navigationStack[targetIndex];
      if (target.tier === 0) {
        resetToNational();
        return;
      }

      setNavigationStack(navigationStack.slice(0, targetIndex + 1));

      // Charts for the one open place at or below this level, if there is
      // exactly one. Otherwise none (closed, or the way down splits).
      const way = openTargetBelow(openIndex, target.jurisdictionId);
      const [children] = await Promise.all([
        fetchChildren(target.jurisdictionId),
        way ? fetchTopResultsById(way.target.jurisdictionId, way.target.name) : Promise.resolve(clearTops()),
      ]);
      setCurrentJurisdictions(children);

      try {
        const res = await apiCall({
          method: 'get',
          url: `/v1/jurisdictions/${target.jurisdictionId}`,
        });
        setSelectedJurisdiction(res.data);
      } catch (err) {
        console.warn('[findpage] crumb detail fetch failed:', err?.message || err);
      }
    },
    [navigationStack, fetchChildren, fetchTopResultsById, resetToNational, openIndex, clearTops]
  );

  const handleRandom = useCallback(() => {
    if (isAnimating || drillingRef.current) return;
    setIsAnimating(true);

    // Spin through a few states, then land. Live states (from the open list)
    // are entered; anything else surfaces the waitlist.
    const pool = ['California', 'Texas', 'Georgia', 'Illinois', 'New York', 'Florida'];
    let count = 0;

    spinTimer.current = setInterval(() => {
      count += 1;
      // Light up a different state each tick so the map visibly spins. Without
      // this the button said "Spinning" for 900ms while nothing moved.
      setSpotlight(pool[count % pool.length]);

      if (count >= 8) {
        clearInterval(spinTimer.current);
        setIsAnimating(false);
        const landed = pool[Math.floor(Math.random() * pool.length)];
        setSpotlight(null);
        if (openIndex.pathNames.has(landed)) handleStateSelect(landed);
        else showComingSoonToast(landed);
      }
    }, 110);
  }, [isAnimating, handleStateSelect, showComingSoonToast, openIndex]);

  const handleJurisdictionNavigate = () => {
    const name = rawTops.place;
    if (!name || name === 'Unis') return;
    navigate(`/jurisdiction/${encodeURIComponent(name)}`);
  };

  const handleOpen = (item, kind) => navigate(`/${kind === 'song' ? 'song' : 'artist'}/${item.id}`);

  // Plays are counted by the Player after real listening — never here.
  const handlePlay = useCallback(
    (item, kind) => playEntry(
      kind === 'song'
        ? { type: 'song', id: item.id, name: item.title, artistName: item.artist, artistId: item.artistId, fileUrl: item.fileUrl, artwork: item.artwork }
        : { type: 'artist', id: item.id, name: item.name, artwork: item.artwork },
      requestPlay,
      'findpage'
    ),
    [requestPlay]
  );

  /* ------------------------------------------------------------- derived */

  // The visible three. Genre filtering happens on the server now.
  const topResults = useMemo(
    () => ({ artists: rawTops.artists.slice(0, 3), songs: rawTops.songs.slice(0, 3) }),
    [rawTops]
  );

  const genreLabel = titleCase(genre);

  const mapMode = useMemo(() => {
    if (navigationStack.length <= 1) return 'US';
    if (navigationStack.length === 2) return 'STATE';
    return 'TERRITORY';
  }, [navigationStack]);

  const displayTerritory =
    selectedJurisdiction?.name ||
    navigationStack[navigationStack.length - 1]?.name ||
    'Unis';

  // Not on any open path: nothing here yet.
  const showComingSoonPanel =
    Boolean(selectedJurisdiction) && !openIndex.pathIds.has(selectedJurisdiction.jurisdictionId);

  // On an open path but not open itself, with two or more open places below
  // it: the visitor picks one. (Unreachable while only Harlem is open.)
  const showPickPanel =
    !drilling &&
    Boolean(selectedJurisdiction) &&
    !showComingSoonPanel &&
    !isOpen(selectedJurisdiction) &&
    openTargetBelow(openIndex, selectedJurisdiction.jurisdictionId) === null;

  const chartPlace = String(rawTops.place || '').trim().toLowerCase().replace(/\s+/g, '-');
  const openChart = CHART_PLACES.includes(chartPlace)
    ? () => navigate(`/charts?type=song&period=weekly&genre=${genre}&place=${chartPlace}`)
    : null;

  let boardMode = 'chart';
  if (showComingSoonPanel) boardMode = 'closed';
  else if (drilling || loading) boardMode = 'loading';
  else if (error) boardMode = 'error';
  else if (showPickPanel) boardMode = 'pick';
  else if (!rawTops.place) boardMode = 'loading';

  // While the map walks down, the board names the place it has reached.
  const boardPlace = boardMode === 'chart' || (boardMode === 'loading' && !drilling && lastTopsRef.current)
    ? rawTops.place || lastTopsRef.current?.name || 'Unis'
    : navigationStack.length > 1 ? displayTerritory : 'Unis';

  const retry = () => {
    const last = lastTopsRef.current;
    setError(null);
    if (last) fetchTopResultsById(last.id, last.name);
    else {
      setLoading(true);
      showNational();
    }
  };

  // On the map the city around it is already in view, so "East Side, Buffalo"
  // is labelled "East Side". The path and the chart keep the full name.
  const mapTerritories = useMemo(
    () => currentJurisdictions.map((j) => ({ ...j, label: shortName(j.name) })),
    [currentJurisdictions],
  );

  // The row under the map: open states first, then whatever is on the map.
  const chips = currentJurisdictions.length > 0
    ? currentJurisdictions.map((j) => ({
        key: j.jurisdictionId,
        name: shortName(j.name),
        open: openIndex.pathIds.has(j.jurisdictionId),
        selected: selectedJurisdiction?.jurisdictionId === j.jurisdictionId,
        onClick: () => handleTerritorySelect(j),
      }))
    : navigationStack.length <= 1
      ? openIndex.liveStates.map((n) => ({ key: n, name: n, open: true, selected: false, onClick: () => handleStateSelect(n) }))
      : [];

  // Gold on the map: open places and the ones that lead to them.
  const liveTerritories = currentJurisdictions
    .filter((j) => openIndex.pathIds.has(j.jurisdictionId))
    .map((j) => j.name);

  /* -------------------------------------------------------------- render */

  return (
    <Layout backgroundImage={backimage}>
      <div className="find-page-container">
        <div className="findFilters">
          <div className="genre-seg" role="group" aria-label="Genre">
            {GENRES.map((g) => (
              <button
                key={g.value}
                type="button"
                className={`genre-pill ${genre === g.value ? 'active' : ''}`}
                aria-pressed={genre === g.value}
                onClick={() => setGenre(g.value)}
              >
                {g.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRandom}
            disabled={isAnimating || drilling}
            className="random-button"
          >
            {isAnimating ? 'Spinning' : 'Surprise me'}
          </button>
        </div>

        <div className="fp">
          <section
            className="fp-map"
            aria-label="Map"
            aria-busy={drilling}
            style={drilling ? { pointerEvents: 'none' } : undefined}
          >
            <nav className="crumbs" aria-label="Territory path">
              {navigationStack.map((level, i) => {
                const isLast = i === navigationStack.length - 1;
                return (
                  <span key={`${level.name}-${i}`} className="crumb-group">
                    {isLast ? (
                      <span className="here" aria-current="page">{level.name}</span>
                    ) : (
                      <button type="button" className="crumb" onClick={() => navigateToCrumb(i)}>{level.name}</button>
                    )}
                    {!isLast && <span className="sep" aria-hidden="true">›</span>}
                  </span>
                );
              })}
            </nav>

            <div className="map-frame">
              <UnisMap
                mode={mapMode}
                focusState={focusState}
                spotlight={spotlight}
                territories={mapTerritories}
                selectedId={selectedJurisdiction?.jurisdictionId || null}
                liveStates={openIndex.liveStates}
                liveTerritories={liveTerritories}
                onStateSelect={handleStateSelect}
                onTerritorySelect={handleTerritorySelect}
                loading={drilling}
              />
            </div>

            {/* Also the keyboard way into every place, and the way in when a
                place has no outline to tap. */}
            {chips.length > 0 && (
              <ul className="fp-chips" aria-label="Places">
                {chips.map((c) => (
                  <li key={c.key}>
                    <button
                      type="button"
                      className={`region-chip ${c.open ? 'live' : ''} ${c.selected ? 'selected' : ''}`}
                      aria-pressed={c.selected}
                      onClick={c.onClick}
                    >
                      {c.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="fp-board" aria-live="polite" aria-label="Chart">
            <FindBoard
              mode={boardMode}
              place={boardPlace}
              genre={genre}
              genreLabel={genreLabel}
              tops={{ ...rawTops, ...topResults }}
              canGoDeeper={selectedJurisdiction?.name === focusState && currentJurisdictions.length > 0}
              onPlay={handlePlay}
              onOpen={handleOpen}
              onPlace={rawTops.place && rawTops.place !== 'Unis' ? handleJurisdictionNavigate : null}
              onFullChart={openChart}
              onAllGenres={() => setGenre('all')}
              onWaitlist={() => navigate('/waitlist')}
              onRetry={retry}
            />
          </section>
        </div>

        {/* Ad space (none for Unis Plus) */}
        <AdSlot placement="find" />
      </div>
    </Layout>
  );
};

export default FindPage;

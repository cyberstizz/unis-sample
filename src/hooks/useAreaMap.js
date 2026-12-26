// Where the waitlist's map is looking, and how it gets there. Drives UnisMap on
// /waitlist and /waitlist/join. The Find page has its own (it also walks down to
// the open neighborhood and loads charts).
//
//   stack     the places you're inside, state first: [{ jurisdictionId, name }]
//   children  the places drawn inside the last one
//   selected  the single area picked, or null
//   here      selected, or the last of stack, or null for the whole country
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiCall } from '../components/axiosInstance';
import { US_STATES } from '../map/geometry/usStates';

const COUNTRY = { stack: [], children: [], selected: null };
const slim = (j) => ({ jurisdictionId: j.jurisdictionId, name: j.name });

const fetchChildren = async (id) => {
  const res = await apiCall({ method: 'get', url: `/v1/jurisdictions/${id}/children/detailed` });
  return Array.isArray(res?.data) ? res.data : [];
};

const useAreaMap = () => {
  const [view, setView] = useState(COUNTRY);
  const [open, setOpen] = useState({ ids: new Set(), pathIds: new Set(), liveStates: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const viewRef = useRef(view);
  const turn = useRef(0); // only the newest move may land

  useEffect(() => { viewRef.current = view; }, [view]);
  useEffect(() => () => { turn.current += 1; }, []);

  useEffect(() => {
    let live = true;
    apiCall({ method: 'get', url: '/v1/jurisdictions/open' })
      .then((res) => {
        if (!live) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        const links = list.flatMap((o) => o.chain || []);
        const names = new Set(links.map((l) => l.name));
        setOpen({
          ids: new Set(list.map((o) => o.jurisdictionId)),
          pathIds: new Set(links.map((l) => l.jurisdictionId)),
          liveStates: US_STATES.map((s) => s.name).filter((n) => names.has(n)),
        });
      })
      .catch((err) => console.error('[Waitlist] open places failed:', err?.message || err));
    return () => { live = false; };
  }, []);

  const move = useCallback(async (work) => {
    turn.current += 1;
    const mine = turn.current;
    setLoading(true);
    setError('');
    try {
      const next = await work();
      if (mine === turn.current && next) setView(next);
    } catch (err) {
      console.error('[Waitlist] map move failed:', err?.message || err);
      if (mine === turn.current) setError('The map didn’t load that place. Try again in a moment.');
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }, []);

  const goCountry = useCallback(() => {
    turn.current += 1;
    setLoading(false);
    setError('');
    setView(COUNTRY);
  }, []);

  /** Down a chain of places, state first. The last one is picked on the map. */
  const goChain = useCallback((chain) => move(async () => {
    const way = (chain || []).map(slim);
    if (!way.length) return COUNTRY;
    if (way.length === 1) return { stack: way, children: await fetchChildren(way[0].jurisdictionId), selected: null };
    const stack = way.slice(0, -1);
    const last = way[way.length - 1];
    const children = await fetchChildren(stack[stack.length - 1].jurisdictionId);
    return { stack, children, selected: children.find((c) => c.jurisdictionId === last.jurisdictionId) || last };
  }), [move]);

  const goState = useCallback((name) => move(async () => {
    const res = await apiCall({ method: 'get', url: `/v1/jurisdictions/byName/${encodeURIComponent(name)}` });
    const state = res?.data?.[0];
    if (!state) throw new Error(`no row for ${name}`);
    return { stack: [slim(state)], children: await fetchChildren(state.jurisdictionId), selected: null };
  }), [move]);

  /** A place tapped on the map: go inside it if there's an inside, or pick it. */
  const goInto = useCallback((place) => {
    if (!place.hasChildren) {
      turn.current += 1;
      setLoading(false);
      setView((v) => ({ ...v, selected: place }));
      return;
    }
    move(async () => {
      const { stack, children: around } = viewRef.current;
      const children = await fetchChildren(place.jurisdictionId);
      if (!children.length) return { stack, children: around, selected: place };
      return { stack: [...stack, slim(place)], children, selected: null };
    });
  }, [move]);

  const goCrumb = useCallback((depth) => {
    if (depth <= 0) { goCountry(); return; }
    move(async () => {
      const stack = viewRef.current.stack.slice(0, depth);
      return { stack, children: await fetchChildren(stack[stack.length - 1].jurisdictionId), selected: null };
    });
  }, [move, goCountry]);

  /** Straight to a place known only by its id. */
  const goId = useCallback((id) => {
    let chain = [];
    const looked = move(async () => {
      const res = await apiCall({ method: 'get', url: `/v1/jurisdictions/${id}/breadcrumb` });
      chain = (res?.data || []).filter((j) => j.parentJurisdictionId);
      return null;
    });
    const mine = turn.current;
    looked.then(() => { if (chain.length && mine === turn.current) goChain(chain); });
  }, [move, goChain]);

  const { stack, children, selected } = view;
  const here = selected || stack[stack.length - 1] || null;

  return useMemo(() => ({
    stack, children, selected, here, open, loading, error,
    isOpen: Boolean(here && open.ids.has(here.jurisdictionId)),
    focusState: stack[0]?.name || null,
    // A picked area is always flown to, even one sitting right inside a state.
    mode: !stack.length ? 'US' : stack.length === 1 && !selected ? 'STATE' : 'TERRITORY',
    goCountry, goState, goInto, goCrumb, goChain, goId,
  }), [stack, children, selected, here, open, loading, error, goCountry, goState, goInto, goCrumb, goChain, goId]);
};

export default useAreaMap;

import React, { useState, useEffect, useRef, useCallback, useContext, useMemo } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { buildUrl } from "./utils/buildUrl";
import { apiCall } from "./components/axiosInstance";
import { PlayerContext } from "./context/playercontext"; // requestPlay only. Discover NEVER counts plays; Player.jsx owns the 15s/25% gate.
import { useAuth } from "./context/AuthContext";
import { useFeedback } from "./context/FeedbackContext";
import { JURISDICTION_IDS } from "./utils/idMappings";
import { useTaxonomy, GENRE_ORDER } from "./utils/taxonomy";
import { fetchStandings, playEntry } from "./utils/standings";
import Layout from "./layout";
import AdSlot from "./components/AdSlot";
import { LyricMatchesSection } from "./components/LyricMatches"; // ★ find a song by a line

import "./DiscoverPage.scss";
import { nameOf } from './utils/displayName';

// ─────────────────────────────────────────────────────────────────────────────
// DISCOVER — Scout, Sketch, Ship (Dec 2026, canvas "Unis Discover and the
// paint-fight race").
//
// Browse (no search):
//   "Discover in <place>" with the place as a picker, one search box that
//   searches that place, chips (All · People · Playlists · Songs), then on All:
//     • Browse by sound — big tiles, biggest sound first, real song counts
//     • Rising this week — the place's song standings (falls back to its songs)
//     • Playlists from <place> — /v1/playlists/place/{id}: community playlists
//       set to the place + public playlists made by people who live there
//     • Artists to know — the place's artist standings (falls back to people)
//   A shelf with nothing in it is left out, never shown as an empty heading.
//
// Search (the box is focused, or has text):
//   • Empty box → recent searches. Tapping one re-runs it; songs played and
//     things opened from results are kept too. Kept on this device only.
//   • Text → one Top result (an exact song title beats an artist or playlist),
//     then Songs, People, Playlists and lyric matches.
//
// Full videos are parked (no uploads until ads pay for them): the video fetch
// and card stay below for when they return, but nothing shows a video tab.
// ─────────────────────────────────────────────────────────────────────────────

const CHIPS = [
  { key: "all", label: "All" },
  { key: "user", label: "People" },
  { key: "playlist", label: "Playlists" },
  { key: "song", label: "Songs" },
];

const SHELF_LIMIT = 10;
const GRID_LIMIT = 12;
const RESULT_LIMIT = 6;
const RECENT_KEY = "unis:discover:recent";
const RECENT_MAX = 8;

// The places live today. Harlem is the parent and rolls up Uptown + Downtown.
const SCOPE_OPTIONS = [
  { id: JURISDICTION_IDS.harlem, name: "Harlem" },
  { id: JURISDICTION_IDS["uptown-harlem"], name: "Uptown Harlem" },
  { id: JURISDICTION_IDS["downtown-harlem"], name: "Downtown Harlem" },
];
const DEFAULT_SCOPE = SCOPE_OPTIONS[0];
// Only ids we know are honoured from the address (no raw names from the URL).
const scopeById = (id) => (id ? SCOPE_OPTIONS.find((o) => o.id === id) || null : null);

// A subgenre gets a tile only once it holds this many songs in the place.
const MIN_SONGS_FOR_TILE = 3;

// Tile paint: one deep two-tone per tile, cycling, so neighbours differ.
const TILE_PAINTS = [
  ["#b3261e", "#3d0a10"], ["#c46b0a", "#4a2205"], ["#2457c9", "#0b1d4d"], ["#8a1f6b", "#2e0a26"],
  ["#17646e", "#062628"], ["#7a5a10", "#2a1f05"], ["#4a1a8c", "#1a0a33"], ["#1f7a4a", "#082a19"],
];
const COVER_PAINTS = [
  ["#c08cf7", "#5a2bb8"], ["#6fd0ff", "#2457c9"], ["#ffd36e", "#c46b0a"], ["#f58bd0", "#8a1f6b"],
  ["#7ee0d6", "#17646e"], ["#8fa2ff", "#2d2f8f"], ["#9be38a", "#1f7a4a"], ["#f6a36b", "#d9365d"],
];
const paint = (pair) => `linear-gradient(140deg, ${pair[0]}, ${pair[1]})`;

// ── helpers ─────────────────────────────────────────────────────────────────

const msToSecs = (ms) => {
  const v = Number(ms);
  return Number.isFinite(v) && v > 0 ? Math.round(v / 1000) : null;
};

const fmtCount = (n) => {
  const v = Number(n) || 0;
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}K`;
  return `${v}`;
};

const plural = (n, one, many) => `${fmtCount(n)} ${n === 1 ? one : many}`;
const norm = (s) => String(s || "").trim().toLowerCase();
const capital = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// ── fetchers (all through apiCall: base URL, auth header, cache, 401 teardown)

// /v1/search returns { id, name, subtitle, type, artworkUrl, score, extra };
// only the duration needs its unit fixed (it arrives in milliseconds).
const normalizeSearchResult = (r) => {
  if (!r || r.extra?.duration == null) return r;
  return { ...r, extra: { ...r.extra, duration: msToSecs(r.extra.duration) } };
};

const fetchSearch = async ({ q, type, jurisdictionId, limit, offset = 0 }) => {
  const params = new URLSearchParams();
  params.set("q", q || "");
  params.set("type", type || "all");
  if (jurisdictionId) params.set("jurisdictionId", jurisdictionId);
  params.set("limit", String(limit));
  params.set("offset", String(offset));
  const res = await apiCall({ method: "get", url: `/v1/search?${params.toString()}` });
  return (res.data?.results || []).map(normalizeSearchResult);
};

// Playlists from a place → the same shape the cards read.
const normalizePlaylist = (p) => ({
  id: p.playlistId,
  name: p.name,
  subtitle: p.creatorName || "",
  type: "playlist",
  artworkUrl: p.coverImageUrl || null,
  mosaic: (p.firstFourArtworks || []).map(buildUrl).filter(Boolean),
  extra: { songCount: p.songCount ?? null, followers: p.followerCount ?? 0 },
});

const fetchPlacePlaylists = async ({ jurisdictionId, limit, offset = 0 }) => {
  const res = await apiCall({
    method: "get",
    url: `/v1/playlists/place/${jurisdictionId}?limit=${limit}&offset=${offset}`,
  });
  return (Array.isArray(res.data) ? res.data : []).map(normalizePlaylist);
};

// Parked: videos come from the media endpoints, not the search index.
const normalizeVideo = (v) => ({
  id: v.videoId,
  name: v.title,
  subtitle: nameOf(v.artist) || "Unknown artist",
  type: "video",
  artworkUrl: v.artworkUrl || null,
  score: v.playCount ?? v.score ?? 0,
  extra: { duration: msToSecs(v.duration) },
});
const fetchVideos = async ({ jurisdictionId }) => {
  const url = jurisdictionId ? `/v1/media/videos/jurisdiction/${jurisdictionId}?limit=100` : "/v1/media/videos/recent?limit=100";
  const res = await apiCall({ method: "get", url });
  return (Array.isArray(res.data) ? res.data : []).map(normalizeVideo);
};

const fetchGrid = (opts) => {
  if (opts.type === "playlist") return fetchPlacePlaylists(opts);
  if (opts.type === "video") return fetchVideos(opts);
  return fetchSearch(opts);
};

// ── recent searches (this device only) ──────────────────────────────────────

const readRecents = () => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((r) => r && typeof r.text === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
};
const writeRecents = (list) => {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch { /* private mode */ }
};

// ── icons ───────────────────────────────────────────────────────────────────

const SearchGlyph = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" /></svg>
);
const PlayGlyph = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
);
const Caret = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
);
const CloseGlyph = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
);

// ── pieces ──────────────────────────────────────────────────────────────────

const Art = ({ src, label, className, round = false, fallback = 0, morph }) => {
  const [broken, setBroken] = useState(false);
  const cls = `${className}${round ? " is-round" : ""}`;
  if (!src || broken) {
    return (
      <span className={`${cls} dx-art--none`} style={{ background: paint(COVER_PAINTS[fallback % COVER_PAINTS.length]) }} aria-hidden="true">
        {(label || "?").trim().charAt(0).toUpperCase()}
      </span>
    );
  }
  return <img src={src} alt="" className={cls} loading="lazy" decoding="async" data-morph={morph} onError={() => setBroken(true)} />;
};

// Playlist cover: its own cover, else a 2×2 mosaic of its first songs.
const PlaylistCover = ({ item, index }) => {
  const cover = buildUrl(item.artworkUrl);
  if (cover) return <Art src={cover} label={item.name} className="dx-cover" fallback={index} morph={`playlist:${item.id}`} />;
  const tiles = item.mosaic?.length ? item.mosaic : [];
  return (
    <span className="dx-cover dx-mosaic" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (tiles[i]
        ? <img key={i} src={tiles[i]} alt="" loading="lazy" decoding="async" />
        : <span key={i} style={{ background: paint(COVER_PAINTS[(index + i * 2) % COVER_PAINTS.length]) }} />))}
    </span>
  );
};

const Shelf = ({ title, onSeeAll, seeAllLabel, children }) => (
  <section className="dx-shelf">
    <div className="dx-shelf__head">
      <h2 className="dx-h2">{title}</h2>
      {onSeeAll && (
        <button type="button" className="dx-seeall" onClick={onSeeAll}>
          See all<span className="dx-sr"> {seeAllLabel}</span>
        </button>
      )}
    </div>
    <div className="dx-shelf__row">{children}</div>
  </section>
);

const roleOf = (item) => (item.extra?.role === "listener" || item.type === "listener" ? "listener" : "artist");
const personLine = (item) => `${roleOf(item) === "artist" ? "Artist" : "Listener"}${item.extra?.level ? ` · ${capital(String(item.extra.level).toLowerCase())}` : ""}`;

// ── page ────────────────────────────────────────────────────────────────────

const DiscoverPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { requestPlay } = useContext(PlayerContext) || {};
  const { user, authLoaded } = useAuth();
  const feedback = useFeedback();

  const urlType = searchParams.get("type");
  const [chip, setChip] = useState(CHIPS.some((c) => c.key === urlType) ? urlType : "all");
  const [inputValue, setInputValue] = useState(searchParams.get("q") || "");
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [searchOpen, setSearchOpen] = useState(Boolean(searchParams.get("q")));
  const [scope, setScope] = useState(() => scopeById(searchParams.get("jid")));
  const [scopeResolved, setScopeResolved] = useState(() => Boolean(scopeById(searchParams.get("jid"))));
  const [recents, setRecents] = useState(readRecents);
  const inputRef = useRef(null);

  const scopeId = scope?.id || null;
  const scopeName = scope?.name || DEFAULT_SCOPE.name;

  // The place starts as the signed-in person's home.
  useEffect(() => {
    if (scopeResolved || !authLoaded) return;
    const jid = user?.jurisdiction?.jurisdictionId;
    const known = scopeById(jid);
    if (known) setScope(known);
    else if (jid) setScope({ id: jid, name: user.jurisdiction.name || "your area" });
    else setScope(DEFAULT_SCOPE);
    setScopeResolved(true);
  }, [authLoaded, user, scopeResolved]);

  // Typing settles into a search after 300ms.
  useEffect(() => {
    const t = setTimeout(() => setQuery(inputValue.trim()), 300);
    return () => clearTimeout(t);
  }, [inputValue]);

  // q / type / place live in the address, so any view can be linked.
  useEffect(() => {
    const next = {};
    if (query) next.q = query;
    if (chip !== "all") next.type = chip;
    if (scopeId) next.jid = scopeId;
    setSearchParams(next, { replace: true });
  }, [query, chip, scopeId, setSearchParams]);

  const searching = searchOpen || Boolean(query);

  // ── Browse by sound ─────────────────────────────────────────────────────
  const { taxonomy } = useTaxonomy();
  const [subgenreCounts, setSubgenreCounts] = useState([]);
  useEffect(() => {
    if (!scopeResolved || !scopeId) { setSubgenreCounts([]); return undefined; }
    let active = true;
    apiCall({ method: "get", url: `/v1/taxonomy/counts?jurisdictionId=${scopeId}&min=${MIN_SONGS_FOR_TILE}`, useCache: false })
      .then((res) => { if (active) setSubgenreCounts(Array.isArray(res.data) ? res.data : []); })
      .catch((err) => { console.error("[Discover] sound counts failed:", err); if (active) setSubgenreCounts([]); });
    return () => { active = false; };
  }, [scopeId, scopeResolved]);

  const sounds = useMemo(() => {
    if (!taxonomy) return [];
    const counts = new Map(subgenreCounts.map((c) => [c.subgenreId, c.songs]));
    return taxonomy.subgenres
      .filter((sg) => (counts.get(sg.subgenreId) || 0) >= MIN_SONGS_FOR_TILE)
      .map((sg) => ({ ...sg, songs: counts.get(sg.subgenreId) }))
      // Biggest sound in the place first; ties keep the genre order.
      .sort((a, b) => b.songs - a.songs
        || GENRE_ORDER.indexOf(a.genreId) - GENRE_ORDER.indexOf(b.genreId) || a.sortOrder - b.sortOrder);
  }, [taxonomy, subgenreCounts]);

  // ── The All shelves ─────────────────────────────────────────────────────
  const [shelves, setShelves] = useState({ loading: true, rising: [], risingRanked: true, playlists: [], artists: [], artistsRanked: true });
  useEffect(() => {
    if (!scopeResolved || !scopeId || searching || chip !== "all") return undefined;
    let active = true;
    setShelves((s) => ({ ...s, loading: true }));
    const safe = (p) => p.catch((err) => { console.error("[Discover] shelf failed:", err); return null; });
    Promise.all([
      safe(fetchStandings({ type: "song", jurisdictionId: scopeId, period: "weekly", limit: SHELF_LIMIT })),
      safe(fetchPlacePlaylists({ jurisdictionId: scopeId, limit: SHELF_LIMIT })),
      safe(fetchStandings({ type: "artist", jurisdictionId: scopeId, period: "weekly", limit: SHELF_LIMIT })),
    ]).then(async ([songBoard, playlists, artistBoard]) => {
      let rising = (songBoard?.entries || []).filter((e) => e.points > 0);
      let artists = (artistBoard?.entries || []).filter((e) => e.points > 0);
      const risingRanked = rising.length > 0;
      const artistsRanked = artists.length > 0;
      // Early on a week can be quiet: show the place's songs and people instead.
      const [songsFallback, peopleFallback] = await Promise.all([
        risingRanked ? null : safe(fetchSearch({ q: "", type: "song", jurisdictionId: scopeId, limit: SHELF_LIMIT })),
        artistsRanked ? null : safe(fetchSearch({ q: "", type: "user", jurisdictionId: scopeId, limit: SHELF_LIMIT })),
      ]);
      if (!risingRanked) rising = songsFallback || [];
      if (!artistsRanked) artists = peopleFallback || [];
      if (active) setShelves({ loading: false, rising, risingRanked, playlists: playlists || [], artists, artistsRanked });
    });
    return () => { active = false; };
  }, [scopeId, scopeResolved, searching, chip]);

  // ── Chip grids (People · Playlists · Songs) ─────────────────────────────
  const [grid, setGrid] = useState({ loading: false, items: [], more: false, error: null });
  const [gridRetry, setGridRetry] = useState(0);
  const gridReq = useRef(0);
  useEffect(() => {
    if (!scopeResolved || !scopeId || searching || chip === "all") return;
    const id = ++gridReq.current;
    setGrid({ loading: true, items: [], more: false, error: null });
    fetchGrid({ q: "", type: chip, jurisdictionId: scopeId, limit: GRID_LIMIT, offset: 0 })
      .then((items) => { if (id === gridReq.current) setGrid({ loading: false, items, more: items.length === GRID_LIMIT, error: null }); })
      .catch((err) => {
        console.error(`[Discover] ${chip} grid failed:`, err);
        if (id === gridReq.current) setGrid({ loading: false, items: [], more: false, error: "This list didn't load." });
      });
  }, [chip, scopeId, scopeResolved, searching, gridRetry]);

  const [gridLoadingMore, setGridLoadingMore] = useState(false);
  const loadMoreGrid = useCallback(() => {
    const id = gridReq.current;
    setGridLoadingMore(true);
    fetchGrid({ q: "", type: chip, jurisdictionId: scopeId, limit: GRID_LIMIT, offset: grid.items.length })
      .then((items) => {
        if (id !== gridReq.current) return;
        setGrid((g) => ({ ...g, items: [...g.items, ...items], more: items.length === GRID_LIMIT }));
      })
      .catch((err) => { console.error("[Discover] load more failed:", err); if (id === gridReq.current) setGrid((g) => ({ ...g, more: false })); })
      .finally(() => setGridLoadingMore(false));
  }, [chip, scopeId, grid.items.length]);

  // ── Search results ──────────────────────────────────────────────────────
  const [results, setResults] = useState({ loading: false, songs: [], people: [], playlists: [], error: null });
  const [lyricCount, setLyricCount] = useState(0);
  const resultReq = useRef(0);
  useEffect(() => {
    if (!query || !scopeResolved) { setResults({ loading: false, songs: [], people: [], playlists: [], error: null }); return; }
    const id = ++resultReq.current;
    setResults((r) => ({ ...r, loading: true, error: null }));
    const typed = (type) => fetchSearch({ q: query, type, jurisdictionId: scopeId, limit: RESULT_LIMIT }).catch((err) => {
      console.error(`[Discover] search ${type} failed:`, err);
      return null;
    });
    Promise.all([typed("song"), typed("user"), typed("playlist")]).then(([songs, people, playlists]) => {
      if (id !== resultReq.current) return;
      const failed = songs === null && people === null && playlists === null;
      setResults({
        loading: false,
        songs: songs || [], people: people || [], playlists: playlists || [],
        error: failed ? "Search didn't load. Check your connection and try again." : null,
      });
    });
  }, [query, scopeId, scopeResolved]);

  // One Top result: an exact song title wins, then an exact name of anything,
  // then a title that starts with the search, then the first song.
  const topResult = useMemo(() => {
    const q = norm(query);
    if (!q) return null;
    const all = [...results.songs, ...results.people, ...results.playlists];
    return results.songs.find((s) => norm(s.name) === q)
      || all.find((x) => norm(x.name) === q)
      || results.songs.find((s) => norm(s.name).startsWith(q))
      || all.find((x) => norm(x.name).startsWith(q))
      || results.songs[0] || results.people[0] || results.playlists[0] || null;
  }, [query, results]);

  const songRows = results.songs.filter((s) => s !== topResult).slice(0, 4);
  const peopleRow = results.people.filter((p) => p !== topResult);
  const playlistRow = results.playlists.filter((p) => p !== topResult);
  const nothingFound = !!query && !results.loading && !results.error && !topResult && lyricCount === 0;

  // ── Recents ─────────────────────────────────────────────────────────────
  const remember = useCallback((entry) => {
    setRecents((list) => {
      const next = [entry, ...list.filter((r) => !(r.text === entry.text && r.kind === entry.kind))].slice(0, RECENT_MAX);
      writeRecents(next);
      return next;
    });
  }, []);
  const forget = (entry) => setRecents((list) => {
    const next = list.filter((r) => r !== entry);
    writeRecents(next);
    return next;
  });
  const clearRecents = () => { setRecents([]); writeRecents([]); };

  const rememberItem = useCallback((item) => {
    const kind = item.type === "song" ? "song" : item.type === "playlist" ? "playlist" : roleOf(item);
    const sub = kind === "song" ? `Song · ${item.subtitle || ""}`
      : kind === "playlist" ? `Playlist${item.subtitle ? ` · ${item.subtitle}` : ""}`
        : capital(kind);
    remember({ kind, text: item.name, sub, art: item.artworkUrl || null });
  }, [remember]);

  // ── Opening and playing ─────────────────────────────────────────────────
  const openItem = useCallback((item) => {
    switch (item.type) {
      case "artist": navigate(`/artist/${item.id}`); break;
      case "listener": navigate(`/user/${item.id}`); break;
      case "song": navigate(`/song/${item.id}`); break;
      case "playlist": navigate(`/playlist/${item.id}`); break;
      case "video": navigate(`/video/${item.id}`); break;
      default: console.warn(`[Discover] no route for type "${item.type}"`);
    }
  }, [navigate]);

  // A search result or grid song: load its file, then hand it to the player.
  const playSong = useCallback(async (item) => {
    try {
      const res = await apiCall({ method: "get", url: `/v1/media/song/${item.id}`, useCache: false });
      const s = res.data || {};
      const full = buildUrl(s.fileUrl);
      if (!full) throw new Error("no file");
      const art = buildUrl(s.artworkUrl) || buildUrl(item.artworkUrl);
      requestPlay?.({
        type: "song", id: item.id, songId: item.id, url: full, fileUrl: full,
        title: s.title || item.name,
        // s.artist is the artist's whole account, not a name. The player shows
        // this as text, so it must be the name.
        artist: nameOf(s.artist) || item.subtitle || "",
        artistId: s.artist?.userId || s.artistId || item.extra?.artistId,
        artwork: art, artworkUrl: art, source: "discover",
      });
    } catch (err) {
      console.error(`[Discover] could not play song ${item.id}:`, err);
      feedback.error(`${item.name} has nothing to play right now.`);
    }
  }, [requestPlay, feedback]);

  const playRanked = useCallback(async (entry) => {
    const ok = await playEntry(entry, requestPlay, "discover");
    if (!ok) feedback.error(`${entry.name} has nothing to play right now.`);
  }, [requestPlay, feedback]);

  const fromResults = (fn) => (item) => { rememberItem(item); fn(item); };

  // ── Search box ──────────────────────────────────────────────────────────
  const cancelSearch = () => {
    setInputValue("");
    setQuery("");
    setSearchOpen(false);
    inputRef.current?.blur();
  };
  const runRecent = (entry) => {
    setInputValue(entry.text);
    setQuery(entry.text);
    setSearchOpen(true);
    remember(entry);
  };
  const onSearchKey = (e) => {
    if (e.key === "Escape") cancelSearch();
    if (e.key === "Enter" && inputValue.trim()) {
      setQuery(inputValue.trim());
      remember({ kind: "search", text: inputValue.trim(), sub: "Search", art: null });
    }
  };

  const scopeChoices = scope && !scopeById(scope.id) ? [...SCOPE_OPTIONS, scope] : SCOPE_OPTIONS;
  const onScope = (e) => {
    const next = scopeChoices.find((o) => o.id === e.target.value);
    if (next) setScope(next);
  };
  const searchAllHarlem = scopeId !== DEFAULT_SCOPE.id;

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <Layout>
      <div className={`dx${searching ? " is-searching" : ""}`}>
        {!searching && (
          <header className="dx-head">
            <h1 className="dx-title">Discover</h1>
            <label className="dx-place">
              <span className="dx-place__text" aria-hidden="true">in {scopeName}</span>
              <span className="dx-place__caret" aria-hidden="true"><Caret /></span>
              <select aria-label="Neighborhood" value={scopeId || ""} onChange={onScope}>
                {scopeChoices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          </header>
        )}

        <div className="dx-searchbar">
          <label className={`dx-search${searching ? " is-open" : ""}`}>
            <SearchGlyph />
            <input
              ref={inputRef}
              type="search"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={onSearchKey}
              placeholder={`Search ${scopeName}`}
              aria-label={`Search ${scopeName}`}
              autoComplete="off"
              spellCheck="false"
            />
          </label>
          {searching && (
            <button type="button" className="dx-cancel" onClick={cancelSearch}>Cancel</button>
          )}
        </div>

        {/* ══════════ BROWSE ══════════ */}
        {!searching && (
          <>
            <div className="dx-chips" role="group" aria-label="Show">
              {CHIPS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`dx-chip${chip === c.key ? " is-on" : ""}`}
                  aria-pressed={chip === c.key}
                  onClick={() => setChip(c.key)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {chip === "all" && (
              <div className="dx-browse" aria-busy={shelves.loading}>
                {sounds.length > 0 && (
                  <section className="dx-sounds" aria-labelledby="dx-sounds-h">
                    <h2 className="dx-h2" id="dx-sounds-h">Browse by sound</h2>
                    <div className="dx-tiles">
                      {sounds.map((sg, i) => (
                        <button
                          key={sg.subgenreId}
                          type="button"
                          className="dx-tile"
                          style={{ background: `linear-gradient(135deg, ${TILE_PAINTS[i % TILE_PAINTS.length][0]}, ${TILE_PAINTS[i % TILE_PAINTS.length][1]})` }}
                          onClick={() => navigate(`/browse/subgenre/${sg.slug}${scopeId ? `?jid=${scopeId}` : ""}`)}
                          aria-label={`${sg.name}, ${plural(sg.songs, "song", "songs")}`}
                        >
                          <span className="dx-tile__fan dx-tile__fan--back" aria-hidden="true" style={{ background: paint(COVER_PAINTS[i % COVER_PAINTS.length]) }} />
                          <span className="dx-tile__fan dx-tile__fan--front" aria-hidden="true" style={{ background: paint(COVER_PAINTS[(i + 3) % COVER_PAINTS.length]) }} />
                          <span className="dx-tile__name">{sg.name}</span>
                          <span className="dx-tile__count">{plural(sg.songs, "song", "songs")}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {shelves.loading ? (
                  <div className="dx-skeleton" aria-label="Loading Discover">
                    {[0, 1].map((r) => (
                      <div key={r} className="dx-skeleton__shelf">
                        <span className="dx-skeleton__title" />
                        <div className="dx-skeleton__row">{[0, 1, 2, 3].map((i) => <span key={i} />)}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    {shelves.rising.length > 0 && (
                      <Shelf
                        title={shelves.risingRanked ? "Rising this week" : <>Songs from <em>{scopeName}</em></>}
                        seeAllLabel="songs"
                        onSeeAll={() => (shelves.risingRanked ? navigate(`/charts?type=song&place=${placeSlug(scopeName)}`) : setChip("song"))}
                      >
                        {shelves.rising.map((s, i) => (
                          <div key={s.id} className="dx-card">
                            <div className="dx-card__art">
                              <button type="button" className="dx-card__open" onClick={() => openItem({ ...s, type: "song" })} aria-label={`Open ${s.name}`}>
                                <Art src={shelves.risingRanked ? s.artwork : buildUrl(s.artworkUrl)} label={s.name} className="dx-cover" fallback={i} morph={`song:${s.id}`} />
                              </button>
                              <button
                                type="button"
                                className="dx-play"
                                onClick={() => (shelves.risingRanked ? playRanked(s) : playSong(s))}
                                aria-label={`Play ${s.name}`}
                              >
                                <PlayGlyph />
                              </button>
                            </div>
                            <p className="dx-card__title">{s.name}</p>
                            <p className="dx-card__sub">
                              {shelves.risingRanked ? s.artistName : s.subtitle}
                              {shelves.risingRanked && s.movement > 0 && <span className="dx-up"> · ▲ {s.movement}</span>}
                              {shelves.risingRanked && s.isNew && <span className="dx-new"> · New</span>}
                            </p>
                          </div>
                        ))}
                      </Shelf>
                    )}

                    {shelves.playlists.length > 0 && (
                      <Shelf title={<>Playlists from <em>{scopeName}</em></>} seeAllLabel="playlists" onSeeAll={() => setChip("playlist")}>
                        {shelves.playlists.map((p, i) => (
                          <button key={p.id} type="button" className="dx-card dx-card--btn" onClick={() => openItem(p)}>
                            <span className="dx-card__art"><PlaylistCover item={p} index={i} /></span>
                            <span className="dx-card__title">{p.name}</span>
                            <span className="dx-card__sub">
                              {[p.subtitle, p.extra.songCount != null ? plural(p.extra.songCount, "song", "songs") : null].filter(Boolean).join(" · ")}
                            </span>
                          </button>
                        ))}
                      </Shelf>
                    )}

                    {shelves.artists.length > 0 && (
                      <Shelf
                        title={shelves.artistsRanked ? "Artists to know" : <>People in <em>{scopeName}</em></>}
                        seeAllLabel="people"
                        onSeeAll={() => setChip("user")}
                      >
                        {shelves.artists.map((a, i) => (
                          <button
                            key={a.id}
                            type="button"
                            className="dx-card dx-card--person dx-card--btn"
                            onClick={() => (shelves.artistsRanked ? navigate(`/artist/${a.id}`) : openItem(a))}
                          >
                            <span className="dx-card__art">
                              <Art src={shelves.artistsRanked ? a.artwork : buildUrl(a.artworkUrl)} label={a.name} className="dx-cover" round fallback={i + 1} morph={`artist:${a.id}`} />
                            </span>
                            <span className="dx-card__title">{a.name}</span>
                            <span className="dx-card__sub">
                              {shelves.artistsRanked
                                ? (a.rank === 1 ? "#1 this week" : `${fmtCount(a.points)} pts`)
                                : personLine(a)}
                            </span>
                          </button>
                        ))}
                      </Shelf>
                    )}

                    {!sounds.length && !shelves.rising.length && !shelves.playlists.length && !shelves.artists.length && (
                      <div className="dx-empty">
                        <p className="dx-empty__title">Nothing in {scopeName} yet</p>
                        <p>As people here post songs and make playlists, they show up on this page.</p>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {chip !== "all" && (
              <section className="dx-gridwrap" aria-busy={grid.loading}>
                {grid.loading ? (
                  <div className={`dx-grid${chip === "user" ? " dx-grid--people" : ""}`} aria-label="Loading">
                    {Array.from({ length: 6 }).map((_, i) => <span key={i} className="dx-grid__ghost" />)}
                  </div>
                ) : grid.error ? (
                  <div className="dx-empty" role="alert">
                    <p className="dx-empty__title">{grid.error}</p>
                    <button type="button" className="dx-btn" onClick={() => setGridRetry((n) => n + 1)}>Try again</button>
                  </div>
                ) : grid.items.length === 0 ? (
                  chip === "playlist" ? (
                    <div className="dx-empty">
                      <span className="dx-empty__mosaic" aria-hidden="true"><span /><span /><span /><span /></span>
                      <p className="dx-empty__title">No public playlists from {scopeName} yet</p>
                      <p>Make one of yours public and it shows here for everyone nearby.</p>
                      <button type="button" className="dx-btn dx-btn--solid" onClick={() => navigate("/playlists")}>Make a playlist</button>
                    </div>
                  ) : (
                    <div className="dx-empty">
                      <p className="dx-empty__title">{chip === "user" ? `No one in ${scopeName} yet` : `No songs from ${scopeName} yet`}</p>
                    </div>
                  )
                ) : (
                  <>
                    <div className={`dx-grid${chip === "user" ? " dx-grid--people" : ""}`}>
                      {grid.items.map((item, i) => (
                        chip === "playlist" ? (
                          <button key={`${item.id}-${i}`} type="button" className="dx-card dx-card--btn dx-card--grid" onClick={() => openItem(item)}>
                            <span className="dx-card__art"><PlaylistCover item={item} index={i} /></span>
                            <span className="dx-card__title">{item.name}</span>
                            <span className="dx-card__sub">
                              {[item.subtitle, item.extra.songCount != null ? plural(item.extra.songCount, "song", "songs") : null].filter(Boolean).join(" · ")}
                            </span>
                          </button>
                        ) : chip === "user" ? (
                          <button key={`${item.id}-${i}`} type="button" className="dx-card dx-card--person dx-card--btn dx-card--grid" onClick={() => openItem(item)}>
                            <span className="dx-card__art"><Art src={buildUrl(item.artworkUrl)} label={item.name} className="dx-cover" round fallback={i} morph={`${item.type}:${item.id}`} /></span>
                            <span className="dx-card__title">{item.name}</span>
                            <span className="dx-card__sub">{personLine(item)}</span>
                          </button>
                        ) : (
                          <div key={`${item.id}-${i}`} className="dx-card dx-card--grid">
                            <div className="dx-card__art">
                              <button type="button" className="dx-card__open" onClick={() => openItem(item)} aria-label={`Open ${item.name}`}>
                                <Art src={buildUrl(item.artworkUrl)} label={item.name} className="dx-cover" fallback={i} morph={`${item.type}:${item.id}`} />
                              </button>
                              {item.type === "song" && (
                                <button type="button" className="dx-play" onClick={() => playSong(item)} aria-label={`Play ${item.name}`}><PlayGlyph /></button>
                              )}
                            </div>
                            <p className="dx-card__title">{item.name}</p>
                            <p className="dx-card__sub">{item.subtitle}</p>
                          </div>
                        )
                      ))}
                    </div>
                    {grid.more && (
                      <button type="button" className="dx-btn dx-btn--wide" onClick={loadMoreGrid} disabled={gridLoadingMore}>
                        {gridLoadingMore ? "Loading…" : "Show more"}
                      </button>
                    )}
                  </>
                )}
              </section>
            )}

            <AdSlot placement="discover" />
          </>
        )}

        {/* ══════════ SEARCH ══════════ */}
        {searching && !query && (
          <section className="dx-recent" aria-labelledby="dx-recent-h">
            {recents.length > 0 ? (
              <>
                <div className="dx-shelf__head">
                  <h2 className="dx-h2" id="dx-recent-h">Recent searches</h2>
                  <button type="button" className="dx-clear" onClick={clearRecents}>Clear</button>
                </div>
                <ul className="dx-recent__list">
                  {recents.map((r, i) => (
                    <li key={`${r.kind}-${r.text}-${i}`} className="dx-recent__row">
                      <button type="button" className="dx-recent__run" onClick={() => runRecent(r)}>
                        {r.kind === "search" ? (
                          <span className="dx-recent__icon" aria-hidden="true"><SearchGlyph size={18} /></span>
                        ) : (
                          <Art
                            src={buildUrl(r.art)}
                            label={r.text}
                            className="dx-recent__art"
                            round={r.kind === "artist" || r.kind === "listener"}
                            fallback={i}
                          />
                        )}
                        <span className="dx-recent__text">
                          <span className="dx-recent__title">{r.text}</span>
                          <span className="dx-recent__sub">{r.sub}</span>
                        </span>
                      </button>
                      <button type="button" className="dx-recent__x" onClick={() => forget(r)} aria-label={`Remove ${r.text}`}><CloseGlyph /></button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="dx-hint" id="dx-recent-h">Search songs, artists, listeners, playlists and lyrics in {scopeName}.</p>
            )}
          </section>
        )}

        {searching && query && (
          <section className="dx-results" aria-busy={results.loading} aria-label={`Results for ${query}`}>
            {results.loading && !topResult && (
              <div className="dx-skeleton"><div className="dx-skeleton__top" /><div className="dx-skeleton__line" /><div className="dx-skeleton__line" /></div>
            )}

            {results.error && (
              <div className="dx-empty" role="alert"><p className="dx-empty__title">{results.error}</p></div>
            )}

            {topResult && (
              <>
                <h2 className="dx-h2">Top result</h2>
                <div className="dx-top">
                  <button type="button" className="dx-top__open" onClick={() => fromResults(openItem)(topResult)}>
                    {topResult.type === "playlist" ? (
                      <span className="dx-top__art"><PlaylistCover item={topResult} index={0} /></span>
                    ) : (
                      <Art
                        src={buildUrl(topResult.artworkUrl)}
                        label={topResult.name}
                        className="dx-top__art"
                        round={topResult.type === "artist" || topResult.type === "listener"}
                      />
                    )}
                    <span className="dx-top__text">
                      <span className="dx-top__name">{topResult.name}</span>
                      <span className="dx-top__sub">
                        {topResult.type === "song" ? `Song · ${topResult.subtitle || ""}`
                          : topResult.type === "playlist" ? `Playlist${topResult.subtitle ? ` · ${topResult.subtitle}` : ""}`
                            : personLine(topResult)}
                      </span>
                    </span>
                  </button>
                  {topResult.type === "song" && (
                    <button type="button" className="dx-top__play" onClick={() => fromResults(playSong)(topResult)} aria-label={`Play ${topResult.name}`}>
                      <PlayGlyph size={18} />
                    </button>
                  )}
                </div>
              </>
            )}

            {songRows.length > 0 && (
              <>
                <h2 className="dx-h2 dx-h2--gap">Songs</h2>
                <ul className="dx-rows">
                  {songRows.map((s, i) => (
                    <li key={s.id}>
                      <button type="button" className="dx-row" onClick={() => fromResults(playSong)(s)} aria-label={`Play ${s.name} by ${s.subtitle || "unknown artist"}`}>
                        <Art src={buildUrl(s.artworkUrl)} label={s.name} className="dx-row__art" fallback={i + 4} />
                        <span className="dx-row__text">
                          <span className="dx-row__title">{s.name}</span>
                          <span className="dx-row__sub">{s.subtitle}</span>
                        </span>
                        {s.score > 0 && <span className="dx-row__meta">{plural(s.score, "play", "plays")}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {peopleRow.length > 0 && (
              <>
                <h2 className="dx-h2 dx-h2--gap">People</h2>
                <div className="dx-people">
                  {peopleRow.map((p, i) => (
                    <button key={p.id} type="button" className="dx-person" onClick={() => fromResults(openItem)(p)}>
                      <Art src={buildUrl(p.artworkUrl)} label={p.name} className="dx-person__art" round fallback={i + 2} />
                      <span className="dx-person__name">{p.name}</span>
                      <span className="dx-person__role">{roleOf(p) === "artist" ? "Artist" : "Listener"}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {playlistRow.length > 0 && (
              <>
                <h2 className="dx-h2 dx-h2--gap">Playlists</h2>
                <div className="dx-shelf__row">
                  {playlistRow.map((p, i) => (
                    <button key={p.id} type="button" className="dx-card dx-card--btn" onClick={() => fromResults(openItem)(p)}>
                      <span className="dx-card__art"><PlaylistCover item={p} index={i} /></span>
                      <span className="dx-card__title">{p.name}</span>
                      <span className="dx-card__sub">{p.subtitle}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            <LyricMatchesSection query={query} jurisdictionId={scopeId} placeName={scopeName} onCount={setLyricCount} />

            {nothingFound && (
              <div className="dx-empty">
                <p className="dx-empty__title">Nothing in {scopeName} for “{query}”</p>
                <p>Check the spelling{searchAllHarlem ? ", or look across all of Harlem" : ""}.</p>
                {searchAllHarlem && (
                  <button type="button" className="dx-btn" onClick={() => setScope(DEFAULT_SCOPE)}>Search all of Harlem</button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </Layout>
  );
};

// "Uptown Harlem" → "uptown-harlem", the Charts page's place key.
const placeSlug = (name) => String(name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default DiscoverPage;

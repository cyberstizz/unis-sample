// src/homePage.jsx — Home (/)
//
// Dec 2026, the "Music first" redesign (canvas "Unis Home and Feed, music
// first"). The cover is the design: the song leading your area is the page's
// opening shot, sharp and edge to edge, with nothing blurred and nothing boxed.
//
//   1. What's [your area] playing: today's song race. #1 fills the screen,
//      #2 and #3 stand beside it as covers, Vote right under it.
//   2. Jump back in: your playlists and the ones you saved.
//   3. New from artists you follow (signed in, when there are any).
//   4. Top songs this week.
//   5. New in [your area].
//   6. The playlist spotlight: the area's most followed community playlist
//      (else its most followed public one), with its first five songs.
//   7. Playlists from [area].
//   8. Charts: a place and a period each, on the same records as the awards.
//   9. Artists near you, and one ad.
// Signed out: the race, a line to sign in or join, then everything public.
//
// The race is never empty (utils/raceView.js has the rules):
//   • Until someone scores today, it's the last finished race's top three.
//   • One song with points: that song, and the artist who made it.
//   • Two songs: both, and the artist behind the #1.
//   • A place with no songs of its own yet shows Harlem's race.
//
// Taps (same everywhere in Unis): a cover or title opens the page and the
// cover flies there (utils/morph.js); ▶ plays; ⋮, a long-press or a
// right-click opens the song menu. Nothing plays by itself.

import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ALERTS_CHANGED, fetchAlertSummary } from './utils/releaseAlerts';
import './releaseAlerts.scss';
import Layout from './layout';
import AdSlot from './components/AdSlot';
import { PlayerContext } from './context/playercontext';
import { useAuth } from './context/AuthContext';
import { useFeedback } from './context/FeedbackContext';
import LastWonNotification from './LastWonNotification';
import AuthGateSheet, { useAuthGate, incrementGateSongCount } from './AuthGateSheet';
import SongMenu, { useSongMenuGestures } from './SongMenu'; // ★ the one song menu
import { apiCall } from './components/axiosInstance';
import RewindBanner from './components/RewindBanner';
import { buildUrl } from './utils/buildUrl';
import { fetchStandings, formatCloseTime, describeBoard } from './utils/standings';
import { fetchRace, raceView, nameSize } from './utils/raceView';
import { followersLine, playlistArts, songLength } from './utils/musicFacts';
import { toLocalISO } from './utils/periodBounds';
import { JURISDICTION_NAMES } from './utils/idMappings';
import { FINISHES, finishForInterval } from './utils/foil';
import { nameOf } from './utils/displayName';
import useArtHero from './hooks/useArtHero';
import { useRaceArtist } from './hooks/useRacePartner';
import {
  CheckGlyph, ChevronGlyph, Eq, Head, MoreBtn, Picture, PlayBtn, PlayGlyph, PlaylistCard, Shelf, SongCard, VoteGlyph,
} from './components/musicKit';
import { ArtistPanel } from './components/RaceDuo';
import './homePage.scss';

// Launch area for signed-out visitors and accounts without one yet.
const DEFAULT_JURISDICTION = { id: '1cf6ceb1-aae6-4113-98c0-d9fe8ad8b5e3', name: 'Harlem' };

// Media rows (new releases, following drops) → what Home renders and plays.
const toSong = (item) => ({
  id: item.songId || item.id,
  songId: item.songId || item.id,
  type: 'song',
  title: item.title || 'Untitled',
  artist: nameOf(item.artist) || item.artistName || 'Unknown artist',
  artistId: item.artist?.userId || item.artistId || null,
  artwork: buildUrl(item.artworkUrl),
  artworkUrl: buildUrl(item.artworkUrl),
  url: buildUrl(item.fileUrl),
  fileUrl: buildUrl(item.fileUrl),
  createdAt: item.createdAt || null,
});

// A standings entry → the song shape Home plays and the song menu reads.
const entryToSong = (e) => ({
  id: e.id,
  songId: e.id,
  type: 'song',
  title: e.name,
  artist: e.artistName || 'Unknown artist',
  artistId: e.artistId || null,
  artwork: e.artwork,
  artworkUrl: e.artwork,
  url: e.fileUrl,
  fileUrl: e.fileUrl,
  source: 'home',
});

// A playlist track → what requestPlayCollection takes.
const toTrack = (t) => ({
  ...t,
  id: t.songId || t.id,
  songId: t.songId || t.id,
  type: 'song',
  title: t.title || 'Untitled',
  artist: t.artistName || t.artist || 'Unknown artist',
  artistName: t.artistName || t.artist || 'Unknown artist',
  artwork: buildUrl(t.artworkUrl),
  artworkUrl: buildUrl(t.artworkUrl),
  url: buildUrl(t.fileUrl),
  fileUrl: buildUrl(t.fileUrl),
});

// The Charts tiles: a place and a period each, on the record that period wins
// (silver for a day, rainbow for a week, gold for a month, black for a year).
const chartTiles = (area, placeKey) => {
  const tiles = [
    { place: area.name, placeKey, period: 'daily', label: 'today' },
    { place: area.name, placeKey, period: 'weekly', label: 'this week' },
    { place: area.name, placeKey, period: 'monthly', label: 'this month' },
  ];
  if (placeKey !== 'harlem') {
    tiles.push({ place: 'All of Harlem', placeKey: 'harlem', period: 'weekly', label: 'this week' });
    tiles.push({ place: 'All of Harlem', placeKey: 'harlem', period: 'annual', label: 'this year' });
  } else {
    tiles.push({ place: area.name, placeKey, period: 'annual', label: 'this year' });
  }
  return tiles.map((t) => {
    const { turn, disc } = FINISHES[finishForInterval(t.period)];
    return { ...t, disc: `conic-gradient(from ${turn}deg, ${disc.join(', ')})` };
  });
};

// A song's title as large as its letters allow (the sizes are in homePage.scss).
const titleSize = (name) => {
  const { word, line } = nameSize(name);
  return { '--word': word, '--line': line };
};

// ─── #2 and #3: large covers with the numeral standing on the corner ───
const BehindSong = ({ song: s, rank, isNow, playing, onOpen, onPlay, onMenu }) => {
  const gestures = useSongMenuGestures(s, onMenu);
  return (
    <li className={`hm-behind${isNow ? ' is-now' : ''}`} {...gestures}>
      <div className="hm-behind__art">
        <button type="button" className="hm-behind__open" onClick={() => onOpen(s)} aria-label={`Open ${s.title} by ${s.artist}, number ${rank}`}>
          <Picture src={s.artwork} morph={`song:${s.id}`} eager />
        </button>
        <PlayBtn className="hm-behind__play" title={s.title} isNow={isNow} playing={playing} onClick={() => onPlay(s)} />
      </div>
      <div className="hm-behind__cap">
        <span className="hm-behind__rank" aria-hidden="true">{rank}</span>
        <button type="button" className="hm-behind__words" onClick={() => onOpen(s)} tabIndex={-1}>
          <span className="hm-behind__title mk-cut">{s.title}</span>
          <span className="hm-behind__sub mk-cut">{s.artist}</span>
        </button>
      </div>
    </li>
  );
};

// ─── A row of Top songs this week ───
const TopRow = ({ song: s, rank, isNow, playing, onOpen, onPlay, onArtist, onMenu, menuOpen }) => {
  const gestures = useSongMenuGestures(s, onMenu);
  const pausing = isNow && playing;
  return (
    <li className={`hm-top__row${rank <= 3 ? ' is-top' : ''}${isNow ? ' is-now' : ''}`} {...gestures}>
      <span className="hm-top__rank" aria-hidden="true">{rank}</span>
      <button type="button" className="hm-top__art" onClick={() => onPlay(s)} aria-label={`${pausing ? 'Pause' : 'Play'} ${s.title} by ${s.artist}`}>
        <Picture src={s.artwork} morph={`song:${s.id}`} />
        <span className="hm-top__play" aria-hidden="true">{isNow ? <Eq on={playing} /> : <PlayGlyph size={18} />}</span>
      </button>
      <span className="hm-top__text">
        <button type="button" className="hm-top__title mk-cut" onClick={() => onOpen(s)}>{s.title}</button>
        <button type="button" className="hm-top__artist mk-cut" onClick={() => onArtist(s)}>{s.artist}</button>
      </span>
      <MoreBtn song={s} title={s.title} open={menuOpen} onMenu={onMenu} />
    </li>
  );
};

const HomePage = () => {
  const navigate = useNavigate();
  const { user, isGuest } = useAuth();
  const {
    requestPlay, requestPlayCollection, currentMedia, isPlaying = false, togglePlayPause, playlists = [], followedPlaylists = [],
  } = useContext(PlayerContext) || {};
  const feedback = useFeedback();
  const { triggerGate, gateProps } = useAuthGate();

  const signedIn = !!user && !isGuest;
  const userId = user?.userId;
  const area = user?.jurisdiction?.jurisdictionId
    ? { id: user.jurisdiction.jurisdictionId, name: user.jurisdiction.name || DEFAULT_JURISDICTION.name }
    : DEFAULT_JURISDICTION;
  const placeKey = JURISDICTION_NAMES[area.id] || 'harlem';

  const [race, setRace] = useState(null);          // today's song board (or the last finished one)
  const [raceFailed, setRaceFailed] = useState(false);
  const [raceTry, setRaceTry] = useState(0);
  const [artists, setArtists] = useState([]);      // this week's top artists
  const [fresh, setFresh] = useState([]);          // new in the area
  const [following, setFollowing] = useState([]);  // new from artists you follow
  const [week, setWeek] = useState(null);          // ★ this week's song board (or last week's final)
  const [placeLists, setPlaceLists] = useState([]); // ★ public playlists from the area
  const [spotlight, setSpotlight] = useState(null); // ★ { playlist, tracks }
  // ★ Release alerts: songs newer than the last look at New releases get NEW.
  const [alertSeen, setAlertSeen] = useState({ on: false, seenAt: null });
  const [voteHistory, setVoteHistory] = useState([]);

  // The song the player has right now: marked wherever it shows.
  const nowId = currentMedia?.id ?? currentMedia?.songId ?? null;

  // ── Today's race ──
  useEffect(() => {
    let alive = true;
    setRace(null);
    setRaceFailed(false);
    fetchRace({ type: 'song', place: { id: area.id, name: area.name, key: placeKey }, limit: 3 })
      .then((board) => { if (alive) setRace(board); })
      .catch((err) => {
        console.error('[Home] race load failed:', err?.message || err);
        if (alive) setRaceFailed(true);
      });
    return () => { alive = false; };
  }, [area.id, area.name, placeKey, raceTry]);

  const view = useMemo(() => raceView(race), [race]);
  const lead = view.entries[0] || null;
  const racePlace = race?.place || { id: area.id, name: area.name, key: placeKey };
  // Fewer than three songs: the artist behind the #1 takes the rest of the view.
  const maker = useRaceArtist(view.entries.length > 0 && view.entries.length < 3 ? lead.artistId : null, lead?.artistName);

  // ── Artists near you + new in the area ──
  useEffect(() => {
    let alive = true;
    fetchStandings({ type: 'artist', jurisdictionId: area.id, genre: 'all', period: 'weekly', limit: 8 })
      .then((board) => { if (alive) setArtists(board.entries); })
      .catch((err) => {
        console.error('[Home] top artists load failed (row hidden):', err?.message || err);
        if (alive) setArtists([]);
      });
    // ★ Top songs this week, in the board's own order. Until this week's first
    //   play, like or vote it's last week's final, and the heading says so.
    fetchStandings({ type: 'song', jurisdictionId: area.id, genre: 'all', period: 'weekly', limit: 12 })
      .then((board) => { if (alive) setWeek(board); })
      .catch((err) => {
        console.error('[Home] top songs this week load failed (section hidden):', err?.message || err);
        if (alive) setWeek(null);
      });
    // ★ Public playlists from the area (community ones set to it, and public
    //   ones made by people who live there), most followed first.
    apiCall({ method: 'get', url: `/v1/playlists/place/${area.id}?limit=12` })
      .then((res) => { if (alive) setPlaceLists((Array.isArray(res.data) ? res.data : []).filter((p) => p?.playlistId && p.songCount > 0)); })
      .catch((err) => {
        console.error('[Home] playlists from the area load failed (sections hidden):', err?.message || err);
        if (alive) setPlaceLists([]);
      });
    apiCall({ method: 'get', url: `/v1/media/new?jurisdictionId=${area.id}&limit=8` })
      .then((res) => { if (alive) setFresh((Array.isArray(res.data) ? res.data : []).map(toSong)); })
      .catch((err) => {
        console.error('[Home] new releases load failed (row hidden):', err?.message || err);
        if (alive) setFresh([]);
      });
    return () => { alive = false; };
  }, [area.id]);

  // ── ★ The playlist spotlight: the most followed community playlist in the
  //   area, else the most followed public one. Its songs come from the
  //   playlist itself; a playlist with nothing playable isn't shown.
  const spotlightPick = useMemo(
    () => placeLists.find((p) => p.type === 'community') || placeLists[0] || null,
    [placeLists],
  );
  useEffect(() => {
    if (!spotlightPick) { setSpotlight(null); return undefined; }
    let alive = true;
    apiCall({ method: 'get', url: `/v1/playlists/${spotlightPick.playlistId}` })
      .then((res) => {
        if (!alive) return;
        const data = res.data || {};
        const tracks = (data.tracks || [])
          .filter((t) => (t.status || 'active') === 'active')
          .map(toTrack)
          .filter((t) => t.url);
        setSpotlight(tracks.length ? { playlist: { ...data, ...spotlightPick }, tracks } : null);
      })
      .catch((err) => {
        console.error('[Home] playlist spotlight load failed (section hidden):', err?.message || err);
        if (alive) setSpotlight(null);
      });
    return () => { alive = false; };
  }, [spotlightPick]);

  // ── Signed in: what you voted today, and new songs from people you follow ──
  useEffect(() => {
    if (!signedIn) { setVoteHistory([]); setFollowing([]); return undefined; }
    let alive = true;
    apiCall({ method: 'get', url: '/v1/vote/history?limit=20', useCache: false })
      .then((res) => { if (alive) setVoteHistory(Array.isArray(res.data) ? res.data : []); })
      .catch((err) => {
        console.error('[Home] vote history load failed:', err?.message || err);
        if (alive) setVoteHistory([]);
      });
    apiCall({ method: 'get', url: '/v1/media/following/new?days=7&limit=12', useCache: false })
      .then((res) => { if (alive) setFollowing((Array.isArray(res.data) ? res.data : []).map(toSong)); })
      .catch((err) => {
        console.error('[Home] following drops load failed (row hidden):', err?.message || err);
        if (alive) setFollowing([]);
      });
    const loadSeen = () => fetchAlertSummary()
      .then((sum) => { if (alive) setAlertSeen({ on: !!sum?.inApp, seenAt: sum?.seenAt || null }); })
      .catch((err) => console.error('[Home] release alert summary failed (no NEW tags):', err?.message || err));
    loadSeen();
    window.addEventListener(ALERTS_CHANGED, loadSeen);
    return () => { alive = false; window.removeEventListener(ALERTS_CHANGED, loadSeen); };
  }, [signedIn, userId]);

  const isNewToYou = (s) => {
    if (!alertSeen.on || !s.createdAt) return false;
    if (!alertSeen.seenAt) return true;
    const made = Date.parse(s.createdAt);
    const seen = Date.parse(alertSeen.seenAt);
    return !Number.isNaN(made) && !Number.isNaN(seen) && made > seen;
  };

  // Same rule as the feed: a daily song vote cast today, in this area.
  const votedToday = useMemo(() => {
    const today = toLocalISO(new Date());
    return voteHistory.some((v) => v?.voteDate === today
      && /^(dai|day)/i.test(v?.interval || 'day')
      && String(v?.targetType || '').toLowerCase() === 'song'
      && (!v?.jurisdictionId || v.jurisdictionId === area.id));
  }, [voteHistory, area.id]);

  // Your playlists first, then saved ones, never twice.
  const library = useMemo(() => {
    const seen = new Set();
    const out = [];
    [...(playlists || []), ...(followedPlaylists || [])].forEach((pl) => {
      const id = pl?.playlistId || pl?.id;
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({ ...pl, id });
    });
    return out.slice(0, 8);
  }, [playlists, followedPlaylists]);

  // ── Actions ──
  // ▶ on the song that's already playing pauses or resumes it.
  const play = useCallback((song) => {
    if (nowId != null && song?.id === nowId && togglePlayPause) { togglePlayPause(); return; }
    if (isGuest) incrementGateSongCount();
    if (!song?.url) { feedback.info('This song is unavailable right now'); return; }
    requestPlay(song);
  }, [nowId, togglePlayPause, isGuest, requestPlay, feedback]);

  // ★ Song menu (⋮). Pressing the same ⋮ again closes it.
  const [songMenu, setSongMenu] = useState(null); // { song, anchor, key }
  const openSongMenu = useCallback((song, anchor) => {
    setSongMenu((current) => (
      current && current.song.id === song.id && anchor && anchor.left !== anchor.right
        && current.anchor?.trigger === anchor.trigger
        ? null
        : { song, anchor, key: Date.now() }
    ));
  }, []);
  const closeSongMenu = useCallback(() => setSongMenu(null), []);
  const requireAccount = useCallback(() => triggerGate('generic'), [triggerGate]);
  const openSong = useCallback((s) => navigate(`/song/${s.id}`), [navigate]);
  const openArtist = useCallback((s) => { if (s.artistId) navigate(`/artist/${s.artistId}`); }, [navigate]);
  const openPlaylist = useCallback((p) => navigate(`/playlist/${p.playlistId || p.id}`), [navigate]);

  const vote = () => {
    if (isGuest || !user) { triggerGate('vote'); return; }
    navigate('/voteawards');
  };

  const openRace = () => navigate(`/charts?type=song&period=daily&genre=all&place=${racePlace.key}`);
  const openChart = (key, period) => navigate(`/charts?type=song&period=${period}&genre=all&place=${key}`);

  // ★ Plays the spotlight playlist from a song (0 = from the top).
  const playSpotlight = (index = 0) => {
    if (!spotlight) return;
    if (isGuest) incrementGateSongCount();
    const pl = spotlight.playlist;
    requestPlayCollection?.({
      tracks: spotlight.tracks,
      playlist: { playlistId: pl.playlistId, id: pl.playlistId, name: pl.name },
      startIndex: index,
    });
  };

  // On phones the header is only its buttons while it's over the cover, and
  // turns to glass as the words reach it (hooks/useArtHero, homePage.scss).
  const skyRef = useRef(null);
  useArtHero(skyRef, { deep: '#07090f' });

  // ── The race's words ──
  let raceLine = 'Live today';
  if (view.live) {
    const t = formatCloseTime(race?.closesAt);
    if (t) raceLine = `Live, closes ${/^12:00\s?AM$/i.test(t) ? 'at midnight' : `at ${t}`}`;
  } else {
    raceLine = describeBoard(race).title;
  }
  const leadSong = lead ? entryToSong(lead) : null;
  const leadNow = leadSong != null && nowId != null && nowId === leadSong.id;

  const voteBtn = signedIn && votedToday ? (
    <p className="hm-voted" role="status"><CheckGlyph />You voted today. Next race at midnight</p>
  ) : (
    <button type="button" className="mk-pill mk-pill--vote hm-vote" onClick={vote}>
      <VoteGlyph />{signedIn ? 'Vote in today’s race' : 'Sign in to vote'}
    </button>
  );

  const card = (s, extra = {}) => (
    <SongCard
      key={s.id}
      song={s}
      isNow={nowId != null && nowId === s.id}
      playing={isPlaying}
      onOpen={openSong}
      onPlay={(e, song) => play(song)}
      onArtist={openArtist}
      onMenu={openSongMenu}
      menuOpen={songMenu?.song?.id === s.id}
      {...extra}
    />
  );

  const weekSongs = (week?.entries || []).map(entryToSong);
  const otherLists = placeLists.filter((p) => p.playlistId !== spotlight?.playlist?.playlistId);
  const spotSongs = spotlight ? spotlight.playlist.songCount || spotlight.tracks.length : 0;

  return (
    <Layout>
      <div className="hm mk-page">
        {/* ── WHAT'S [AREA] PLAYING ── */}
        <section className={`hm-race${lead || (!race && !raceFailed) ? '' : ' is-bare'}`} aria-label="Today's race" aria-busy={!race && !raceFailed}>
          <div className="hm-race__stage">
            {/* The leader's cover, sharp. It opens the song, like every cover. */}
            {lead && (
              <button type="button" className="hm-race__art" onClick={() => openSong(leadSong)} tabIndex={-1} aria-hidden="true">
                <Picture src={lead.artwork} morph={`song:${lead.id}`} eager />
              </button>
            )}
            {!race && !raceFailed && <span className="hm-race__art mk-sk" aria-hidden="true" />}
            <span className="hm-race__shade" aria-hidden="true" />

            <span className="hm-race__sky" ref={skyRef} aria-hidden="true" /> {/* the open cover above the words */}
            <div className="hm-race__main">
              <h1 className="hm-race__kicker">What&rsquo;s <em>{racePlace.name}</em> playing</h1>

              {lead && (
                <>
                  <button type="button" className="hm-race__title" style={titleSize(lead.name)} onClick={() => openSong(leadSong)}>{lead.name}</button>
                  <div className="hm-race__by">
                    <button type="button" onClick={() => openArtist(leadSong)}>{leadSong.artist}</button>
                    <span className="hm-race__state">{view.live && <Eq />}{raceLine}</span>
                  </div>
                  {!view.live && <p className="hm-race__next">Today&rsquo;s race starts with the first play, like or vote.</p>}
                </>
              )}
              {!race && !raceFailed && (
                <><span className="mk-sk hm-sk--title" aria-hidden="true" /><span className="mk-sk hm-sk--by" aria-hidden="true" /></>
              )}
              {raceFailed && <p className="hm-race__next">Today&rsquo;s race couldn&rsquo;t load.</p>}
              {race && view.mode === 'none' && <p className="hm-race__next">The first song out of {racePlace.name} opens the race.</p>}

              <div className="hm-race__cta">
                {lead && <PlayBtn tone="white" size={58} className="hm-race__play" title={lead.name} isNow={leadNow} playing={isPlaying} onClick={() => play(leadSong)} />}
                {raceFailed && <button type="button" className="mk-pill mk-pill--white" onClick={() => setRaceTry((n) => n + 1)}>Try again</button>}
                {voteBtn}
              </div>
            </div>
          </div>

          {/* #2 and #3. With fewer than three songs, the artist behind the #1. */}
          {(view.entries.length > 0 || (!race && !raceFailed)) && (
            <div className="hm-race__side">
              {!race && (
                <ul className="hm-race__behind" aria-hidden="true">
                  <li className="mk-sk hm-sk--cover" /><li className="mk-sk hm-sk--cover" />
                </ul>
              )}
              {race && (
                <ul className={`hm-race__behind${view.mode === 'solo' ? ' is-solo' : ''}`}>
                  {view.entries.slice(1).map((e, i) => {
                    const s = entryToSong(e);
                    return (
                      <BehindSong key={e.id} song={s} rank={i + 2} isNow={nowId != null && nowId === e.id} playing={isPlaying}
                        onOpen={openSong} onPlay={play} onMenu={openSongMenu} />
                    );
                  })}
                  {maker && (
                    <li className="hm-maker">
                      <ArtistPanel artist={maker} tag={view.mode === 'solo' ? 'Made by' : 'Behind the #1'} onOpen={(a) => navigate(`/artist/${a.id}`)} />
                    </li>
                  )}
                </ul>
              )}
              {race && (
                <button type="button" className="mk-link hm-race__more" onClick={openRace}>See the full race <ChevronGlyph /></button>
              )}
            </div>
          )}
        </section>

        <div className="hm-rewind"><RewindBanner /></div> {/* ★ Dec 1 – Jan 15 only */}

        {/* ── SIGNED OUT: join ── */}
        {!signedIn && (
          <section className="mk-sec hm-join" aria-labelledby="hm-join">
            <h2 className="mk-h2" id="hm-join">Your city, <em>your charts</em></h2>
            <p>Sign in to vote, save playlists and follow artists near you.</p>
            <button type="button" className="mk-pill mk-pill--white" onClick={() => navigate('/login')}>Sign in or join</button>
          </section>
        )}

        {/* ── JUMP BACK IN ── */}
        {signedIn && library.length > 0 && (
          <section className="mk-sec" aria-labelledby="hm-jump">
            <Head id="hm-jump" title="Jump back in" />
            <div className="hm-jump">
              {library.map((pl) => (
                <button key={pl.id} type="button" className="hm-tile" onClick={() => openPlaylist(pl)}>
                  <Picture src={playlistArts(pl)[0]} morph={`playlist:${pl.id}`} />
                  <span className="hm-tile__name">{pl.name || 'Playlist'}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* ── NEW FROM ARTISTS YOU FOLLOW ── */}
        {signedIn && following.length > 0 && (
          <section className="mk-sec" aria-labelledby="hm-follow">
            <Head id="hm-follow" title="New from artists you follow" />
            <Shelf count={following.length} cols={6} min={4} card={156}>{following.map((s) => card(s, { isNew: isNewToYou(s) }))}</Shelf>
          </section>
        )}

        {/* ── ★ TOP SONGS THIS WEEK ── */}
        {weekSongs.length > 1 && (
          <section className="mk-sec" aria-labelledby="hm-week">
            <Head
              id="hm-week"
              title={week.state === 'LIVE' ? 'Top songs this week' : 'Last week’s top songs'}
              action="See all"
              onAction={() => openChart(placeKey, 'weekly')}
            />
            <ol className="hm-top" style={{ '--rows': Math.min(4, weekSongs.length), '--top-cols': Math.ceil(weekSongs.length / 4) }}>
              {weekSongs.map((s, i) => (
                <TopRow key={s.id} song={s} rank={i + 1} isNow={nowId != null && nowId === s.id} playing={isPlaying}
                  onOpen={openSong} onPlay={play} onArtist={openArtist} onMenu={openSongMenu} menuOpen={songMenu?.song?.id === s.id} />
              ))}
            </ol>
          </section>
        )}

        {/* ── NEW IN [AREA] ── */}
        {fresh.length > 0 && (
          <section className="mk-sec" aria-labelledby="hm-fresh">
            <Head id="hm-fresh" title={<>New in <em>{area.name}</em></>} />
            <Shelf count={fresh.length} cols={5} card={228}>{fresh.map((s) => card(s))}</Shelf>
          </section>
        )}

        {/* ── ★ THE PLAYLIST SPOTLIGHT ── */}
        {spotlight && (() => {
          const pl = spotlight.playlist;
          const community = pl.type === 'community';
          return (
            <section className="hm-spot" aria-labelledby="hm-spot-name">
              <button type="button" className="hm-spot__art" onClick={() => openPlaylist(pl)} tabIndex={-1} aria-hidden="true">
                <Picture src={playlistArts(pl)[0]} morph={`playlist:${pl.playlistId}`} />
              </button>
              <div className="hm-spot__body">
                <p className="hm-spot__eyebrow">
                  {community ? <>The <em>{area.name}</em> community&rsquo;s pick</> : <>Popular in <em>{area.name}</em></>}
                </p>
                <h2 className="hm-spot__name" id="hm-spot-name" style={titleSize(pl.name)}>
                  <button type="button" onClick={() => openPlaylist(pl)}>{pl.name}</button>
                </h2>
                <div className="hm-spot__row">
                  <PlayBtn tone="white" size={60} title={pl.name} onClick={() => playSpotlight(0)} />
                  <p className="hm-spot__meta">
                    {community ? 'Community playlist' : pl.creatorName ? `Playlist by ${pl.creatorName}` : 'Playlist'}
                    <br />
                    {[followersLine(pl.followerCount), `${spotSongs} song${spotSongs === 1 ? '' : 's'}`].filter(Boolean).join(', ')}
                  </p>
                </div>
                <ol className="hm-spot__list">
                  {spotlight.tracks.slice(0, 5).map((t, i) => {
                    const on = nowId != null && nowId === t.id;
                    return (
                      <li key={`${t.id}-${i}`}>
                        <button type="button" className={`hm-spot__track${on ? ' is-now' : ''}`} onClick={() => (on ? play(t) : playSpotlight(i))}
                          aria-label={`${on && isPlaying ? 'Pause' : 'Play'} ${t.title} by ${t.artist}`}>
                          <span className="hm-spot__num" aria-hidden="true">{on ? <Eq on={isPlaying} /> : i + 1}</span>
                          <span className="hm-spot__song mk-cut"><b>{t.title}</b> <span>{t.artist}</span></span>
                          {songLength(t.duration) && <span className="hm-spot__time">{songLength(t.duration)}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <button type="button" className="mk-link" onClick={() => openPlaylist(pl)}>Go to playlist</button>
              </div>
            </section>
          );
        })()}

        {/* ── ★ PLAYLISTS FROM [AREA] ── */}
        {otherLists.length > 0 && (
          <section className="mk-sec" aria-labelledby="hm-lists">
            <Head id="hm-lists" title={<>Playlists from <em>{area.name}</em></>} action="See all"
              onAction={() => navigate(`/discover?type=playlist&jid=${area.id}`)} />
            <Shelf count={otherLists.length} cols={5} card={156}>
              {otherLists.map((p) => (
                <PlaylistCard key={p.playlistId} playlist={p} onOpen={openPlaylist}
                  by={[p.creatorName, `${p.songCount} song${p.songCount === 1 ? '' : 's'}`].filter(Boolean).join(', ')} />
              ))}
            </Shelf>
          </section>
        )}

        {/* ── ★ CHARTS ── */}
        <section className="mk-sec" aria-labelledby="hm-charts">
          <Head id="hm-charts" title="Charts" />
          <Shelf as="div" count={placeKey === 'harlem' ? 4 : 5} cols={5} min={4} card={172} gap={14} className="hm-charts">
            {chartTiles(area, placeKey).map((c) => (
              <button key={`${c.placeKey}-${c.period}`} type="button" className="hm-chart" onClick={() => openChart(c.placeKey, c.period)}>
                <span className="hm-chart__disc" style={{ background: c.disc }} aria-hidden="true"><i /></span>
                <span className="hm-chart__place">{c.place}</span>
                <span className="hm-chart__title">Top songs<br />{c.label}</span>
              </button>
            ))}
          </Shelf>
        </section>

        {/* ── ARTISTS NEAR YOU ── */}
        {artists.length > 0 && (
          <section className="mk-sec" aria-labelledby="hm-near">
            <Head id="hm-near" title="Artists near you" />
            <Shelf as="div" count={artists.length} cols={6} min={5} card={132} gap={16} className="hm-artists">
              {artists.map((a) => (
                <button key={a.id} type="button" className="hm-artist" onClick={() => navigate(`/artist/${a.id}`)}>
                  <Picture src={a.artwork} morph={`artist:${a.id}`} initial={a.name} />
                  <span className="hm-artist__name mk-cut">{a.name}</span>
                </button>
              ))}
            </Shelf>
          </section>
        )}

        {/* ── AD SPACE (none for Unis Plus) ── */}
        <AdSlot placement="feed" className="mk-ad" />
      </div>
      {/* Yesterday's winner, announced once per award */}
      {signedIn && <LastWonNotification />}
      <AuthGateSheet {...gateProps} />
      {songMenu && (
        <SongMenu
          key={songMenu.key}
          song={songMenu.song}
          anchor={songMenu.anchor}
          onClose={closeSongMenu}
          onPlayNow={play}
          isGuest={isGuest}
          onRequireAccount={requireAccount}
        />
      )}
    </Layout>
  );
};

export default HomePage;

// src/NewReleases.jsx — new music in Messages.
//
//   NewMusicTile     first in the circles at the top of the inbox: a stack of
//                    the newest covers and how many you haven't seen. Release
//                    alerts from artists you follow; when there are none (or
//                    In Unis alerts are off), the newest songs from your area.
//   NewReleasesView  the list it opens: newest first, unseen ones tinted, the
//                    artist's note, one-tap play. Alerts are kept 90 days,
//                    nothing capped. Opening it marks everything seen (the
//                    badge clears). mode="area" lists your area's newest songs.
import React, { useCallback, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Play } from 'lucide-react';
import { apiCall } from './components/axiosInstance';
import { PlayerContext } from './context/playercontext';
import { useFeedback } from './context/FeedbackContext';
import buildUrl from './utils/buildUrl';
import {
  ALERTS_CHANGED,
  alertGroup,
  alertPath,
  alertVerb,
  alertWhen,
  fetchAlertSummary,
  fetchAlerts,
  markAlertsSeen,
} from './utils/releaseAlerts';
import './releaseAlerts.scss';
import { nameOf } from './utils/displayName';

// The newest songs from an area, shaped like release alerts so the list below
// shows both the same way.
const fetchAreaSongs = (areaId, limit) => apiCall({
  method: 'get',
  url: `/v1/media/new?jurisdictionId=${areaId}&limit=${limit}`,
}).then((res) => (Array.isArray(res.data) ? res.data : [])
  .filter((s) => s?.songId || s?.id)
  .map((s) => ({
    alertId: `area-${s.songId || s.id}`,
    kind: 'SONG',
    songId: s.songId || s.id,
    artistId: s.artist?.userId || s.artistId,
    artistName: nameOf(s.artist) || 'Unknown artist',
    coverUrl: s.artworkUrl,
    title: s.title || 'Untitled',
    at: s.createdAt,
    unseen: false,
  })));

export const NewMusicTile = ({ areaId, onOpen }) => {
  // { covers, unseen, mode } — mode: 'alerts' | 'area'
  const [tile, setTile] = useState(null);

  const load = useCallback(async () => {
    let next = null;
    try {
      const summary = await fetchAlertSummary();
      if (summary?.inApp && summary.preview?.length) {
        next = {
          mode: 'alerts',
          covers: summary.preview.map((it) => ({ id: it.alertId, url: buildUrl(it.coverUrl) })),
          unseen: Number(summary.unseen || 0),
        };
      }
    } catch (err) {
      console.error('Release alert summary failed:', err);
    }
    if (!next && areaId) {
      try {
        const songs = await fetchAreaSongs(areaId, 3);
        if (songs.length) {
          next = {
            mode: 'area',
            covers: songs.map((s) => ({ id: s.alertId, url: buildUrl(s.coverUrl) })),
            unseen: 0,
          };
        }
      } catch (err) {
        console.error('New songs from the area failed:', err);
      }
    }
    return next;
  }, [areaId]);

  useEffect(() => {
    let alive = true;
    const refresh = () => load().then((next) => { if (alive) setTile(next); });
    refresh();
    window.addEventListener(ALERTS_CHANGED, refresh);
    return () => {
      alive = false;
      window.removeEventListener(ALERTS_CHANGED, refresh);
    };
  }, [load]);

  if (!tile) return null;

  return (
    <button
      type="button"
      className="udm-strip__item"
      onClick={() => onOpen(tile.mode)}
      aria-label={tile.unseen > 0 ? `New music, ${tile.unseen} new` : 'New music'}
    >
      <span className={`udm-stack udm-stack--${Math.min(tile.covers.length, 3)}`} aria-hidden="true">
        {tile.covers.slice(0, 3).map((c) => (c.url
          ? <img key={c.id} src={c.url} alt="" />
          : <span key={c.id} />))}
        {tile.unseen > 0 && <b className="udm-count udm-stack__count">{tile.unseen > 99 ? '99+' : tile.unseen}</b>}
      </span>
      <span className="udm-strip__name udm-strip__name--strong">New music</span>
    </button>
  );
};

const toTrack = (s, fallbackArtist, fallbackCover) => {
  const id = s.songId || s.id;
  return {
    ...s,
    id,
    songId: id,
    playlistItemId: id,
    type: 'song',
    title: s.title || 'Untitled',
    artist: nameOf(s.artist) || fallbackArtist,
    artistName: nameOf(s.artist) || fallbackArtist,
    artistId: s.artist?.userId || s.artistId,
    artworkUrl: buildUrl(s.artworkUrl) || buildUrl(fallbackCover),
    artwork: buildUrl(s.artworkUrl) || buildUrl(fallbackCover),
    url: buildUrl(s.fileUrl),
    fileUrl: buildUrl(s.fileUrl),
    duration: s.duration || 0,
    explicit: !!s.explicit,
  };
};

export const NewReleasesView = ({ onBack, mode = 'alerts', area = null }) => {
  const feedback = useFeedback();
  const { requestPlay, requestPlayCollection } = useContext(PlayerContext);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(null);
  const [fromArea, setFromArea] = useState(mode === 'area');
  const areaId = area?.id || null;

  useEffect(() => {
    let active = true;
    const showArea = async () => {
      const songs = areaId ? await fetchAreaSongs(areaId, 20) : [];
      if (!active) return;
      setFromArea(songs.length > 0);
      setItems(songs);
    };
    (mode === 'area' ? Promise.resolve([]) : fetchAlerts())
      .then((list) => {
        if (!active) return undefined;
        if (!list.length) return showArea();
        setItems(list);
        if (list.some((i) => i.unseen)) {
          markAlertsSeen().catch((err) => console.error('Marking alerts seen failed:', err));
        }
        return undefined;
      })
      .catch((err) => {
        console.error('Release alerts failed:', err);
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [mode, areaId]);

  const anyTinted = (items || []).some((i) => i.unseen);

  const play = async (it) => {
    setBusy(it.alertId);
    try {
      if (it.kind === 'RELEASE') {
        const res = await apiCall({ url: `/v1/releases/${it.releaseId}`, method: 'get', useCache: false });
        const rel = res.data?.release;
        const tracks = (res.data?.tracks || []).map((s) => toTrack(s, it.artistName, rel?.coverUrl)).filter((t) => t.url);
        if (!tracks.length) throw new Error('nothing playable');
        requestPlayCollection({
          tracks,
          playlist: { playlistId: it.releaseId, name: rel?.title || it.title, coverUrl: buildUrl(rel?.coverUrl) || tracks[0].artworkUrl },
        });
      } else {
        const res = await apiCall({ url: `/v1/media/song/${it.songId}`, method: 'get', useCache: false });
        const track = toTrack({ ...res.data, artistId: it.artistId }, it.artistName, it.coverUrl);
        if (!track.url) throw new Error('nothing playable');
        requestPlay(track);
      }
    } catch (err) {
      console.error('Playing from alerts failed:', err);
      feedback.error(`Couldn't play ${it.title}. Try again.`);
    } finally {
      setBusy(null);
    }
  };

  let lastGroup = null;

  return (
    <div className="ra-view">
      <header className="udm-list__head udm-list__head--sub ra-view__head">
        <button type="button" className="udm-round" onClick={onBack} aria-label="Back to messages">
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        <h1 className="udm-list__title udm-list__title--sub">New music</h1>
        {anyTinted && (
          <button
            type="button"
            className="ra-view__seen"
            onClick={() => setItems((list) => list.map((i) => ({ ...i, unseen: false })))}
          >
            Mark all seen
          </button>
        )}
      </header>
      <div className="udm-list__scroll">
        {items?.length !== 0 && (
          <p className="ra-view__lede">
            {fromArea ? <>The newest from <em>{area?.name || 'your area'}</em></> : 'From artists you follow. Kept for 90 days.'}
          </p>
        )}
        {error ? (
          <p className="ra-empty">Couldn’t load your new releases. Try again later.</p>
        ) : items === null ? (
          <p className="ra-empty" role="status">Loading…</p>
        ) : items.length === 0 ? (
          <div className="ra-none">
            <h2>
              Nothing <em>new</em> yet
            </h2>
            <p>When an artist you follow drops a song, EP, mixtape or album, it shows up here.</p>
            <Link to="/findpage" className="ra-none__go">Find artists near you</Link>
          </div>
        ) : (
          <ul className="ra-list">
            {items.map((it) => {
              const group = alertGroup(it.at);
              const head = group !== lastGroup ? group : null;
              lastGroup = group;
              const art = buildUrl(it.coverUrl);
              return (
                <React.Fragment key={it.alertId}>
                  {head && <li className="ra-list__group">{head}</li>}
                  <li className={`ra-item ${it.unseen ? 'is-new' : ''}`}>
                    <Link to={alertPath(it)} className="ra-item__link">
                      {art ? <img src={art} alt="" className="ra-item__art" /> : <span className="ra-item__art" aria-hidden="true" />}
                      <span className="ra-item__text">
                        <span className="ra-item__who">
                          <b>{it.artistName}</b> {alertVerb(it)} · {alertWhen(it.at)}
                        </span>
                        <span className="ra-item__title">{it.title}</span>
                        {it.note && <span className="ra-item__note">“{it.note}”</span>}
                      </span>
                    </Link>
                    <button
                      type="button"
                      className="ra-item__play"
                      aria-label={`Play ${it.title}`}
                      disabled={busy === it.alertId}
                      onClick={() => play(it)}
                    >
                      <Play size={17} fill="currentColor" aria-hidden="true" />
                    </button>
                  </li>
                </React.Fragment>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

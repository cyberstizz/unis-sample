// src/PosterPage.jsx
//
// Poster — /poster/:kind/:id (kind: song | artist | release). A letter-size
// page an artist prints at home: their art, a 3-inch Unis Code (scans from
// about 2.5 ft, by the 10:1 rule) and 8 tear-off tabs, each with its own
// 2.2 cm code, for corkboards, barbershops and bodegas.
//
// "Scan to listen": the code opens the song (or artist, or release) page,
// with the artist's referral, like every share link. Opened from Poster in
// the share sheet on an artist's own song or page. Standalone (no sidebar,
// no player), so printing gives just the sheet.

import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { apiCall } from './components/axiosInstance';
import { buildUrl } from './utils/buildUrl';
import { shareUrl } from './utils/shareLink';
import { qrPath, codeInk, themeColor, QUIET } from './utils/shareCode';
import { useThemeLogo } from './utils/themeLogo';
import './posterPage.scss';
import { nameOf } from './utils/displayName';

const TABS = [0, 1, 2, 3, 4, 5, 6, 7];

async function loadPoster(kind, id) {
  if (kind === 'song') {
    const { data } = await apiCall({ method: 'get', url: `/v1/media/song/${id}` });
    const area = data?.jurisdiction?.name || '';
    return {
      title: data?.title || 'Untitled',
      by: nameOf(data?.artist) || '',
      area,
      art: buildUrl(data?.artworkUrl) || null,
      round: false,
    };
  }
  if (kind === 'artist') {
    const { data } = await apiCall({ method: 'get', url: `/v1/users/profile/${id}` });
    return {
      title: data?.username || 'Artist',
      by: '',
      area: data?.jurisdiction?.name || '',
      art: buildUrl(data?.photoUrl) || null,
      round: true,
    };
  }
  if (kind === 'release') {
    const { data } = await apiCall({ method: 'get', url: `/v1/releases/${id}`, useCache: false });
    const rel = data?.release;
    if (!rel) throw new Error('This release isn’t available.');
    const first = (data?.tracks || [])[0];
    return {
      title: rel.title || 'Release',
      by: rel.artistName || '',
      area: rel.jurisdictionName || first?.jurisdiction?.name || '',
      art: buildUrl(rel.coverUrl) || buildUrl(first?.artworkUrl) || null,
      round: false,
    };
  }
  throw new Error('There’s no poster for this page.');
}

export default function PosterPage() {
  const { kind, id } = useParams();
  const navigate = useNavigate();
  const logo = useThemeLogo();   // the Unis logo in your theme colour
  const [poster, setPoster] = useState(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([loadPoster(kind, id), shareUrl(kind, id)])
      .then(([p, u]) => { if (alive) { setPoster(p); setUrl(u); } })
      .catch((err) => {
        console.warn('[Poster] action=load status=fail', err?.message);
        if (alive) setError(err?.response?.data?.error || err?.message || 'The poster didn’t load.');
      });
    return () => { alive = false; };
  }, [kind, id]);

  useEffect(() => {
    if (poster) document.title = `Poster · ${poster.title} · Unis`;
  }, [poster]);

  const ink = codeInk(themeColor());
  const code = url ? qrPath(url) : null;
  const box = code ? code.size + QUIET * 2 : 1;
  const area = poster?.area || 'your neighborhood';

  const Code = ({ className, label }) => (code ? (
    <svg className={className} role="img" aria-label={label} viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`} shapeRendering="crispEdges">
      <path d={code.d} fill={ink} />
    </svg>
  ) : null);

  return (
    <div className="pp">
      <div className="pp-bar">
        <button type="button" className="pp-btn" onClick={() => navigate(-1)}><ArrowLeft size={17} aria-hidden="true" />Back</button>
        <span className="pp-bar__hint">Letter size. In the print window, set margins to None and scale to 100%.</span>
        <button type="button" className="pp-btn pp-btn--primary" onClick={() => window.print()} disabled={!poster || !code}>
          <Printer size={17} aria-hidden="true" />Print
        </button>
      </div>

      {error && <p className="pp-msg">{error}</p>}
      {!error && !poster && <p className="pp-msg" aria-busy="true">Making your poster…</p>}

      {poster && (
        <div className="pp-stage">
          <article className="pp-sheet" aria-label={`Poster for ${poster.title}`}>
            <div className="pp-main">
              <div className="pp-top">
                <div className={`pp-art ${poster.round ? 'is-round' : ''}`}>
                  {poster.art ? <img src={poster.art} alt="" /> : null}
                </div>
                <div className="pp-names">
                  {poster.area && <div className="pp-kicker" style={{ color: ink }}>{poster.area.toUpperCase()}’S OWN</div>}
                  <div className="pp-title">{poster.title}</div>
                  {poster.by && <div className="pp-by">{poster.by}</div>}
                </div>
              </div>

              <div className="pp-mid">
                <div className="pp-code">
                  <Code className="pp-code__svg" label={`Scan code for ${poster.title}`} />
                  <div className="pp-code__addr">unismusic.com</div>
                </div>
                <div className="pp-call">
                  <div className="pp-head">Scan to listen</div>
                  <p className="pp-body">
                    Hear {poster.title} on Unis, where {area} decides what’s next. Then vote for it in {area}’s daily race.
                  </p>
                  <div className="pp-free">
                    <img className="pp-logo" src={logo} alt="Unis" />
                    <span>Free. Point your phone camera at the code.</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pp-tabs" aria-label="Tear-off tabs">
              {TABS.map((n) => (
                <div key={n} className="pp-tab">
                  <Code className="pp-tab__svg" label="Small scan code" />
                  <span className="pp-tab__t">{poster.title}</span>
                </div>
              ))}
            </div>
          </article>
        </div>
      )}
    </div>
  );
}

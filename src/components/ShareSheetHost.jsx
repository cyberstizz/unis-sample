// src/components/ShareSheetHost.jsx
//
// The one share sheet for songs, artists, playlists and albums/EPs, with a
// scannable Unis Code (utils/shareCode.js). Mounted once in App; any page
// opens it with openShareSheet({...}).
//
// Phones: a sheet from the bottom — the code card, then Share link, Copy link,
// Save picture and (on an artist's own song or page) Poster.
// Computers: a centred dialog — the card on the left, the actions on the right.
//
// The link and the code carry the sharer's referral when signed in, the
// same link shareUrl() already makes. Escape or the ✕ closes it.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Copy, Download, Printer, Share2, X } from 'lucide-react';
import { shareUrl } from '../utils/shareLink';
import { qrPath, codeInk, themeColor, onShareSheet, drawShareCard, slug, QUIET } from '../utils/shareCode';
import { useFeedback, errorMessage } from '../context/FeedbackContext';
import './shareSheet.scss';

const KIND_LABEL = { song: 'song', video: 'video', artist: 'page', playlist: 'playlist', release: 'release' };

export default function ShareSheetHost() {
  const navigate = useNavigate();
  const feedback = useFeedback();
  const [item, setItem] = useState(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const closeRef = useRef(null);
  const returnFocus = useRef(null);

  useEffect(() => onShareSheet((payload) => {
    returnFocus.current = document.activeElement;
    setUrl('');
    setItem(payload);
  }), []);

  const close = useCallback(() => {
    setItem(null);
    setTimeout(() => returnFocus.current?.focus?.(), 0);
  }, []);

  // The link (with the sharer's referral) for this item.
  useEffect(() => {
    if (!item || item.blocked) return undefined;
    let alive = true;
    shareUrl(item.kind, item.id).then((u) => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [item]);

  useEffect(() => {
    if (!item) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [item, close]);

  if (!item) return null;

  const signedIn = !!localStorage.getItem('token');
  const label = KIND_LABEL[item.kind] || 'page';
  const primary = themeColor();
  const ink = codeInk(primary);
  const code = url ? qrPath(url) : null;
  const box = code ? code.size + QUIET * 2 : 1;

  const shareLink = async () => {
    try {
      await navigator.share({ title: item.title, text: item.subtitle ? `${item.title} · ${item.subtitle} on Unis` : `${item.title} on Unis`, url });
    } catch (err) {
      if (err?.name !== 'AbortError') console.warn('[Share] share sheet failed:', err?.message);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      feedback.success('Link copied');
    } catch {
      feedback.info(`Copy this link: ${url}`);
    }
  };

  const savePicture = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await drawShareCard({ url, title: item.title, subtitle: item.subtitle, artUrl: item.artUrl, round: item.round });
      const file = new File([blob], `${slug(item.title)}-unis-code.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] }) && window.matchMedia('(pointer: coarse)').matches) {
        try {
          await navigator.share({ files: [file], title: item.title });
          return;
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 4000);
      feedback.success(`${file.name} downloaded`);
    } catch (err) {
      feedback.error(errorMessage(err, 'The picture didn’t make it. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const openPoster = () => {
    close();
    navigate(`/poster/${item.kind}/${item.id}`);
  };

  const canShareSheet = typeof navigator !== 'undefined' && !!navigator.share;

  // The sheet lives in <body>, outside #root where [data-theme] is set, so it
  // carries the theme itself (same fix as the toasts in FeedbackContext).
  const theme = document.getElementById('root')?.getAttribute('data-theme') || undefined;

  return createPortal(
    <div className="shs" data-theme={theme} role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <section className="shs-panel" role="dialog" aria-modal="true" aria-labelledby="shs-title">
        <span className="shs-grip" aria-hidden="true" />
        <div className="shs-head">
          <h2 id="shs-title">{item.kind === 'artist' && item.canPoster ? 'Share your page' : 'Share'}</h2>
          <button type="button" className="shs-close" aria-label="Close" onClick={close} ref={closeRef}><X size={17} aria-hidden="true" /></button>
        </div>

        <div className="shs-body">
          <div className="shs-card" style={{ background: `linear-gradient(160deg, ${primary} 0%, color-mix(in srgb, ${primary} 40%, #0b0f1c) 100%)` }}>
            <div className="shs-card__top">
              <span className={`shs-art ${item.round ? 'is-round' : ''}`} aria-hidden="true">
                {item.artUrl ? <img src={item.artUrl} alt="" /> : null}
              </span>
              <span className="shs-card__text">
                <span className="shs-card__title">{item.title}</span>
                {item.subtitle && <span className="shs-card__sub">{item.subtitle}</span>}
              </span>
            </div>

            {item.blocked ? (
              <p className="shs-blocked">{item.blocked}</p>
            ) : (
              <div className="shs-code">
                {code ? (
                  <svg role="img" aria-label={`Scan code for ${item.title}`} viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`} shapeRendering="crispEdges">
                    <path d={code.d} fill={ink} />
                  </svg>
                ) : <span className="shs-code__wait" aria-label="Making the code" />}
                <span className="shs-code__addr">unismusic.com · {item.title}</span>
              </div>
            )}

            <div className="shs-card__foot">Scan with your phone camera</div>
          </div>

          <div className="shs-side">
            <p className="shs-note">
              {signedIn
                ? 'Anyone who joins from your code or link counts as your referral.'
                : 'Sign in to get credit when people join from your code. The code still works.'}
            </p>
            {!item.blocked && (
              <div className="shs-actions">
                {canShareSheet && (
                  <button type="button" className="shs-act shs-act--main" onClick={shareLink} disabled={!url}>
                    <span className="shs-act__ic"><Share2 size={19} aria-hidden="true" /></span>
                    <span className="shs-act__text"><span className="shs-act__t">Share link</span><span className="shs-act__s">Messages, WhatsApp, Instagram…</span></span>
                  </button>
                )}
                <button type="button" className={`shs-act ${canShareSheet ? '' : 'shs-act--main'}`} onClick={copyLink} disabled={!url}>
                  <span className="shs-act__ic"><Copy size={19} aria-hidden="true" /></span>
                  <span className="shs-act__text"><span className="shs-act__t">Copy link</span><span className="shs-act__s">The link to this {label}</span></span>
                </button>
                <button type="button" className="shs-act" onClick={savePicture} disabled={!url || busy}>
                  <span className="shs-act__ic"><Download size={19} aria-hidden="true" /></span>
                  <span className="shs-act__text"><span className="shs-act__t">{busy ? 'Making it…' : 'Save picture'}</span><span className="shs-act__s">This card, for stories and flyers</span></span>
                </button>
                {item.canPoster && (
                  <button type="button" className="shs-act shs-act--poster" onClick={openPoster}>
                    <span className="shs-act__ic"><Printer size={19} aria-hidden="true" /></span>
                    <span className="shs-act__text"><span className="shs-act__t">Poster</span><span className="shs-act__s">Letter size, prints at home, with tear-off tabs</span></span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}

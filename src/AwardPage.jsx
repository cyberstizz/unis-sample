// ─────────────────────────────────────────────────────────────────────────────
// /award/:awardId — a winner's share page. The link in every winner email.
//
// ★ Dec 2026: every win is a record (components/RecordCard). Drag across it,
// move the mouse over it, or tilt the phone, and the light turns around it.
// Its finish comes from the race: silver (Day), rainbow (Week), gold (Month,
// Quarter, Half-Year), black with stars (Year).
// iPhones ask once for tilt, from the "Tilt to shine" button; dragging
// always works. Reduce Motion keeps the light still.
//
// Three actions, as before:
//   Share     — the phone's share sheet with the card image (Instagram,
//               TikTok, Messages…); falls back to the link where files can't
//               be shared.
//   Save image, Copy link.
// The image (the same card, drawn on a canvas by utils/awardCard) comes as a Story (9:16, the default) or a Post (4:5).
// Below them, the winning song (or the artist) with a way to play or visit.
// Data: GET /v1/awards/{awardId}/card (public).
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Play, Smartphone } from 'lucide-react';
import Layout from './layout';
import UnisLoader from './components/UnisLoader';
import { apiCall } from './components/axiosInstance';
import { useFeedback } from './context/FeedbackContext';
import { useAuth } from './context/AuthContext';
import { buildUrl } from './utils/buildUrl';
import { awardName, awardPeriod, awardPlace } from './utils/awardText';
import { cardBlob, cardFileName, drawAwardCard } from './utils/awardCard';
import RecordCard from './components/RecordCard';
import { finishForInterval, prefersReducedMotion, requestTilt, tiltNeedsAsk } from './utils/foil';
import './awardPage.scss';

const AwardPage = () => {
  const { awardId } = useParams();
  const canvasRef = useRef(null);
  const [card, setCard] = useState(null);
  const [error, setError] = useState('');
  const [image, setImage] = useState('');
  const [format, setFormat] = useState('story'); // 'story' (9:16) | 'post' (4:5)
  const feedback = useFeedback();
  const { theme, user } = useAuth();
  const mine = !!card && !!user?.userId && user.userId === card.artistId;
  const [askTilt, setAskTilt] = useState(() => tiltNeedsAsk());
  const [still] = useState(() => prefersReducedMotion());
  const [coarse] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && !!window.matchMedia('(pointer: coarse)')?.matches);

  useEffect(() => {
    let cancelled = false;
    setCard(null);
    setError('');
    apiCall({ method: 'get', url: `/v1/awards/${encodeURIComponent(awardId)}/card`, useCache: false })
      .then((res) => { if (!cancelled) setCard(res.data); })
      .catch((err) => {
        console.error('[Award] load failed:', err?.message);
        if (!cancelled) setError(err?.response?.status === 404 ? 'This award isn’t available.' : 'This award couldn’t load. Try again in a minute.');
      });
    return () => { cancelled = true; };
  }, [awardId]);

  useEffect(() => {
    if (!card || !canvasRef.current) return;
    let cancelled = false;
    setImage('');
    drawAwardCard(canvasRef.current, card, { theme, format, mine })
      .then((canvas) => { if (!cancelled) setImage(canvas.toDataURL('image/png')); })
      .catch((err) => console.error('[Award] card draw failed:', err?.message));
    document.title = `${card.title}: ${card.targetType === 'song' ? card.songTitle : card.username} · Unis`;
    return () => { cancelled = true; };
  }, [card, theme, format, mine]);

  const flash = (text) => feedback.success(text, { id: 'award-share' });

  const share = async () => {
    if (!card || !canvasRef.current) return;
    const text = `${card.title}: ${card.targetType === 'song' ? `“${card.songTitle}” by ${card.username}` : card.username}`;
    try {
      const blob = await cardBlob(canvasRef.current);
      const file = blob ? new File([blob], cardFileName(card, format), { type: 'image/png' }) : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: card.title, text: `${text}\n${card.pageUrl}` });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: card.title, text, url: card.pageUrl });
        return;
      }
      await navigator.clipboard.writeText(card.pageUrl);
      flash('Link copied');
    } catch (err) {
      // Closing the share sheet is not a failure.
      if (err?.name !== 'AbortError') {
        console.error('[Award] share failed:', err?.message);
        feedback.error("Couldn't open sharing. Use Copy link instead.");
      }
    }
  };

  const save = () => {
    if (!image || !card) return;
    const a = document.createElement('a');
    a.href = image;
    a.download = cardFileName(card, format);
    document.body.appendChild(a);
    a.click();
    a.remove();
    flash(format === 'story' ? 'Story card saved to your downloads' : 'Post card saved to your downloads');
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(card.pageUrl);
      flash('Link copied');
    } catch {
      feedback.info(`Copy this link: ${card.pageUrl}`);
    }
  };

  const turnOnTilt = async () => {
    const on = await requestTilt();
    setAskTilt(false);
    if (on) flash('Tilt your phone to catch the light');
  };

  const isSong = card?.targetType === 'song';
  const thumb = card ? buildUrl(isSong ? card.artworkUrl : card.photoUrl) : null;
  const initial = String((isSong ? card?.songTitle : card?.username) || '?').trim().charAt(0).toUpperCase();

  const award = card ? awardName(card.targetType, card.interval) : '';
  const winnerName = card ? (isSong ? card.songTitle : card.username) : '';
  const period = card?.periodLabel ? card.periodLabel.charAt(0).toUpperCase() + card.periodLabel.slice(1) : '';
  const where = card ? [card.jurisdiction, card.genre, period].filter(Boolean).join(' · ') : '';

  const winnerHref = card
    ? (card.targetType === 'song' && card.songId ? `/song/${card.songId}` : `/artist/${card.artistId}`)
    : '/';

  return (
    <Layout>
      <div className="aw-page">
        {error && <p className="aw-error" role="alert">{error}</p>}
        {!card && !error && <UnisLoader label="Loading award…" />}

        {card && (
          <article className="aw-layout">
            <header className="aw-head">
              <h1 className="aw-head__award">
                {award}
                <span className="aw-sr">: {isSong ? `“${winnerName}” by ${card.username}` : winnerName}</span>
              </h1>
              <p className="aw-head__where">{where}</p>
            </header>

            <div className="aw-stage">
              <RecordCard
                type={isSong ? 'song' : 'artist'}
                finish={finishForInterval(card.interval)}
                award={award}
                art={thumb}
                initial={initial}
                name={winnerName}
                line={[isSong ? card.username : null, awardPlace(card.jurisdiction, card.genre), awardPeriod(card.interval, card.awardDate, { year: true })].filter(Boolean).join(', ')}
                motion={{ touch: true, tilt: true, idle: true }}
                label={`${card.title} card: ${isSong ? `“${winnerName}” by ${card.username}` : winnerName}`}
              />
              {!still && (
                <p className="aw-hint">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></svg>
                  {coarse ? 'Drag across the card, or tilt your phone' : 'Move across the card to catch the light'}
                </p>
              )}
              {!still && askTilt && (
                <button type="button" className="aw-tilt" onClick={turnOnTilt}>
                  <Smartphone size={15} aria-hidden="true" /> Tilt to shine
                </button>
              )}
              <canvas ref={canvasRef} hidden />
            </div>

            <div className="aw-info">
              <p className="aw-info__note">
                {card.jurisdiction}&rsquo;s votes, plays and likes decided it.
              </p>

              <div className="aw-shape" role="group" aria-label="Share as">
                <button type="button" aria-pressed={format === 'story'} onClick={() => setFormat('story')}>
                  Story <span>9:16</span>
                </button>
                <button type="button" aria-pressed={format === 'post'} onClick={() => setFormat('post')}>
                  Post <span>4:5</span>
                </button>
              </div>

              <div className="aw-actions">
                <button type="button" className="aw-btn aw-btn--primary" onClick={share} disabled={!image}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" /></svg>
                  Share card
                </button>
                <button type="button" className="aw-btn" onClick={save} disabled={!image}>Save image</button>
                <button type="button" className="aw-btn" onClick={copy}>Copy link</button>
              </div>

              <div className="aw-winner">
                {thumb
                  ? <img className={`aw-winner__art ${isSong ? '' : 'is-round'}`} src={thumb} alt="" />
                  : <span className={`aw-winner__art aw-winner__art--blank ${isSong ? '' : 'is-round'}`} aria-hidden="true">{initial}</span>}
                <div className="aw-winner__who">
                  <strong>{winnerName}</strong>
                  <span>{isSong ? card.username : [card.jurisdiction, card.genre].filter(Boolean).join(' · ')}</span>
                </div>
                <Link className="aw-winner__go" to={winnerHref}>
                  {isSong ? <><Play size={15} fill="currentColor" aria-hidden="true" /> Play the song</> : 'See their page'}
                </Link>
              </div>

              <div className="aw-links">
                {isSong && <Link to={`/artist/${card.artistId}`}>See {card.username}&rsquo;s page</Link>}
                <Link to="/voteawards">Vote in today&rsquo;s races</Link>
              </div>
            </div>
          </article>
        )}
      </div>
    </Layout>
  );
};

export default AwardPage;

import React, { useState, useEffect, useRef } from 'react';
import { X, Upload, Type, Music, Image, ShieldCheck, Download, AlertCircle } from 'lucide-react';
import { apiCall } from './components/axiosInstance';
import { useFeedback } from './context/FeedbackContext';
import buildUrl from './utils/buildUrl'; // ★ item 7: checklist — buildUrl everywhere
import useModalA11y from './hooks/useModalA11y'; // ★ item 7: same a11y as the other modals
import SoundDiscoveryFields from './SoundDiscoveryFields';
import MotionCoverPicker, { MotionCoverProgress } from './components/MotionCoverPicker';
import { uploadMotionCover, removeMotionCover, motionError } from './utils/motionCover';
import { MIN_SONG_PRICE_CENTS, dollarsToCents, formatCents, priceHint } from './utils/platformFee';
import {
  discoveryFromSong, isDiscoveryComplete, discoveryProblem, toDiscoveryPayload,
} from './utils/taxonomy';
import './editSongWizard.scss';

// =============================================================================
// EditSongWizard — revamped to the UploadWizard design language (esw- namespace,
// --unis-* tokens, zero inline styles, inline validation instead of alert()).
// API contract unchanged:
//   PATCH /v1/media/song/:songId          — artwork, description, isrc (multipart)
//   PUT   /v1/songs/:songId/download-settings — policy + price (integer cents)
//   PATCH /v1/media/song/:songId/discovery — subgenre, mood, language (JSON)
//   ★ POST/DELETE /v1/media/song/:songId/motion — motion cover, saved on its
//     own button (it takes the server a few seconds to make)
// =============================================================================
const EditSongWizard = ({ show, onClose, song, onSuccess }) => {
  const [description, setDescription] = useState(song?.description || '');
  const [artworkFile, setArtworkFile] = useState(null);
  const [isrc, setIsrc] = useState(song?.isrc || '');
  const [preview, setPreview] = useState(buildUrl(song?.artworkUrl)); // ★ item 7: was hand-rolled API_BASE_URL prefixing
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null); // ★ item 7: inline error replaces alert()
  const feedback = useFeedback();
  const [downloadPolicy, setDownloadPolicy] = useState(song?.downloadPolicy || 'free');
  const [downloadPrice, setDownloadPrice] = useState(
    song?.downloadPrice ? (song.downloadPrice / 100).toFixed(2) : ''
  );
  const [discovery, setDiscovery] = useState(() => discoveryFromSong(song));
  const [showDiscoveryErrors, setShowDiscoveryErrors] = useState(false);
  const modalRef = useRef(null);

  // ★ Motion cover: the song's current loop, a newly picked clip, and progress.
  const [motionUrl, setMotionUrl] = useState(song?.motionUrl || null);
  const [motionMs, setMotionMs] = useState(song?.motionDurationMs || null);
  const [motionPick, setMotionPick] = useState(null);
  const [motionReplacing, setMotionReplacing] = useState(false);
  const [motionPhase, setMotionPhase] = useState('idle'); // idle | working | done | error
  const [motionMsg, setMotionMsg] = useState('');

  useModalA11y({ active: show, onClose, modalRef }); // ★ item 7

  // ★ item 7: re-sync when the wizard opens for a (possibly different) song
  useEffect(() => {
    if (show) {
      setDescription(song?.description || '');
      setArtworkFile(null);
      setIsrc(song?.isrc || '');
      setPreview(buildUrl(song?.artworkUrl));
      setError(null);
      setDownloadPolicy(song?.downloadPolicy || 'free');
      setDownloadPrice(song?.downloadPrice ? (song.downloadPrice / 100).toFixed(2) : '');
      setDiscovery(discoveryFromSong(song));
      setShowDiscoveryErrors(false);
      setMotionUrl(song?.motionUrl || null);
      setMotionMs(song?.motionDurationMs || null);
      setMotionPick(null);
      setMotionReplacing(false);
      setMotionPhase('idle');
      setMotionMsg('');
    }
  }, [show, song?.songId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!show || !song) return null;

  const handleArtworkChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setArtworkFile(file);
      setPreview(URL.createObjectURL(file));
      setError(null);
    }
  };

  // Songs uploaded before subgenres existed have none; saving here tags them.
  const discoveryChanged =
    JSON.stringify(toDiscoveryPayload(discovery)) !== JSON.stringify(toDiscoveryPayload(discoveryFromSong(song)));

  const hasChanges = artworkFile
    || discoveryChanged
    || description !== song?.description
    || isrc !== (song?.isrc || '')
    || downloadPolicy !== (song?.downloadPolicy || 'free')
    || (downloadPolicy === 'paid' && downloadPrice !== ((song?.downloadPrice || 0) / 100).toFixed(2));

  const handleSubmit = async () => {
    if (!hasChanges) {
      onClose();
      return;
    }

    // Validate price if paid
    if (downloadPolicy === 'paid' && !(dollarsToCents(downloadPrice) >= MIN_SONG_PRICE_CENTS)) {
      setError(`Minimum download price is ${formatCents(MIN_SONG_PRICE_CENTS)}.`); // ★ item 7: inline, not alert()
      return;
    }

    if (discoveryChanged && !isDiscoveryComplete(discovery)) {
      setShowDiscoveryErrors(true);
      setError(discoveryProblem(discovery));
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Save description, artwork, isrc via existing PATCH endpoint
      const hasMediaChanges = artworkFile
        || description !== song?.description
        || isrc !== (song?.isrc || '');

      if (hasMediaChanges) {
        const formData = new FormData();
        if (artworkFile) formData.append('artwork', artworkFile);
        if (description !== song?.description) formData.append('description', description);
        if (isrc !== (song?.isrc || '')) formData.append('isrc', isrc || '');

        await apiCall({
          method: 'patch',
          url: `/v1/media/song/${song.songId}`,
          data: formData,
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      // 2. Save subgenre / mood / language
      if (discoveryChanged) {
        await apiCall({
          method: 'patch',
          url: `/v1/media/song/${song.songId}/discovery`,
          data: toDiscoveryPayload(discovery),
        });
      }

      // 3. Save download settings via the dedicated endpoint
      const downloadPolicyChanged = downloadPolicy !== (song?.downloadPolicy || 'free');
      const downloadPriceChanged = downloadPolicy === 'paid'
        && downloadPrice !== ((song?.downloadPrice || 0) / 100).toFixed(2);

      if (downloadPolicyChanged || downloadPriceChanged) {
        await apiCall({
          method: 'put',
          url: `/v1/songs/${song.songId}/download-settings`,
          data: {
            downloadPolicy,
            downloadPrice: downloadPolicy === 'paid'
              ? Math.round(parseFloat(downloadPrice) * 100)
              : null,
          },
        });
      }

      console.log('Song updated:', song.songId); // ★ checklist: success logging
      feedback.success(`\u201C${song.title}\u201D updated`);
      onSuccess?.();
      onClose();
    } catch (err) {
      console.error('Failed to update song:', err);
      setError(err?.response?.data?.error || err?.response?.data?.message || 'Failed to update the song. Please try again.'); // ★ item 7
    } finally {
      setLoading(false);
    }
  };

  // ★ Motion cover actions save straight away (separate from Save Changes).
  const saveMotion = async () => {
    if (!motionPick) return;
    setMotionPhase('working');
    setMotionMsg('');
    try {
      const data = await uploadMotionCover(song.songId, motionPick);
      setMotionPhase('done');
      setMotionUrl(data.motionUrl || null);
      setMotionMs(data.motionDurationMs || null);
      setMotionPick(null);
      setMotionReplacing(false);
      feedback.success('Motion cover added', { id: 'motion-cover' });
      onSuccess?.();
    } catch (err) {
      console.error('Motion cover upload failed:', err);
      setMotionMsg(motionError(err));
      setMotionPhase('error');
    }
  };

  const deleteMotion = async () => {
    const ok = await feedback.confirm({
      title: 'Remove the motion cover?',
      message: 'The song keeps its cover art. You can add a new loop any time.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    try {
      await removeMotionCover(song.songId);
      setMotionUrl(null);
      setMotionMs(null);
      setMotionPhase('idle');
      feedback.success('Motion cover removed', { id: 'motion-cover' });
      onSuccess?.();
    } catch (err) {
      console.error('Motion cover removal failed:', err);
      feedback.error(motionError(err));
    }
  };

  const POLICY_OPTIONS = [
    { value: 'free', label: 'Free Download' },
    { value: 'paid', label: 'Paid Download' },
    { value: 'unavailable', label: 'No Download' },
  ];

  return (
    <div className="esw-overlay" onClick={onClose}>
      <div
        className="esw"
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="esw-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div className="esw__header">
          <span className="esw__icon" aria-hidden="true">
            <Music size={17} />
          </span>
          <div className="esw__titles">
            <span className="artist-section__eyebrow">Edit song</span>
            <h2 id="esw-title">{song.title}</h2>
          </div>
          <button className="esw__close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* ── Body ── */}
        <div className="esw__body">
          {error && (
            <div className="esw__error" role="alert">
              <AlertCircle size={15} aria-hidden="true" /> {error}
            </div>
          )}

          {/* Artwork */}
          <div className="esw__field">
            <span className="esw__label">
              <Image size={13} aria-hidden="true" /> Artwork
            </span>
            <div className="esw__artwork">
              {preview ? (
                <img src={preview} alt="Song artwork" className="esw__artwork-img" />
              ) : (
                <div className="esw__artwork-placeholder" aria-hidden="true">
                  <Music size={38} />
                </div>
              )}
            </div>
            <label className="esw__file-btn">
              <Upload size={15} aria-hidden="true" />
              Choose New Artwork
              <input
                type="file"
                accept="image/*"
                onChange={handleArtworkChange}
                hidden
              />
            </label>
            {artworkFile && (
              <p className="esw__file-preview">Selected: {artworkFile.name}</p>
            )}
          </div>

          {/* ★ Motion cover */}
          <div className="esw__field">
            {motionUrl && !motionReplacing ? (
              <div className="esw__motion">
                <video
                  className="esw__motion-loop"
                  src={buildUrl(motionUrl)}
                  poster={preview || undefined}
                  muted
                  loop
                  playsInline
                  autoPlay={!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches}
                  aria-hidden="true"
                />
                <div className="esw__motion-text">
                  <strong>Motion cover</strong>
                  <span>{motionMs ? `${(motionMs / 1000).toFixed(1)} s loop` : 'Loop'} · plays while the song plays</span>
                </div>
                <div className="esw__motion-actions">
                  <button type="button" className="esw__btn esw__btn--back" onClick={() => setMotionReplacing(true)}>Replace</button>
                  <button type="button" className="esw__btn esw__btn--back" onClick={deleteMotion}>Remove</button>
                </div>
              </div>
            ) : (
              <>
                <MotionCoverPicker
                  idPrefix="esw-motion"
                  value={motionPick}
                  onChange={(v) => { setMotionPick(v); setMotionPhase('idle'); }}
                  artworkUrl={preview}
                  title={song.title}
                  existingUrl={motionUrl ? buildUrl(motionUrl) : null}
                  disabled={motionPhase === 'working'}
                />
                {motionPhase !== 'idle' && (
                  <MotionCoverProgress phase={motionPhase} smooth={!!motionPick?.smooth} message={motionMsg} />
                )}
                {(motionPick || motionReplacing) && (
                  <div className="esw__motion-actions">
                    {motionReplacing && (
                      <button
                        type="button"
                        className="esw__btn esw__btn--back"
                        onClick={() => { setMotionReplacing(false); setMotionPick(null); setMotionPhase('idle'); }}
                        disabled={motionPhase === 'working'}
                      >
                        Keep the current loop
                      </button>
                    )}
                    {motionPick && (
                      <button
                        type="button"
                        className="esw__btn esw__btn--save esw__btn--motion"
                        onClick={saveMotion}
                        disabled={motionPhase === 'working'}
                      >
                        {motionPhase === 'working' ? 'Making it…' : 'Save motion cover'}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Description */}
          <div className="esw__field">
            <label className="esw__label" htmlFor="esw-description">
              <Type size={13} aria-hidden="true" /> Description
            </label>
            <textarea
              id="esw-description"
              className="esw__textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              placeholder="Describe your track, the inspiration behind it, or any credits..."
              maxLength={500}
            />
            <p className="esw__counter">{description.length}/500</p>
          </div>

          {/* ISRC */}
          <div className="esw__field">
            <label className="esw__label" htmlFor="esw-isrc">
              <ShieldCheck size={13} aria-hidden="true" /> ISRC
            </label>
            <input
              id="esw-isrc"
              className="esw__input"
              type="text"
              value={isrc}
              onChange={(e) => setIsrc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="e.g., USRC17607839"
              maxLength={15}
            />
            <p className="esw__hint">12-character International Standard Recording Code</p>
          </div>

          {/* Subgenre, mood, language */}
          <SoundDiscoveryFields
            idPrefix="esw-sdf"
            genreId={song.genre?.genreId}
            value={discovery}
            onChange={(next) => { setDiscovery(next); setError(null); }}
            showErrors={showDiscoveryErrors}
          />

          {/* Download policy */}
          <div className="esw__field">
            <span className="esw__label">
              <Download size={13} aria-hidden="true" /> Download Availability
            </span>
            <div className="esw__policy-row" role="group" aria-label="Download availability">
              {POLICY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`esw__policy-btn ${downloadPolicy === opt.value ? 'is-active' : ''}`}
                  aria-pressed={downloadPolicy === opt.value}
                  onClick={() => {
                    setDownloadPolicy(opt.value);
                    if (opt.value !== 'paid') setDownloadPrice('');
                    setError(null);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {downloadPolicy === 'paid' && (
              <div className="esw__price-row">
                <span className="esw__price-symbol" aria-hidden="true">$</span>
                <input
                  className="esw__price-input"
                  type="number"
                  min={(MIN_SONG_PRICE_CENTS / 100).toFixed(2)}
                  step="0.01"
                  placeholder={(MIN_SONG_PRICE_CENTS / 100).toFixed(2)}
                  aria-label="Download price in dollars"
                  value={downloadPrice}
                  onChange={(e) => { setDownloadPrice(e.target.value); setError(null); }}
                />
              </div>
            )}

            <p className="esw__hint">
              {downloadPolicy === 'free' && 'Listeners can download this track for free.'}
              {downloadPolicy === 'paid' && priceHint(downloadPrice)}
              {downloadPolicy === 'unavailable' && 'Listeners can stream but not download this track.'}
            </p>
          </div>
        </div>

        {/* ── Footer ── */}
        <div className="esw__footer">
          <button type="button" className="esw__btn esw__btn--back" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="esw__btn esw__btn--save"
            onClick={handleSubmit}
            disabled={loading || !hasChanges}
          >
            {loading ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default EditSongWizard;
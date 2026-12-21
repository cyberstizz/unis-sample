// src/songStudio/StudioDetails.jsx
// Song studio → Details: edit a song (replaces the old Edit Song window).
//
// Left: the cover and the motion cover. Right: about this song, ISRC, sound
// (subgenre, mood, language) and downloads with the price and what the artist
// gets. A footer says what changed and holds Discard and Save changes.
//
// Same API as before:
//   PATCH /v1/media/song/:id               artwork, description, isrc (multipart)
//   PATCH /v1/media/song/:id/discovery     subgenre, mood, language
//   PUT   /v1/songs/:id/download-settings  policy + price (integer cents)
//   POST/DELETE /v1/media/song/:id/motion  motion cover; saves right away
//                                          (the server takes a few seconds)
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiCall } from '../components/axiosInstance';
import { useFeedback } from '../context/FeedbackContext';
import buildUrl from '../utils/buildUrl';
import SoundDiscoveryFields from '../SoundDiscoveryFields';
import MotionCoverPicker, { MotionCoverProgress } from '../components/MotionCoverPicker';
import { uploadMotionCover, removeMotionCover, motionError } from '../utils/motionCover';
import {
  MIN_SONG_PRICE_CENTS, artistReceivesCents, dollarsToCents, formatCents,
} from '../utils/platformFee';
import {
  discoveryFromSong, isDiscoveryComplete, discoveryProblem, toDiscoveryPayload,
} from '../utils/taxonomy';
import { songIdOf } from './studioUtils';

const DOWNLOADS = [
  { value: 'free', label: 'Free' },
  { value: 'paid', label: 'Paid' },
  { value: 'unavailable', label: 'Off' },
];

const baseFrom = (song) => ({
  description: song?.description || '',
  isrc: song?.isrc || '',
  downloadPolicy: song?.downloadPolicy || 'free',
  downloadPrice: song?.downloadPrice ? (song.downloadPrice / 100).toFixed(2) : '',
  discovery: discoveryFromSong(song),
});

const sameDiscovery = (a, b) => JSON.stringify(toDiscoveryPayload(a)) === JSON.stringify(toDiscoveryPayload(b));

const StudioDetails = ({ song, onSaved, onDirtyChange }) => {
  const feedback = useFeedback();
  const songId = songIdOf(song);
  const fileRef = useRef(null);

  const [base, setBase] = useState(() => baseFrom(song));
  const [form, setForm] = useState(() => baseFrom(song));
  const [artworkFile, setArtworkFile] = useState(null);
  const [preview, setPreview] = useState(buildUrl(song?.artworkUrl));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [showDiscoveryErrors, setShowDiscoveryErrors] = useState(false);

  // Motion cover (saves on its own, right away).
  const [motionUrl, setMotionUrl] = useState(song?.motionUrl || null);
  const [motionMs, setMotionMs] = useState(song?.motionDurationMs || null);
  const [motionOpen, setMotionOpen] = useState(false);
  const [motionPick, setMotionPick] = useState(null);
  const [motionPhase, setMotionPhase] = useState('idle'); // idle | working | done | error
  const [motionMsg, setMotionMsg] = useState('');

  // A different song: start over from its saved values.
  useEffect(() => {
    const b = baseFrom(song);
    setBase(b);
    setForm(b);
    setArtworkFile(null);
    setPreview(buildUrl(song?.artworkUrl));
    setError(null);
    setShowDiscoveryErrors(false);
    setMotionUrl(song?.motionUrl || null);
    setMotionMs(song?.motionDurationMs || null);
    setMotionOpen(false);
    setMotionPick(null);
    setMotionPhase('idle');
    setMotionMsg('');
  }, [songId]); // eslint-disable-line react-hooks/exhaustive-deps

  // After a save the song list reloads with the new cover: show it, unless a
  // newer cover is picked and waiting.
  useEffect(() => {
    if (!artworkFile) setPreview(buildUrl(song?.artworkUrl));
  }, [song?.artworkUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Free picked-cover previews when the studio closes.
  const blobs = useRef([]);
  useEffect(() => () => blobs.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const set = (key) => (value) => { setForm((f) => ({ ...f, [key]: value })); setError(null); };

  const priceChanged = form.downloadPolicy === 'paid' && form.downloadPrice !== base.downloadPrice;
  const changes = useMemo(() => {
    const list = [];
    if (artworkFile) list.push('cover');
    if (form.description !== base.description) list.push('about this song');
    if (form.isrc !== base.isrc) list.push('ISRC');
    if (!sameDiscovery(form.discovery, base.discovery)) list.push('sound');
    if (form.downloadPolicy !== base.downloadPolicy) list.push('downloads');
    else if (priceChanged) list.push('price');
    return list;
  }, [artworkFile, form, base, priceChanged]);
  const dirty = changes.length > 0;

  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const priceCents = dollarsToCents(form.downloadPrice);
  const priceOk = priceCents !== null && priceCents >= MIN_SONG_PRICE_CENTS;

  const pickCover = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    blobs.current.push(url);
    setArtworkFile(file);
    setPreview(url);
    setError(null);
  };

  const discard = () => {
    setForm(base);
    setArtworkFile(null);
    setPreview(buildUrl(song?.artworkUrl));
    setError(null);
    setShowDiscoveryErrors(false);
  };

  const save = async () => {
    if (!dirty || saving) return;
    if (form.downloadPolicy === 'paid' && !priceOk) {
      setError(`The lowest price is ${formatCents(MIN_SONG_PRICE_CENTS)}.`);
      return;
    }
    const discoveryChanged = !sameDiscovery(form.discovery, base.discovery);
    if (discoveryChanged && !isDiscoveryComplete(form.discovery)) {
      setShowDiscoveryErrors(true);
      setError(discoveryProblem(form.discovery));
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (artworkFile || form.description !== base.description || form.isrc !== base.isrc) {
        const data = new FormData();
        if (artworkFile) data.append('artwork', artworkFile);
        if (form.description !== base.description) data.append('description', form.description);
        if (form.isrc !== base.isrc) data.append('isrc', form.isrc || '');
        await apiCall({
          method: 'patch',
          url: `/v1/media/song/${songId}`,
          data,
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }
      if (discoveryChanged) {
        await apiCall({ method: 'patch', url: `/v1/media/song/${songId}/discovery`, data: toDiscoveryPayload(form.discovery) });
      }
      if (form.downloadPolicy !== base.downloadPolicy || priceChanged) {
        await apiCall({
          method: 'put',
          url: `/v1/songs/${songId}/download-settings`,
          data: {
            downloadPolicy: form.downloadPolicy,
            downloadPrice: form.downloadPolicy === 'paid' ? priceCents : null,
          },
        });
      }
      console.log('[SongStudio] song details saved:', songId);
      const saved = form.downloadPolicy === 'paid'
        ? form
        : { ...form, downloadPrice: '' };
      setBase(saved);
      setForm(saved);
      setArtworkFile(null);
      feedback.success(`\u201C${song.title}\u201D updated`);
      onSaved?.();
    } catch (err) {
      console.error('[SongStudio] saving song details failed:', err);
      setError(err?.response?.data?.error || err?.response?.data?.message || "Couldn't save your changes. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const saveMotion = async () => {
    if (!motionPick) return;
    setMotionPhase('working');
    setMotionMsg('');
    try {
      const data = await uploadMotionCover(songId, motionPick);
      setMotionPhase('done');
      setMotionUrl(data.motionUrl || null);
      setMotionMs(data.motionDurationMs || null);
      setMotionPick(null);
      setMotionOpen(false);
      feedback.success('Motion cover added', { id: 'motion-cover' });
      onSaved?.();
    } catch (err) {
      console.error('[SongStudio] motion cover upload failed:', err);
      setMotionMsg(motionError(err));
      setMotionPhase('error');
    }
  };

  const deleteMotion = async () => {
    const ok = await feedback.confirm({
      title: 'Remove the motion cover?',
      message: 'The song keeps its cover. You can add a new loop any time.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    try {
      await removeMotionCover(songId);
      setMotionUrl(null);
      setMotionMs(null);
      setMotionPhase('idle');
      feedback.success('Motion cover removed', { id: 'motion-cover' });
      onSaved?.();
    } catch (err) {
      console.error('[SongStudio] motion cover removal failed:', err);
      feedback.error(motionError(err));
    }
  };

  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

  return (
    <div className="ssd">
      <div className="ssd__scroll">
        {error && <div className="ss-alert" role="alert">{error}</div>}

        <div className="ssd__grid">
          <div className="ssd__side">
            <div className="ssd__cover">
              <span className="ss-label">Cover</span>
              <div className="ssd__cover-row">
                {preview
                  ? <img className="ssd__cover-img" src={preview} alt={artworkFile ? 'New cover' : 'Current cover'} />
                  : <span className="ssd__cover-img ssd__cover-img--blank" aria-hidden="true" />}
                <div className="ssd__cover-actions">
                  <button type="button" className="ss-btn ss-btn--quiet" onClick={() => fileRef.current?.click()}>
                    {artworkFile ? 'Choose a different cover' : 'Change cover'}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickCover} />
                  <span className="ss-hint">Square, at least 1000 × 1000. Saved with your other changes.</span>
                </div>
              </div>
            </div>

            <div className="ssd__motion">
              <div className="ssd__motion-head">
                <span className="ss-label">Motion cover</span>
                <span className="ss-flag">Saves right away</span>
              </div>
              {motionUrl ? (
                <div className="ssd__motion-now">
                  <video
                    className="ssd__motion-loop"
                    src={buildUrl(motionUrl)}
                    poster={buildUrl(song?.artworkUrl) || undefined}
                    muted
                    loop
                    playsInline
                    autoPlay={!reduceMotion}
                    aria-hidden="true"
                  />
                  <div className="ssd__motion-text">
                    <strong>{motionMs ? `${(motionMs / 1000).toFixed(1)} second loop` : 'Loop'}</strong>
                    <span>Plays in place of your cover while the song plays.</span>
                  </div>
                </div>
              ) : (
                <p className="ss-hint ssd__motion-none">A short muted loop that plays in place of your cover while the song plays.</p>
              )}
              <div className="ssd__motion-actions">
                <button
                  type="button"
                  className="ss-btn ss-btn--quiet"
                  onClick={() => { setMotionOpen((o) => !o); setMotionPick(null); setMotionPhase('idle'); }}
                  aria-expanded={motionOpen}
                  disabled={motionPhase === 'working'}
                >
                  {motionOpen ? 'Cancel' : motionUrl ? 'Replace' : 'Add a motion cover'}
                </button>
                {motionUrl && !motionOpen && (
                  <button type="button" className="ss-btn ss-btn--outline ss-btn--danger-text" onClick={deleteMotion}>Remove</button>
                )}
              </div>
            </div>
          </div>

          <div className="ssd__main">
            <div className="ss-field">
              <label className="ss-label" htmlFor="ssd-desc">About this song</label>
              <textarea
                id="ssd-desc"
                className="ss-input ss-input--area"
                rows={4}
                maxLength={500}
                value={form.description}
                onChange={(e) => set('description')(e.target.value)}
                placeholder="The story behind it, who produced it, who it's for…"
              />
              <span className="ss-hint ss-hint--end">{form.description.length} / 500</span>
            </div>

            <div className="ss-field">
              <label className="ss-label" htmlFor="ssd-isrc">ISRC <span className="ss-label__soft">· optional</span></label>
              <input
                id="ssd-isrc"
                className="ss-input ss-input--code"
                value={form.isrc}
                maxLength={15}
                onChange={(e) => set('isrc')(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="USRC17607839"
                autoComplete="off"
              />
              <span className="ss-hint">The 12-character code from your distributor. Leave it blank if you don&apos;t have one.</span>
            </div>

            <div className="ss-field">
              <span className="ss-label">Sound</span>
              <SoundDiscoveryFields
                idPrefix="ssd-sdf"
                genreId={song?.genre?.genreId}
                value={form.discovery}
                onChange={(next) => set('discovery')(next)}
                showErrors={showDiscoveryErrors}
              />
            </div>

            <div className="ss-field">
              <span className="ss-label" id="ssd-dl-label">Downloads</span>
              <div className="ss-seg ss-seg--fit" role="group" aria-labelledby="ssd-dl-label">
                {DOWNLOADS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={form.downloadPolicy === o.value}
                    className={form.downloadPolicy === o.value ? 'is-on' : ''}
                    onClick={() => setForm((f) => ({
                      ...f,
                      downloadPolicy: o.value,
                      downloadPrice: o.value === 'paid' ? (f.downloadPrice || base.downloadPrice) : f.downloadPrice,
                    }))}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              {form.downloadPolicy === 'paid' && (
                <>
                  <div className="ssd__price">
                    <label className="ss-visually-hidden" htmlFor="ssd-price">Price in dollars</label>
                    <span className="ssd__price-box">
                      <span aria-hidden="true">$</span>
                      <input
                        id="ssd-price"
                        className={`ss-input ss-input--price ${form.downloadPrice && !priceOk ? 'is-invalid' : ''}`}
                        type="number"
                        inputMode="decimal"
                        min={(MIN_SONG_PRICE_CENTS / 100).toFixed(2)}
                        step="0.01"
                        placeholder={(MIN_SONG_PRICE_CENTS / 100).toFixed(2)}
                        value={form.downloadPrice}
                        onChange={(e) => set('downloadPrice')(e.target.value)}
                      />
                    </span>
                    {priceOk && (
                      <span className="ssd__price-net">
                        You get <strong>{formatCents(artistReceivesCents(priceCents))}</strong> of each sale
                      </span>
                    )}
                  </div>
                  <span className="ss-hint">
                    Lowest price {formatCents(MIN_SONG_PRICE_CENTS)}. Paid to your Stripe account. Unis keeps 10%, or just the card fee plus 1¢ on smaller prices.
                  </span>
                </>
              )}
              {form.downloadPolicy === 'free' && <span className="ss-hint">Listeners can download this song for free.</span>}
              {form.downloadPolicy === 'unavailable' && <span className="ss-hint">Listeners can stream this song but not download it.</span>}
            </div>
          </div>
        </div>

        {motionOpen && (
          <section className="ss-card ssd__motion-pick" aria-label="Choose a motion cover">
            <MotionCoverPicker
              idPrefix="ssd-motion"
              value={motionPick}
              onChange={(v) => { setMotionPick(v); setMotionPhase('idle'); }}
              artworkUrl={preview}
              title={song?.title}
              existingUrl={motionUrl ? buildUrl(motionUrl) : null}
              disabled={motionPhase === 'working'}
            />
            {motionPhase !== 'idle' && (
              <MotionCoverProgress phase={motionPhase} smooth={!!motionPick?.smooth} message={motionMsg} />
            )}
            {motionPick && (
              <div className="ssd__motion-save">
                <button type="button" className="ss-btn ss-btn--primary" onClick={saveMotion} disabled={motionPhase === 'working'}>
                  {motionPhase === 'working' ? 'Making it…' : 'Save motion cover'}
                </button>
              </div>
            )}
          </section>
        )}
      </div>

      <div className="ss-foot-bar" aria-live="polite">
        <span className={`ss-foot-bar__note ${dirty ? 'is-dirty' : ''}`}>
          {dirty
            ? `${changes.length} ${changes.length === 1 ? 'change' : 'changes'}: ${changes.join(', ')}`
            : 'No unsaved changes'}
        </span>
        <button type="button" className="ss-btn ss-btn--outline" onClick={discard} disabled={!dirty || saving}>Discard</button>
        <button type="button" className="ss-btn ss-btn--primary ss-btn--big" onClick={save} disabled={!dirty || saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </div>
  );
};

export default StudioDetails;

// src/components/UploadWizard.jsx
//
// Songs only for now: full video uploads are off until ads pay for them
// (the server refuses them too: MediaController, unis.uploads.videos-enabled).
// ★ Motion cover (optional, step 2): a short loop in place of the cover while
// the song plays. It uploads right after the song saves; if only the loop
// fails, the song is still up and the artist is told why.
import React, { useState, useEffect, useMemo } from 'react';
import SoundCheck from './SoundCheck';
import { X, Upload, Music, FileText, CheckCircle } from 'lucide-react';
import MotionCoverPicker, { MotionCoverProgress } from './components/MotionCoverPicker';
import { uploadMotionCover, motionError, describeMotion } from './utils/motionCover';
import { apiCall } from './components/axiosInstance';
import buildUrl from './utils/buildUrl';
import SoundDiscoveryFields from './SoundDiscoveryFields';
import RightsConfirm from './RightsConfirm';
import CharLimit from './components/CharLimit';
import { Switch } from './ReleaseAlertSettings';
import { MIN_SONG_PRICE_CENTS, dollarsToCents, formatCents, priceHint } from './utils/platformFee';
import {
  EMPTY_DISCOVERY, isDiscoveryComplete, discoveryProblem, toDiscoveryPayload,
  describeDiscovery, useTaxonomy,
} from './utils/taxonomy';
import VisitorLockSheet from './components/VisitorLockSheet';
import './uploadWizard.scss';

// Media uploads can be up to 50 MB; the shared axios instance times out at
// 10s, which aborts video uploads mid-transfer.
const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

// `visitor` (optional): the signed-in user joined from outside an open area,
// so the lock sheet shows instead of the wizard (components/VisitorLockSheet).
const UploadWizard = ({ show, onClose, onUploadSuccess, userProfile = {}, visitor = false }) => {
  const [step, setStep] = useState(1);
  const mediaType = 'song'; // full video uploads are off for now
  const [genreId, setGenreId] = useState(
    userProfile.genreId || '00000000-0000-0000-0000-000000000101'
  );
  const [jurisdictionId, setJurisdictionId] = useState(
    userProfile.jurisdiction?.jurisdictionId || '00000000-0000-0000-0000-000000000002'
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [artwork, setArtwork] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [isrc, setIsrc] = useState('');
  const [explicit, setExplicit] = useState(false);
  const [downloadPolicy, setDownloadPolicy] = useState('free');
  const [downloadPrice, setDownloadPrice] = useState('');
  // Subgenre / mood / language — songs only
  const [discovery, setDiscovery] = useState(EMPTY_DISCOVERY);
  const [showDiscoveryErrors, setShowDiscoveryErrors] = useState(false);
  const { taxonomy } = useTaxonomy();
  // The rights box on the review step (Terms 3.6). Required for every upload;
  // the server refuses one without it.
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  // ★ Release alerts: a new song alerts followers unless switched off.
  const [notifyFollowers, setNotifyFollowers] = useState(true);
  const [showRightsAlert, setShowRightsAlert] = useState(false);

  // ★ Motion cover: the picked clip, and the server's progress after upload.
  const [motion, setMotion] = useState(null);
  const [motionPhase, setMotionPhase] = useState('idle'); // idle | working | done | error
  const [motionMsg, setMotionMsg] = useState('');
  const [savedSong, setSavedSong] = useState(null);

  // Clean version state
  const [uploadedSong, setUploadedSong] = useState(null);
  const [cleanVersionChoice, setCleanVersionChoice] = useState(null);
  const [cleanFile, setCleanFile] = useState(null);
  const [cleanPreview, setCleanPreview] = useState(null);
  const [cleanLoading, setCleanLoading] = useState(false);

  const artistId = userProfile.userId;
  const ambient = userProfile?.photoUrl ? buildUrl(userProfile.photoUrl) : null;
  const initialOf = (name) => (name ? name.charAt(0).toUpperCase() : '?');

  const STEP_LABELS = ['Type', 'Details', 'Review'];

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
      if (cleanPreview) URL.revokeObjectURL(cleanPreview);
    };
  }, [preview, cleanPreview]);

  // One preview URL for the chosen artwork (the review step and the motion
  // cover's phone preview), freed when it changes.
  const artworkUrl = useMemo(() => (artwork ? URL.createObjectURL(artwork) : null), [artwork]);
  useEffect(() => () => { if (artworkUrl) URL.revokeObjectURL(artworkUrl); }, [artworkUrl]);

  const resetWizard = () => {
    setStep(1); setTitle(''); setDescription(''); setFile(null);
    setArtwork(null); setError(''); setLoading(false); setPreview(null);
    setIsrc(''); setExplicit(false); setUploadedSong(null);
    setCleanVersionChoice(null); setCleanFile(null); setCleanPreview(null);
    setCleanLoading(false); setDownloadPolicy('free'); setDownloadPrice('');
    setDiscovery(EMPTY_DISCOVERY); setShowDiscoveryErrors(false);
    setRightsConfirmed(false); setShowRightsAlert(false); setNotifyFollowers(true);
    setMotion(null); setMotionPhase('idle'); setMotionMsg(''); setSavedSong(null);
  };

  const handleNext = () => {
    setError('');
    // A song can't reach review without a subgenre and a mood.
    if (step === 2 && mediaType === 'song' && !isDiscoveryComplete(discovery)) {
      setShowDiscoveryErrors(true);
      setError(discoveryProblem(discovery));
      return;
    }
    if (step < 3) setStep(step + 1);
  };
  const handleBack = () => { if (step > 1) setStep(step - 1); };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;
    if (selectedFile.type !== 'audio/mpeg') {
      setError('song must be MP3');
      return;
    }
    if (selectedFile.size > 50 * 1024 * 1024) {
      setError('File too large (max 50 MB)');
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(selectedFile);
    setError('');
    setPreview(URL.createObjectURL(selectedFile));
  };

  const handleCleanFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;
    if (!['audio/mpeg'].includes(selectedFile.type)) {
      setError('Clean version must be MP3');
      return;
    }
    if (selectedFile.size > 50 * 1024 * 1024) {
      setError('File too large (max 50 MB)');
      return;
    }
    if (cleanPreview) URL.revokeObjectURL(cleanPreview);
    setCleanFile(selectedFile);
    setError('');
    setCleanPreview(URL.createObjectURL(selectedFile));
  };

  const handleArtworkChange = (e) => {
    const selectedArtwork = e.target.files[0];
    if (!selectedArtwork) return;
    if (!['image/jpeg', 'image/png'].includes(selectedArtwork.type)) {
      setError('Artwork must be JPEG or PNG');
      return;
    }
    if (selectedArtwork.size > 1024 * 1024) {
      setError('Artwork too large (max 1 MB)');
      return;
    }
    setArtwork(selectedArtwork);
    setError('');
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    if (!title || !file || !genreId || !jurisdictionId) {
      setError('All fields required');
      setLoading(false);
      return;
    }
    if (mediaType === 'song' && !isDiscoveryComplete(discovery)) {
      setError(discoveryProblem(discovery));
      setLoading(false);
      return;
    }
    if (downloadPolicy === 'paid' && !(dollarsToCents(downloadPrice) >= MIN_SONG_PRICE_CENTS)) {
      setError(`Minimum download price is ${formatCents(MIN_SONG_PRICE_CENTS)}`);
      setLoading(false);
      return;
    }
    if (!rightsConfirmed) {
      setShowRightsAlert(true);
      setLoading(false);
      return;
    }

    try {
      const formData = new FormData();

      // Song-only fields (explicit / isrc / downloadPolicy / downloadPrice)
      // must NOT be sent on a video upload — VideoUploadRequest has no such
      // fields and the UI hides those controls for videos anyway.
      const baseMetadata = { title, description, genreId, artistId, jurisdictionId, rightsConfirmed: true };
      const metadata = mediaType === 'song'
        ? {
            ...baseMetadata,
            explicit,
            isrc: isrc || null,
            downloadPolicy,
            // In cents, like everywhere else (parseInt('1.99') used to send 1).
            downloadPrice: downloadPolicy === 'paid' ? dollarsToCents(downloadPrice) : null,
            ...toDiscoveryPayload(discovery),
            notifyFollowers,
          }
        : baseMetadata;

      formData.append(mediaType, JSON.stringify(metadata));
      formData.append('file', file);
      if (artwork) formData.append('artwork', artwork);

      const response = await apiCall({
        url: `/v1/media/${mediaType}`,
        method: 'post',
        data: formData,
        headers: { 'Content-Type': 'multipart/form-data' },
        // The global axios timeout is 10s — fine for a 4 MB song, far too
        // short for a 50 MB video, which aborts mid-transfer on any normal
        // connection. Uploads get their own generous ceiling.
        timeout: UPLOAD_TIMEOUT_MS,
      });

      const saved = response.data;

      // ★ Motion cover: made by the server right after the song saves.
      if (motion && saved?.songId) {
        setSavedSong(saved);
        setMotionPhase('working');
        try {
          await uploadMotionCover(saved.songId, motion);
          setMotionPhase('done');
          await new Promise((r) => setTimeout(r, 900));
        } catch (err) {
          console.error('Motion cover upload error:', err);
          setMotionMsg(`${motionError(err)} Your song is up. You can add a motion cover later from Edit song.`);
          setMotionPhase('error');
          return; // "Continue" carries on from here (afterSongSaved)
        }
      }
      afterSongSaved(saved);
    } catch (err) {
      console.error('Upload error:', err);
      setError(err.response?.data?.message || err.message || 'Upload failed');
    } finally {
      setLoading(false);
    }
  };

  // The song is saved: offer a clean version for explicit songs, otherwise
  // show the sound check.
  const afterSongSaved = (saved) => {
    setMotionPhase('idle');
    if (explicit) {
      setUploadedSong(saved);
      setStep(4);
    } else {
      // ★ Sound check: show what Unis measured before closing.
      onUploadSuccess(saved || { message: 'Upload successful' });
      setUploadedSong(saved);
      setStep(5);
    }
  };

  const handleCleanVersionUpload = async () => {
    if (!cleanFile) { setError('Please select a clean version audio file'); return; }
    setError('');
    setCleanLoading(true);
    try {
      const cleanFormData = new FormData();
      const cleanMetadata = {
        title: title + ' (Clean)', description, genreId, artistId,
        jurisdictionId, explicit: false, isrc: null,
        isCleanVersion: true,
        // Same song as the explicit version, confirmed on the review step.
        rightsConfirmed: true,
        // Same song, same sound — the clean version carries the same tags.
        ...toDiscoveryPayload(discovery),
      };
      cleanFormData.append('song', JSON.stringify(cleanMetadata));
      cleanFormData.append('file', cleanFile);
      if (artwork) cleanFormData.append('artwork', artwork);

      const cleanResponse = await apiCall({
        url: '/v1/media/song',
        method: 'post',
        data: cleanFormData,
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: UPLOAD_TIMEOUT_MS,
      });

      const cleanSongId = cleanResponse.data?.songId;
      const explicitSongId = uploadedSong?.songId;

      if (cleanSongId && explicitSongId) {
        const linkFormData = new FormData();
        linkFormData.append('cleanVersionId', cleanSongId);
        await apiCall({
          url: `/v1/media/song/${explicitSongId}`,
          method: 'patch',
          data: linkFormData,
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      onUploadSuccess(uploadedSong || { message: 'Upload successful with clean version' });
      setStep(5);
    } catch (err) {
      console.error('Clean version upload error:', err);
      setError(err.response?.data?.message || err.message || 'Clean version upload failed');
    } finally {
      setCleanLoading(false);
    }
  };

  const handleSkipCleanVersion = () => {
    onUploadSuccess(uploadedSong || { message: 'Upload successful' });
    setStep(5);
  };

  const finishSoundCheck = () => {
    onClose();
    resetWizard();
  };

  // ── Step renderers ──────────────────────────────────────────────────────────

  const renderStep1 = () => (
    <>
      <p className="uw__step-intro">
        Your genre and jurisdiction are pre-filled from your profile.
      </p>
      {error && <div className="uw__error">{error}</div>}

      <div className="uw__field">
        <span className="uw__label">What you're uploading</span>
        <div className="uw__type-card">
          <Music size={18} aria-hidden="true" />
          <span>
            <strong>Song (MP3)</strong>
            <span>Add a short motion cover on the next step if you like. Full videos are coming later.</span>
          </span>
        </div>
      </div>
    </>
  );

  const renderStep2 = () => (
    <>
      <p className="uw__step-intro">Add your title, description, and upload your file.</p>
      {error && <div className="uw__error">{error}</div>}

      <div className="uw__field">
        <span className="uw__label">Title</span>
        <input
          className="uw__input"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Enter song title"
        />
      </div>

      <div className="uw__field">
        <span className="uw__label">Description</span>
        <textarea
          className="uw__textarea"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Brief description (optional)"
          rows={3}
          maxLength={500}
          aria-describedby="uw-description-limit"
        />
        <CharLimit id="uw-description-limit" length={description.length} max={500} />
      </div>

      <div className="uw__field">
        <span className="uw__label">ISRC <span style={{ opacity: 0.5, fontWeight: 500 }}>(optional)</span></span>
        <input
          className="uw__input"
          type="text"
          value={isrc}
          onChange={(e) =>
            setIsrc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
          }
          placeholder="e.g. USRC17607839"
          maxLength={15}
        />
        <span className="uw__hint">
          12-character International Standard Recording Code. You can add this later from your dashboard.
        </span>
      </div>

      {/* Subgenre, mood, language — songs only */}
      {mediaType === 'song' && (
        <SoundDiscoveryFields
          idPrefix="uw-sdf"
          genreId={genreId}
          value={discovery}
          onChange={(next) => { setDiscovery(next); if (error) setError(''); }}
          showErrors={showDiscoveryErrors}
        />
      )}

      {/* Explicit toggle — songs only */}
      {mediaType === 'song' && (
        <div className="uw__field">
          <div className="uw__toggle-row">
            <span>Explicit content</span>
            <div
              className={`uw__toggle ${explicit ? 'is-on' : ''}`}
              onClick={() => setExplicit(!explicit)}
              role="switch"
              aria-checked={explicit}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  setExplicit(!explicit);
                }
              }}
            >
              <div className="uw__toggle-track">
                <div className="uw__toggle-thumb" />
              </div>
            </div>
          </div>
          <span className="uw__hint">
            Mark as explicit if it contains strong language, violence, or adult themes.
            {explicit && " After uploading, you'll be prompted to add an optional clean version."}
          </span>
        </div>
      )}

      {/* Download policy — songs only */}
      {mediaType === 'song' && (
        <div className="uw__field">
          <span className="uw__label">Download availability</span>
          <div className="uw__policy-row">
            {[
              { value: 'free', label: 'Free' },
              { value: 'paid', label: 'Paid' },
              { value: 'unavailable', label: 'No download' },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`uw__policy-btn ${downloadPolicy === opt.value ? 'is-active' : ''}`}
                onClick={() => {
                  setDownloadPolicy(opt.value);
                  if (opt.value !== 'paid') setDownloadPrice('');
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {downloadPolicy === 'paid' && (
            <div className="uw__price-row">
              <span>$</span>
              <input
                type="number"
                min={(MIN_SONG_PRICE_CENTS / 100).toFixed(2)}
                step="0.01"
                placeholder={(MIN_SONG_PRICE_CENTS / 100).toFixed(2)}
                value={downloadPrice}
                onChange={(e) => setDownloadPrice(e.target.value)}
              />
            </div>
          )}
          <span className="uw__hint">
            {downloadPolicy === 'free' && 'Listeners can download this track for free.'}
            {downloadPolicy === 'paid' && priceHint(downloadPrice)}
            {downloadPolicy === 'unavailable' &&
              'Listeners can stream but not download this track.'}
          </span>
        </div>
      )}

      {/* Media file */}
      <div className="uw__section-label">
        <Music size={12} aria-hidden="true" />
        Audio file
      </div>
      <div className="uw__field">
        <label className="uw__file-zone">
          <Upload size={15} aria-hidden="true" />
          {file ? file.name : 'Choose MP3'}
          <input
            type="file"
            accept="audio/*"
            onChange={handleFileChange}
          />
        </label>
        {file && (
          <p className="uw__file-preview">
            {file.name} — {(file.size / 1024 / 1024).toFixed(1)} MB
          </p>
        )}
      </div>

      {/* Artwork */}
      <div className="uw__section-label">
        <FileText size={12} aria-hidden="true" />
        Cover artwork <span style={{ fontWeight: 500, opacity: 0.5, letterSpacing: 0 }}>(optional)</span>
      </div>
      <div className="uw__field">
        <label className="uw__file-zone">
          <Upload size={15} aria-hidden="true" />
          {artwork ? artwork.name : 'JPEG or PNG, max 1 MB'}
          <input
            type="file"
            accept="image/jpeg,image/png"
            onChange={handleArtworkChange}
          />
        </label>
        {artwork && (
          <p className="uw__file-preview">
            {artwork.name} — {(artwork.size / 1024 / 1024).toFixed(1)} MB
          </p>
        )}
      </div>

      {/* ★ Motion cover (optional) */}
      <MotionCoverPicker
        idPrefix="uw-motion"
        value={motion}
        onChange={setMotion}
        artworkUrl={artworkUrl}
        title={title}
        artist={userProfile?.displayName || userProfile?.username}
      />
    </>
  );

  const renderStep3 = () => (
    <>
      <p className="uw__step-intro">Review everything before it goes live.</p>
      {error && <div className="uw__error">{error}</div>}

      <dl className="uw__summary">
        <div className="uw__summary-row"><dt>Title</dt><dd>{title}</dd></div>
        <div className="uw__summary-row"><dt>Description</dt><dd>{description || '—'}</dd></div>
        <div className="uw__summary-row"><dt>File</dt><dd>{file?.name}</dd></div>
        <div className="uw__summary-row"><dt>Artwork</dt><dd>{artwork ? artwork.name : '—'}</dd></div>
        <div className="uw__summary-row"><dt>Motion cover</dt><dd>{describeMotion(motion)}</dd></div>
        <div className="uw__summary-row"><dt>ISRC</dt><dd>{isrc || '—'}</dd></div>
        {mediaType === 'song' && (
          <>
            {(() => {
              const d = describeDiscovery(discovery, taxonomy);
              return (
                <>
                  <div className="uw__summary-row"><dt>Subgenre</dt><dd>{d.subgenres}</dd></div>
                  <div className="uw__summary-row"><dt>Mood</dt><dd>{d.moods}</dd></div>
                  <div className="uw__summary-row"><dt>Language</dt><dd>{d.language}</dd></div>
                </>
              );
            })()}
            <div className="uw__summary-row">
              <dt>Explicit</dt><dd>{explicit ? 'Yes' : 'No'}</dd>
            </div>
            <div className="uw__summary-row">
              <dt>Download</dt>
              <dd>
                {downloadPolicy === 'free'
                  ? 'Free'
                  : downloadPolicy === 'paid'
                  ? `$${parseFloat(downloadPrice || 0).toFixed(2)}`
                  : 'Not available'}
              </dd>
            </div>
          </>
        )}
      </dl>

      {preview && (
        <div className="uw__preview-media">
          <audio controls src={preview} />
        </div>
      )}

      {artworkUrl && (
        <div style={{ marginTop: 14 }}>
          <img
            className="uw__artwork-preview"
            src={artworkUrl}
            alt="Artwork preview"
          />
        </div>
      )}

      {mediaType === 'song' && (
        <div className="ra-setting ra-setting--card">
          <div>
            <strong id="uw-notify-label">Tell my followers</strong>
            <span>A single alert in Messages and tonight’s email. Uploading more today? They’re grouped into one alert.</span>
          </div>
          <Switch on={notifyFollowers} label="Tell my followers" onChange={setNotifyFollowers} disabled={loading} />
        </div>
      )}

      <RightsConfirm
        idPrefix="uw-rights"
        mediaType={mediaType}
        checked={rightsConfirmed}
        onChange={(value) => { setRightsConfirmed(value); if (value) setShowRightsAlert(false); }}
        showAlert={showRightsAlert}
      />

      <p className="uw__warning">This upload cannot be undone.</p>

      {motionPhase !== 'idle' && (
        <MotionCoverProgress phase={motionPhase} smooth={!!motion?.smooth} message={motionMsg} />
      )}

      {motionPhase === 'error' ? (
        <button
          type="button"
          className="uw__btn uw__btn--upload"
          onClick={() => afterSongSaved(savedSong)}
          style={{ width: '100%', marginTop: 16 }}
        >
          Continue
        </button>
      ) : (
        <form onSubmit={handleUpload} style={{ marginTop: 16 }}>
          <button
            type="submit"
            className="uw__btn uw__btn--upload"
            disabled={loading || motionPhase !== 'idle'}
            style={{ width: '100%' }}
          >
            {motionPhase === 'working' ? 'Making your motion cover…' : loading ? 'Uploading…' : 'Upload now'}
          </button>
        </form>
      )}
    </>
  );

  const renderStep4 = () => (
    <>
      <p className="uw__step-intro">
        <strong style={{ color: 'var(--unis-text)' }}>"{title}"</strong> has been uploaded.
        Would you like to add a clean version? This lets listeners with explicit content
        disabled still enjoy your music.
      </p>
      {error && <div className="uw__error">{error}</div>}

      {cleanVersionChoice === null && (
        <>
          <div className="uw__clean-choices">
            <button
              className="uw__clean-btn uw__clean-btn--yes"
              onClick={() => setCleanVersionChoice('yes')}
            >
              Yes, upload a clean version
            </button>
            <button
              className="uw__clean-btn uw__clean-btn--skip"
              onClick={handleSkipCleanVersion}
            >
              No, skip for now
            </button>
          </div>
          <p className="uw__hint" style={{ marginTop: 12, textAlign: 'center' }}>
            You can always add a clean version later from your dashboard.
          </p>
        </>
      )}

      {cleanVersionChoice === 'yes' && (
        <>
          <div className="uw__field">
            <span className="uw__label">Clean version audio (MP3)</span>
            <label className="uw__file-zone">
              <Upload size={15} aria-hidden="true" />
              {cleanFile ? cleanFile.name : 'Choose MP3'}
              <input type="file" accept="audio/mpeg" onChange={handleCleanFileChange} />
            </label>
            {cleanFile && (
              <p className="uw__file-preview">
                {cleanFile.name} — {(cleanFile.size / 1024 / 1024).toFixed(1)} MB
              </p>
            )}
            {cleanPreview && (
              <div className="uw__preview-media" style={{ marginTop: 10 }}>
                <audio controls src={cleanPreview} />
              </div>
            )}
          </div>

          <div className="uw__clean-info">
            The clean version will inherit the title ("{title} (Clean)"), artwork, genre,
            subgenre, mood, language and jurisdiction from the explicit version.
          </div>

          <button
            className="uw__btn uw__btn--upload"
            onClick={handleCleanVersionUpload}
            disabled={!cleanFile || cleanLoading}
            style={{ width: '100%', marginBottom: 8 }}
          >
            {cleanLoading ? 'Uploading clean version…' : 'Upload clean version'}
          </button>
          <button
            className="uw__btn uw__btn--back"
            onClick={handleSkipCleanVersion}
            disabled={cleanLoading}
            style={{ width: '100%' }}
          >
            Skip
          </button>
        </>
      )}
    </>
  );

  // ── Titles per step ─────────────────────────────────────────────────────────
  const stepHeadline = ['', 'New upload', 'File & details', 'Review', 'Clean version'][step];
  const stepEyebrow = ['', 'Step 1 of 3', 'Step 2 of 3', 'Step 3 of 3', 'Optional'][step];

  if (!show) return null;

  // Visitors upload once their own city opens (the server refuses it too:
  // VISITOR_UPLOAD_LOCKED). No song or video is stored before that.
  if (visitor || userProfile?.visitor) {
    return <VisitorLockSheet kind="upload" onClose={onClose} />;
  }

  return (
    <div className="uw-overlay" onClick={onClose}>
      <div className="uw" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">

        {/* Ambient blurred photo */}
        {ambient && (
          <div
            className="uw-ambient"
            style={{ backgroundImage: `url(${ambient})` }}
            aria-hidden="true"
          />
        )}

        {/* ── Header ── */}
        <div className="uw__header">
          <div className="uw__artist-avatar">
            {userProfile?.photoUrl ? (
              <img
                src={ambient}
                alt={userProfile?.displayName || 'Artist'}
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
            ) : (
              <div className="uw__avatar-fallback">
                {initialOf(userProfile?.displayName)}
              </div>
            )}
          </div>

          <div className="uw__titles">
            <span className="artist-section__eyebrow">{stepEyebrow}</span>
            <h2>
              {step === 3
                ? <>Review <em>upload</em></>
                : step === 4
                ? <>Clean <em>version</em></>
                : step === 5
                ? <>Sound <em>check</em></>
                : <>Upload <em>{mediaType}</em></>}
            </h2>
          </div>

          <button className="uw__close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* ── Progress bar (steps 1-3 only) ── */}
        {step <= 3 && (
          <div className="uw__progress" aria-label="Upload progress">
            {STEP_LABELS.map((label, i) => {
              const num = i + 1;
              const isDone = step > num;
              const isActive = step === num;
              return (
                <div
                  key={label}
                  className={`uw__progress-step ${isDone ? 'is-done' : ''} ${isActive ? 'is-active' : ''}`}
                >
                  <div className="uw__progress-item">
                    <div className="uw__progress-dot">
                      {isDone ? <CheckCircle size={13} /> : num}
                    </div>
                    <span className="uw__progress-label">{label}</span>
                  </div>
                  <div className="uw__progress-line" />
                </div>
              );
            })}
          </div>
        )}

        {/* ── Scrollable body ── */}
        <div className="uw__body">
          {step === 1 && renderStep1()}
          {step === 2 && renderStep2()}
          {step === 3 && renderStep3()}
          {step === 4 && renderStep4()}
          {step === 5 && <SoundCheck songId={uploadedSong?.songId} title={title} onDone={finishSoundCheck} />}
        </div>

        {/* ── Footer nav (back/next) for steps 1-2 ── */}
        {step <= 2 && (
          <div className="uw__footer">
            {step > 1 && (
              <button className="uw__btn uw__btn--back" onClick={handleBack}>
                Back
              </button>
            )}
            <button
              className="uw__btn uw__btn--next"
              onClick={handleNext}
              disabled={step === 2 && (!title || !file)}
              style={{ flex: 1 }}
            >
              {step === 2 ? 'Review' : 'Next'}
            </button>
          </div>
        )}

      </div>
    </div>
  );
};

export default UploadWizard;
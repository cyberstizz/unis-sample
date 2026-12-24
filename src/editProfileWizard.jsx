import React, { useState } from 'react';
import { X, Upload, Type, Camera, AtSign } from 'lucide-react';
import { apiCall } from './components/axiosInstance';
import { useFeedback, errorMessage } from './context/FeedbackContext';
import cacheService from './services/cacheService';
import buildUrl from './utils/buildUrl';
import CharLimit from './components/CharLimit';
import { artistNameProblem, ARTIST_NAME_MAX } from './utils/displayName';
import './editProfileWizard.scss';

const EditProfileWizard = ({ show, onClose, userProfile, onSuccess, startOn = 'photo' }) => {
  const [activeTab, setActiveTab] = useState(startOn); // 'photo' | 'bio' | 'name'
  const [bio, setBio] = useState(userProfile?.bio || '');
  const savedName = userProfile?.displayName || '';
  const [artistName, setArtistName] = useState(savedName);
  const isArtist = String(userProfile?.role || '').toLowerCase() === 'artist';
  const nameProblem = artistNameProblem(artistName);
  const [photoFile, setPhotoFile] = useState(null);
  const [preview, setPreview] = useState(buildUrl(userProfile?.photoUrl));
  const [loading, setLoading] = useState(false);
  const feedback = useFeedback();

  if (!show) return null;

  // ★ FIX: profile payloads carry `username` (see profile-summary / artistDashboard),
  //   not `displayName`. Reading only displayName meant every initial-letter
  //   fallback rendered "?". Fall back through both.
  const displayName = userProfile?.displayName || userProfile?.username || '';
  const initialOf = (name) => (name ? name.charAt(0).toUpperCase() : '?');
  const ambient = userProfile?.photoUrl ? buildUrl(userProfile.photoUrl) : null;

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setPhotoFile(file);
      setPreview(URL.createObjectURL(file));
    }
  };

  const handleSavePhoto = async () => {
    if (!photoFile) { onClose(); return; }
    setLoading(true);
    const formData = new FormData();
    formData.append('photo', photoFile);
    try {
      await apiCall({ method: 'patch', url: '/v1/users/profile', data: formData });
      cacheService.invalidate('user', userProfile.userId);
      cacheService.invalidate('artist', userProfile.userId);
      feedback.success('Profile photo updated');
      onSuccess?.();
      onClose();
    } catch (err) {
      console.error(err);
      feedback.error(errorMessage(err, "Couldn't update your photo. Try again."));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveBio = async () => {
    if (bio === userProfile?.bio) { onClose(); return; }
    setLoading(true);
    try {
      await apiCall({
        method: 'put',
        url: `/v1/users/profile/${userProfile.userId}/bio`,
        data: { bio: bio.trim() },
      });
      cacheService.invalidate('user', userProfile.userId);
      cacheService.invalidate('artist', userProfile.userId);
      feedback.success('Bio saved');
      onSuccess?.();
      onClose();
    } catch (err) {
      console.error(err);
      feedback.error(errorMessage(err, "Couldn't save your bio. Try again."));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveName = async () => {
    const next = artistName.trim().replace(/\s+/g, ' ');
    if (next === savedName) { onClose(); return; }
    setLoading(true);
    try {
      await apiCall({
        method: 'put',
        url: `/v1/users/profile/${userProfile.userId}/name`,
        data: { displayName: next },
      });
      cacheService.invalidate('user', userProfile.userId);
      cacheService.invalidate('artist', userProfile.userId);
      feedback.success(next ? 'Artist name saved' : `Showing @${userProfile.username} again`);
      onSuccess?.();
      onClose();
    } catch (err) {
      console.error(err);
      feedback.error(errorMessage(err, "Couldn't save your artist name. Try again."));
    } finally {
      setLoading(false);
    }
  };

  const isSaveDisabled =
    loading ||
    (activeTab === 'photo' && !photoFile) ||
    (activeTab === 'bio' && bio === userProfile?.bio) ||
    (activeTab === 'name' && (!!nameProblem || artistName.trim().replace(/\s+/g, ' ') === savedName));

  const saveHandler = activeTab === 'photo' ? handleSavePhoto : activeTab === 'name' ? handleSaveName : handleSaveBio;
  const saveLabel = activeTab === 'photo' ? 'photo' : activeTab === 'name' ? 'name' : 'bio';

  return (
    <div className="epw-overlay">
      <div className="epw" role="dialog" aria-modal="true" aria-label="Edit profile">

        {/* Ambient blurred photo — drives the atmospheric tint */}
        {ambient && (
          <div
            className="epw-ambient"
            style={{ backgroundImage: `url(${ambient})` }}
            aria-hidden="true"
          />
        )}

        {/* ── Header ── */}
        <div className="epw__header">
          <div className="epw__avatar">
            {preview ? (
              <img
                src={preview}
                alt={displayName || 'Artist'}
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
            ) : (
              <span className="epw__avatar-fallback">
                {initialOf(displayName)}
              </span>
            )}
          </div>

          <div className="epw__titles">
            <span className="artist-section__eyebrow">Your profile</span>
            <h2>Edit <em>profile</em></h2>
          </div>

          <button className="epw__close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* ── Tab strip ── */}
        <div className="epw__tabs" role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === 'photo'}
            className={`epw__tab ${activeTab === 'photo' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('photo')}
          >
            <Camera size={13} aria-hidden="true" />
            Photo
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'bio'}
            className={`epw__tab ${activeTab === 'bio' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('bio')}
          >
            <Type size={13} aria-hidden="true" />
            Bio
          </button>
          {isArtist && (
            <button
              role="tab"
              aria-selected={activeTab === 'name'}
              className={`epw__tab ${activeTab === 'name' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('name')}
            >
              <AtSign size={13} aria-hidden="true" />
              Name
            </button>
          )}
        </div>

        {/* ── Scrollable body ── */}
        <div className="epw__body" role="tabpanel">

          {activeTab === 'photo' && (
            <>
              <div className="epw__section-label">
                <Camera size={12} aria-hidden="true" />
                Profile photo
              </div>
              <p className="epw__intro">
                This is how artists and listeners see you across Unis.
              </p>

              <div className="epw__photo-preview">
                <div className="epw__photo-ring">
                  {preview ? (
                    <img
                      src={preview}
                      alt="Profile preview"
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                  ) : (
                    <div className="epw__photo-fallback">
                      {initialOf(displayName)}
                    </div>
                  )}
                </div>

                <label className="epw__file-label">
                  <Upload size={14} aria-hidden="true" />
                  Choose new photo
                  <input type="file" accept="image/*" onChange={handlePhotoChange} />
                </label>

                {photoFile && (
                  <p className="epw__file-name">{photoFile.name}</p>
                )}
              </div>
            </>
          )}

          {activeTab === 'bio' && (
            <>
              <div className="epw__section-label">
                <Type size={12} aria-hidden="true" />
                Bio
              </div>
              <p className="epw__intro">
                Tell the world about your sound, your story, your roots.
              </p>
              <textarea
                className="epw__textarea"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={6}
                placeholder="Share your musical journey, influences, and what makes you unique…"
                maxLength={500}
                aria-describedby="epw-bio-limit"
              />
              <CharLimit id="epw-bio-limit" length={bio.length} max={500} />
            </>
          )}

          {activeTab === 'name' && isArtist && (
            <>
              <div className="epw__section-label">
                <AtSign size={12} aria-hidden="true" />
                Artist name
              </div>
              <p className="epw__intro">
                How your name shows on Unis, spaces and all. Your username stays @{userProfile?.username} for sign-in and links.
              </p>
              <label className="epw__sr" htmlFor="epw-artist-name">Artist name</label>
              <input
                id="epw-artist-name"
                className="epw__textarea epw__input"
                type="text"
                value={artistName}
                onChange={(e) => setArtistName(e.target.value)}
                placeholder={userProfile?.username || 'Your artist name'}
                maxLength={ARTIST_NAME_MAX}
                aria-invalid={!!nameProblem}
                aria-describedby="epw-artist-name-msg"
              />
              <p id="epw-artist-name-msg" className={`epw__char-count${nameProblem ? ' is-bad' : ''}`}>
                {nameProblem || (artistName.trim() ? `${artistName.trim().length} / ${ARTIST_NAME_MAX}` : `Blank shows @${userProfile?.username || 'your username'}`)}
              </p>
            </>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="epw__footer">
          <button className="epw__btn epw__btn--cancel" onClick={onClose}>
            Cancel
          </button>
          <button
            className="epw__btn epw__btn--save"
            onClick={saveHandler}
            disabled={isSaveDisabled}
          >
            {loading ? 'Saving…' : `Save ${saveLabel}`}
          </button>
        </div>

      </div>
    </div>
  );
};

export default EditProfileWizard;
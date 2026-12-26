// Asks a member who joined before sign-up took a ZIP code for theirs. Shown at
// most once per visit until they answer; new members and visitors never see it.
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useFeedback } from '../context/FeedbackContext';
import useModalA11y from '../hooks/useModalA11y';
import { apiCall } from './axiosInstance';
import { cleanZip } from '../utils/harlemZips';
import './visitor.scss';
import './homeZipSheet.scss';

// Layout is also rendered without AuthProvider (tests, isolated previews),
// where useAuth throws. Same guard as VisitorBanner.
const useSignedInUser = () => {
  try {
    return useAuth()?.user || null;
  } catch {
    return null;
  }
};

const askedKey = (userId) => `unis_zip_asked_${userId}`;
const wasAsked = (userId) => {
  try { return sessionStorage.getItem(askedKey(userId)) === '1'; } catch { return false; }
};
const markAsked = (userId) => {
  try { sessionStorage.setItem(askedKey(userId), '1'); } catch { /* asks again on the next page */ }
};

const HomeZipSheet = () => {
  const user = useSignedInUser();
  const feedback = useFeedback();
  const userId = user?.userId;
  const isVisitor = Boolean(user?.visitor);
  const [open, setOpen] = useState(false);
  const [zip, setZip] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    if (!userId || isVisitor || wasAsked(userId)) return undefined;
    let live = true;
    apiCall({ url: '/v1/users/me/zip', useCache: false })
      .then((res) => {
        if (!live) return;
        if (res?.data?.needed === true) setOpen(true);
        else markAsked(userId);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [userId, isVisitor]);

  const close = () => { markAsked(userId); setOpen(false); };
  useModalA11y({ active: open, onClose: close, modalRef: ref });
  if (!open) return null;

  const save = async (e) => {
    e.preventDefault();
    if (zip.length !== 5 || saving) return;
    setSaving(true);
    setError('');
    try {
      await apiCall({ url: '/v1/users/me/zip', method: 'put', data: { zipCode: zip } });
      feedback.success('Saved. Thank you.');
      close();
    } catch (err) {
      setError(err?.response?.data?.error || 'That didn’t save. Try again.');
      setSaving(false);
    }
  };

  return (
    <div className="vl-overlay" onClick={close}>
      <form ref={ref} className="vl-sheet" role="dialog" aria-modal="true" aria-labelledby="hz-title"
        onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <span className="vl-sheet__handle" aria-hidden="true" />
        <h2 id="hz-title" className="vl-sheet__title">What&rsquo;s your home <em>ZIP code?</em></h2>
        <p className="vl-sheet__body">
          It helps us draw the right areas as Unis grows. Your area stays the same, and nobody else sees this.
        </p>
        <input className="hz-input" type="text" inputMode="numeric" autoComplete="postal-code" placeholder="10027"
          aria-label="Home ZIP code" value={zip} onChange={(e) => { setZip(cleanZip(e.target.value)); setError(''); }} />
        {error && <p className="hz-error" role="alert">{error}</p>}
        <div className="vl-sheet__actions">
          <button type="button" className="vl-btn vl-btn--ghost" onClick={close}>Later</button>
          <button type="submit" className="vl-btn vl-btn--primary" disabled={zip.length !== 5 || saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default HomeZipSheet;

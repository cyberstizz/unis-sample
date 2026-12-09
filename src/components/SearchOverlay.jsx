// src/components/SearchOverlay.jsx
//
// The centred search on phones and tablets (Dec 2026). The bottom bar's
// Search tab opens it from its little Search / Community card. It is the
// same SearchBar the sidebar has on computers, so songs, artists, places and
// lyric matches ("From the lyrics") all show here.
//
// Closes on Cancel, a tap on the backdrop, Escape, picking a result, and
// any page change (Enter / "See all results" go to Discover).
// =============================================================================

import React, { useEffect } from 'react';
import SearchBar from './SearchBar';
import './searchOverlay.scss';

export default function SearchOverlay({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="sov"
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="sov__box">
        <SearchBar
          autoFocusOnMount
          openOnMount
          onMobileSelect={onClose}
          placeholder="Search songs, artists, lyrics"
        />
        <button type="button" className="sov__cancel" onClick={onClose} aria-label="Close search">
          Cancel
        </button>
      </div>
    </div>
  );
}

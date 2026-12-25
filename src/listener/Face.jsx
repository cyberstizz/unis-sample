// src/listener/Face.jsx
// A round photo, or the first letter on the theme colour when there isn't one
// (or it doesn't load).
import React, { useState } from 'react';
import buildUrl from '../utils/buildUrl';

const Face = ({ src, name, className = '', style, square = false }) => {
  const [broken, setBroken] = useState(null);
  const url = buildUrl(src);
  return (
    <span className={`lx-face ${square ? 'is-square' : ''} ${className}`} style={style} aria-hidden="true">
      {url && broken !== url
        ? <img src={url} alt="" loading="lazy" decoding="async" onError={() => setBroken(url)} />
        : String(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
};

export default Face;

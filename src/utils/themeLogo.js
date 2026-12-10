// src/utils/themeLogo.js
// The Unis logo in the user's theme colour, as an image URL, for the places
// that show it with an <img>: pages that draw their own header (sponsor,
// waitlist, team, sign-in, poster), the Now Playing brand, Pocket Lock, the
// voting wizard, sign-up and Coming Soon.
//
// ★ Dec 2026: these are now the remastered wordmark (utils/wordmarkArt.js),
// drawn by the browser instead of shrunk from a 1280px picture, in the same
// footprint as the old files (a square with the letters in its middle band),
// so every <img> sized for the old art shows the new logo in the same place.
// For a new spot, prefer <UnisWordmark height={…} /> (components/), which
// also has the pixel-tuned small cuts.
//
//   themeLogo('green')  → the green logo's URL (blue for anything unknown)
//   useThemeLogo()      → the logo for the signed-in user's theme (blue for
//                         guests, and outside the auth provider, e.g. tests)
import { useAuth } from '../context/AuthContext';
import { squareLogoUrl, WORDMARK_THEMES } from './wordmarkArt';

export const THEME_LOGOS = Object.fromEntries(
  Object.keys(WORDMARK_THEMES).map((t) => [t, squareLogoUrl(t)]),
);

export function themeLogo(theme) {
  return THEME_LOGOS[theme] || THEME_LOGOS.blue;
}

const useSignedInTheme = () => {
  try {
    return useAuth()?.theme || 'blue';
  } catch {
    return 'blue'; // rendered outside AuthProvider
  }
};

export function useThemeLogo() {
  return themeLogo(useSignedInTheme());
}

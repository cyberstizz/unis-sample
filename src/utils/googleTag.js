// googleTag.js — the Google Ads tag, for remarketing (Dec 2026).
//
// What it's for: when a visitor allows advertising cookies, Google's tag
// (gtag.js) notes the visit, so the visitor can join the "Unis site visitors"
// list in Google Ads. Unis's own YouTube ads can then reach that person again
// for 30 days. It has nothing to do with the ads shown inside Unis (AdSense,
// src/components/AdSlot.jsx).
//
// Rules it keeps:
//   • Never loads before a yes to advertising cookies (the RULE in
//     consent.js). A Global Privacy Control signal already forces
//     advertising off there, so GPC visitors are never tagged.
//   • A later yes (cookie banner or Cookie settings) loads it with no reload.
//     A later no tells Google to stop using ad cookies at once; the script
//     itself stays until the next page load.
//   • Sends Google the page address without its query string or #hash.
//     Google forbids personal details (an email in a link, say) in what a
//     remarketing tag sends, and some Unis links carry tokens.
//   • Does nothing until VITE_GOOGLE_ADS_ID (AW-…) is set in Netlify, so it's
//     safe to deploy before the Google Ads account exists.
//   • Loads gtag.js as a file, never as an inline <script>: the security
//     rules in netlify.toml block inline scripts. Google's hosts are listed
//     there.
//
// Started once, from App.jsx: useEffect(() => startGoogleTag(), []).

import { hasConsent, onConsentChange } from './consent';

const ENV_ID = String(import.meta.env.VITE_GOOGLE_ADS_ID || '').trim();
const ID_PATTERN = /^AW-\d+$/;
export const GOOGLE_TAG_SCRIPT_ID = 'unis-google-tag';

let loadedId = null;  // set once gtag.js has been added to the page
let adsOn = false;    // the ad signals last sent to Google

/** An address without its query string or #hash ('' if it isn't one). */
export function cleanAddress(href) {
  if (!href) return '';
  try {
    const u = new URL(href);
    return `${u.origin}${u.pathname}`;
  } catch {
    return '';
  }
}

// gtag.js reads the arguments object itself, so this stays a plain function
// (an arrow function has no arguments object).
function gtag() {
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments);
}

function signals(allowAds) {
  const ads = allowAds ? 'granted' : 'denied';
  return {
    ad_storage: ads,
    ad_user_data: ads,
    ad_personalization: ads,
    // Unis doesn't load Google Analytics through this tag; this only follows
    // the visitor's analytics choice in case the account links it later.
    analytics_storage: hasConsent('analytics') ? 'granted' : 'denied',
  };
}

function load(id) {
  loadedId = id;
  adsOn = true;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') window.gtag = gtag;

  window.gtag('consent', 'default', signals(true));
  window.gtag('js', new Date());
  const page = { page_location: cleanAddress(window.location.href) };
  const from = cleanAddress(document.referrer);
  if (from) page.page_referrer = from;
  window.gtag('config', id, page);

  const s = document.createElement('script');
  s.id = GOOGLE_TAG_SCRIPT_ID;
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  s.onerror = () => {
    // An ad blocker or no connection. Nothing else on the page depends on it.
    console.info('[GoogleTag] gtag.js did not load (blocked or offline).');
  };
  document.head.appendChild(s);
  console.info('[GoogleTag] loaded after an advertising yes.');
}

function apply(id, allowAds) {
  if (allowAds) {
    if (!loadedId) {
      load(id);
    } else if (!adsOn) {
      adsOn = true;
      window.gtag('consent', 'update', signals(true));
    }
  } else if (loadedId && adsOn) {
    adsOn = false;
    window.gtag('consent', 'update', signals(false));
    console.info('[GoogleTag] advertising turned off; Google told to stop using ad cookies.');
  }
}

/**
 * Starts the tag for this visit. Returns a stop function that removes the
 * consent listener (for React's effect cleanup).
 */
export function startGoogleTag(id = ENV_ID) {
  const noop = () => {};
  if (typeof window === 'undefined' || typeof document === 'undefined') return noop;
  const tagId = String(id || '').trim();
  if (!tagId) return noop; // no Google Ads account connected yet
  if (!ID_PATTERN.test(tagId)) {
    console.warn('[GoogleTag] VITE_GOOGLE_ADS_ID should look like AW-123456789. The tag is off.');
    return noop;
  }

  apply(tagId, hasConsent('advertising'));
  return onConsentChange((choice) => apply(tagId, Boolean(choice && choice.advertising)));
}

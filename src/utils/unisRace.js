// ─────────────────────────────────────────────────────────────────────────────
// unisRace.js — the Unis-wide race: everyone on Unis, in one race.
//
// Its place is the top jurisdiction, named "Unis". The id comes from the
// backend (the first link of any open place's chain), never from this file.
// ─────────────────────────────────────────────────────────────────────────────
import { apiCall } from '../components/axiosInstance';

/** The top place's id, from GET /v1/jurisdictions/open rows. null if it isn't there. */
export const unisIdFrom = (openList) => {
  for (const o of Array.isArray(openList) ? openList : []) {
    const top = o?.chain?.[0];
    if (top?.name === 'Unis') return top.jurisdictionId;
  }
  return null;
};

let pending = null;

/** Resolves to the Unis-wide race's id, or null. Asked once; a failure can be retried. */
export function loadUnisId() {
  if (!pending) {
    pending = apiCall({ method: 'get', url: '/v1/jurisdictions/open' })
      .then((res) => {
        const id = unisIdFrom(res?.data);
        if (!id) pending = null;
        return id;
      })
      .catch((err) => {
        console.error('[unisRace] could not load the Unis-wide race:', err?.message || err);
        pending = null;
        return null;
      });
  }
  return pending;
}

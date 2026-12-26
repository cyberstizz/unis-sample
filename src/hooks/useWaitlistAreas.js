// Sign-up counts for the waitlist map: GET /v1/waitlist/areas (public).
//   { total, counts: { id: n }, best: { id: n }, states: { name: n }, closest: [...] }
// Counts under 100 are never in the answer. While it loads, or if it fails, the
// page works the same and says "Under 100" (utils/waitlistCount.js).
import { useEffect, useState } from 'react';
import { apiCall } from '../components/axiosInstance';

const NONE = { total: null, counts: {}, best: {}, states: {}, closest: [] };

const useWaitlistAreas = () => {
  const [areas, setAreas] = useState(NONE);
  useEffect(() => {
    let live = true;
    apiCall({ method: 'get', url: '/v1/waitlist/areas', useCache: false })
      .then((res) => {
        const d = res?.data;
        if (live && d && typeof d === 'object' && d.counts) {
          setAreas({ total: d.total ?? null, counts: d.counts, best: d.best || {}, states: d.states || {}, closest: d.closest || [] });
        }
      })
      .catch((err) => console.error('[Waitlist] counts failed:', err?.response?.status, err?.message));
    return () => { live = false; };
  }, []);
  return areas;
};

export default useWaitlistAreas;

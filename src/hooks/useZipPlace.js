// Which Unis area a ZIP is in: GET /v1/waitlist/zip/{zip} (public).
// Returns { place, status }. place is { zipCode, stateCode, stateName, name, open }
// or null; status is 'idle' | 'loading' | 'ready' | 'unknown' | 'error'.
import { useEffect, useState } from 'react';
import { apiCall } from '../components/axiosInstance';

const IDLE = { zip: '', place: null, status: 'idle' };

const useZipPlace = (zip) => {
  const [state, setState] = useState(IDLE);
  const full = /^\d{5}$/.test(zip || '');

  useEffect(() => {
    if (!full) {
      setState(IDLE);
      return undefined;
    }
    let live = true;
    setState({ zip, place: null, status: 'loading' });
    apiCall({ method: 'get', url: `/v1/waitlist/zip/${zip}` })
      .then((res) => {
        if (!live) return;
        const place = res?.data?.name ? res.data : null;
        setState({ zip, place, status: place ? 'ready' : 'error' });
      })
      .catch((err) => {
        if (!live) return;
        setState({ zip, place: null, status: err?.response?.status === 404 ? 'unknown' : 'error' });
      });
    return () => { live = false; };
  }, [zip, full]);

  // Never the last ZIP's answer while a new one is being looked up.
  return state.zip === zip ? state : { place: null, status: full ? 'loading' : 'idle' };
};

export default useZipPlace;

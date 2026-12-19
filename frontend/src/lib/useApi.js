import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from './api.js';

/** GET `path` (with `params`) and track loading / error / data. `reload()` retries. */
export function useApi(path, params) {
  const key = JSON.stringify(params ?? {});
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!path) return;
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    // A server that is restarting (after a deploy, or waking up) answers 5xx or not at all for a few
    // seconds: try again after 1, 2, 4, 8 and 8 s (about 20 s in all) before showing an error. GETs only, so a retry changes nothing.
    let timer;
    const attempt = (n) => api.get(path, { params: JSON.parse(key) })
      .then((res) => live && setState({ data: res.data, loading: false, error: null }))
      .catch((err) => {
        if (!live) return;
        const transient = !err?.response || err.response.status >= 500;
        if (transient && n < 5) { timer = setTimeout(() => attempt(n + 1), 1000 * Math.min(8, 2 ** n)); return; }
        setState({ data: null, loading: false, error: errorMessage(err), status: err?.response?.status });
      });
    attempt(0);
    return () => { live = false; clearTimeout(timer); };
  }, [path, key, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}

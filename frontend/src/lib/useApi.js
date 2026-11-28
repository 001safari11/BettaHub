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
    api.get(path, { params: JSON.parse(key) })
      .then((res) => live && setState({ data: res.data, loading: false, error: null }))
      .catch((err) => live && setState({ data: null, loading: false, error: errorMessage(err), status: err?.response?.status }));
    return () => { live = false; };
  }, [path, key, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}

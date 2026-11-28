import { useEffect, useState } from 'react';
import { api, errorMessage } from './api.js';
import { useCart } from '../context/CartContext.jsx';

/** Ask the server to price the cart. Re-runs whenever items, shipping or promo change. */
export function useQuote({ shippingMethodId, promoCode } = {}) {
  const { items } = useCart();
  const [state, setState] = useState({ quote: null, loading: true, error: null });
  const key = JSON.stringify({ items, shippingMethodId, promoCode });

  useEffect(() => {
    const body = JSON.parse(key);
    if (body.items.length === 0) { setState({ quote: null, loading: false, error: null }); return; }
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    const t = setTimeout(() => {
      api.post('/cart/quote', body)
        .then((res) => live && setState({ quote: res.data, loading: false, error: null }))
        .catch((err) => live && setState({ quote: null, loading: false, error: errorMessage(err) }));
    }, 150);
    return () => { live = false; clearTimeout(t); };
  }, [key]);

  return state;
}

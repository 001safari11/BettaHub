import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const CART_KEY = 'bettahub.cart';
const CartContext = createContext(null);

function read() {
  try {
    const items = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]');
    return Array.isArray(items) ? items.filter((i) => typeof i.productId === 'string' && Number.isInteger(i.quantity) && i.quantity > 0) : [];
  } catch {
    return [];
  }
}

/**
 * The cart only stores product ids and quantities. Names, prices, stock and
 * totals always come from the server's /cart/quote, never from this state.
 */
export function CartProvider({ children }) {
  const [items, setItems] = useState(read);
  const [flash, setFlash] = useState(null);

  useEffect(() => { localStorage.setItem(CART_KEY, JSON.stringify(items)); }, [items]);

  const add = useCallback((product, quantity = 1) => {
    setItems((cur) => {
      const found = cur.find((i) => i.productId === product.id);
      if (found) return cur.map((i) => (i.productId === product.id ? { ...i, quantity: Math.min(i.quantity + quantity, 99) } : i));
      return [...cur, { productId: product.id, quantity }];
    });
    setFlash({ name: product.name, at: Date.now() });
  }, []);

  const setQuantity = useCallback((productId, quantity) => {
    setItems((cur) => cur.map((i) => (i.productId === productId ? { ...i, quantity: Math.max(1, Math.min(quantity, 99)) } : i)));
  }, []);

  const remove = useCallback((productId) => setItems((cur) => cur.filter((i) => i.productId !== productId)), []);
  const clear = useCallback(() => setItems([]), []);

  const count = items.reduce((s, i) => s + i.quantity, 0);
  const value = useMemo(() => ({ items, count, add, setQuantity, remove, clear, flash, dismissFlash: () => setFlash(null) }), [items, count, add, setQuantity, remove, clear, flash]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useCart = () => useContext(CartContext);

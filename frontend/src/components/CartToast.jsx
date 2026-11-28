import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, X } from 'lucide-react';
import { useCart } from '../context/CartContext.jsx';

export default function CartToast() {
  const { flash, dismissFlash } = useCart();
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(dismissFlash, 4500);
    return () => clearTimeout(t);
  }, [flash, dismissFlash]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      {flash && (
        <div key={flash.at} className="pointer-events-auto flex items-center gap-3 rounded-tag bg-tag py-3 pl-4 pr-2 text-tag-ink shadow-lift">
          <CheckCircle2 className="size-5 text-[#1f7a46]" aria-hidden="true" />
          <p><strong>{flash.name}</strong> added to your cart.</p>
          <Link to="/cart" className="ml-2 rounded-tag bg-tag-ink px-3 py-1.5 text-sm font-semibold text-tag">View cart</Link>
          <button type="button" onClick={dismissFlash} className="inline-flex size-8 items-center justify-center" aria-label="Dismiss"><X className="size-4" aria-hidden="true" /></button>
        </div>
      )}
    </div>
  );
}

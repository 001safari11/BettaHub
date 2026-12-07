import { peso } from '../lib/format.js';
import { Spinner } from './ui.jsx';

/** Totals exactly as the server computed them. */
export default function OrderSummary({ quote, loading, children }) {
  return (
    <div className="rounded-2xl border border-[#d6b26e]/30 bg-gradient-to-br from-[#d6b26e]/10 via-shelf-2/80 to-shelf-2/80 p-6 text-tag backdrop-blur">
      <div className="flex items-center justify-between">
        <h2 className="font-condensed text-2xl font-extrabold uppercase"><span className="block text-xs font-bold tracking-[0.2em] text-[#d6b26e]">( Your order )</span>Order summary</h2>
        {loading && <span className="text-sm text-mute"><Spinner label="Updating" /></span>}
      </div>
      {quote && (
        <dl className="mt-4 space-y-2 text-glass tabular">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="font-semibold text-tag">{peso(quote.subtotal)}</dd></div>
          {quote.discount > 0 && <div className="flex justify-between text-ok"><dt>Discount ({quote.promo.code})</dt><dd className="font-semibold">−{peso(quote.discount)}</dd></div>}
          <div className="flex justify-between">
            <dt>Shipping{quote.shippingMethod && ` · ${quote.shippingMethod.provider}`}</dt>
            <dd className="font-semibold text-tag">{quote.shippingMethod ? peso(quote.shippingFee) : 'Choose below'}</dd>
          </div>
          <div className="flex items-end justify-between border-t border-line pt-3">
            <dt className="font-bold text-tag">Total</dt>
            <dd className="font-condensed text-2xl font-extrabold text-[#d6b26e] sm:text-4xl">{peso(quote.total)}</dd>
          </div>
        </dl>
      )}
      {children}
    </div>
  );
}

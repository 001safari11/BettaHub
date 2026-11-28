import { peso } from '../lib/format.js';
import { Spinner } from './ui.jsx';

/** Totals exactly as the server computed them. */
export default function OrderSummary({ quote, loading, children }) {
  return (
    <div className="rounded-tag bg-tag p-6 text-tag-ink shadow-tag">
      <div className="flex items-center justify-between">
        <h2 className="font-condensed text-2xl font-extrabold uppercase">Order summary</h2>
        {loading && <span className="text-sm [&_*]:text-tag-mute"><Spinner label="Updating" /></span>}
      </div>
      {quote && (
        <dl className="mt-4 space-y-2 tabular">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="font-semibold">{peso(quote.subtotal)}</dd></div>
          {quote.discount > 0 && <div className="flex justify-between text-[#1f7a46]"><dt>Discount ({quote.promo.code})</dt><dd className="font-semibold">−{peso(quote.discount)}</dd></div>}
          <div className="flex justify-between">
            <dt>Shipping{quote.shippingMethod && ` · ${quote.shippingMethod.provider}`}</dt>
            <dd className="font-semibold">{quote.shippingMethod ? peso(quote.shippingFee) : 'Choose below'}</dd>
          </div>
          <div className="flex items-end justify-between border-t border-tag-ink/15 pt-3">
            <dt className="font-bold">Total</dt>
            <dd className="font-condensed text-4xl font-extrabold">{peso(quote.total)}</dd>
          </div>
        </dl>
      )}
      {children}
    </div>
  );
}

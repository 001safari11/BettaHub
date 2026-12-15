import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useCart } from '../context/CartContext.jsx';
import { useQuote } from '../lib/useQuote.js';
import { peso } from '../lib/format.js';
import BettaArt from '../components/art/BettaArt.jsx';
import SupplyArt from '../components/art/SupplyArt.jsx';
import OrderSummary from '../components/OrderSummary.jsx';
import ShippingChoice from '../components/ShippingChoice.jsx';
import { btn, EmptyBlock, ErrorBlock, LoadingBlock, PageTitle, QuantityStepper, StepTitle, stepPanel } from '../components/ui.jsx';

export const CHECKOUT_KEY = 'bettahub.checkout';
export const loadCheckout = () => {
  try { return JSON.parse(sessionStorage.getItem(CHECKOUT_KEY) ?? '{}'); } catch { return {}; }
};

export default function CartPage() {
  const { items, setQuantity, remove } = useCart();
  const navigate = useNavigate();
  const saved = loadCheckout();
  const [shippingMethodId, setShipping] = useState(saved.shippingMethodId ?? '');
  const [promoInput, setPromoInput] = useState(saved.promoCode ?? '');
  const [promoCode, setPromoCode] = useState(saved.promoCode ?? '');
  const { quote, loading, error } = useQuote({ shippingMethodId: shippingMethodId || undefined, promoCode: promoCode || undefined });

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <PageTitle>Your cart</PageTitle>
        <EmptyBlock title="Your cart is empty">
          <p>Pick a fish from the shelf, or the supplies to keep one.</p>
          <Link to="/shop" className={`${btn.tag} mt-5`}>Browse the shop</Link>
        </EmptyBlock>
      </div>
    );
  }

  const issueFor = (id) => quote?.issues.find((i) => i.productId === id);
  const proceed = () => {
    sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify({ ...loadCheckout(), shippingMethodId, promoCode }));
    navigate('/checkout');
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <PageTitle>Your cart</PageTitle>
      {error && <div className="mb-6"><ErrorBlock message={error} /></div>}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <div className="space-y-4 sm:space-y-6">
          <section className={stepPanel} aria-label="Items">
          <StepTitle n={1}>Your items</StepTitle>
          {!quote && loading && <LoadingBlock label="Pricing your cart" />}
          {quote && (
            <ul className="divide-y divide-line">
              {quote.lines.map((l) => {
                const issue = issueFor(l.productId);
                return (
                  <li key={l.productId} className="flex gap-3 py-3 first:pt-0 last:pb-0 sm:gap-4">
                    <Link to={`/shop/${l.slug}`} className={`flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-glass/15 bg-black sm:size-20 ${l.photo ? '' : 'p-2'}`} tabIndex={-1} aria-hidden="true">
                      {l.photo ? <img src={l.photo} alt="" className="size-full object-cover" /> : l.art ? <BettaArt art={l.art} /> : <SupplyArt icon={l.supply?.icon} className="text-glass/80" />}
                    </Link>
                    <div className="flex flex-1 flex-col gap-2">
                      <div className="flex flex-wrap justify-between gap-2">
                        <div>
                          <Link to={`/shop/${l.slug}`} className="text-sm font-bold text-tag sm:text-base hover:underline">{l.name}</Link>
                          <p className="text-xs text-mute"><span className="font-condensed font-bold tracking-wider text-[#d6b26e]">{l.sku}</span> · {peso(l.unitPrice)} each</p>
                        </div>
                        <p className="font-condensed text-lg font-extrabold text-tag tabular sm:text-xl">{peso(l.lineTotal)}</p>
                      </div>
                      {issue && <p role="alert" className="flex items-center gap-2 text-sm font-semibold text-bid-text"><AlertTriangle className="size-4" aria-hidden="true" />{issue.message}</p>}
                      <div className="flex items-center gap-4 text-tag">
                        <QuantityStepper size="sm" value={l.quantity} max={Math.max(l.stock, 1)} onChange={(q) => setQuantity(l.productId, q)} label={`Quantity of ${l.name}`} />
                        {issue?.code === 'INSUFFICIENT_STOCK' && <button type="button" className={`${btn.link} text-sm`} onClick={() => setQuantity(l.productId, issue.available)}>Set to {issue.available}</button>}
                        <button type="button" onClick={() => remove(l.productId)} className="ml-auto inline-flex items-center gap-1.5 text-sm text-mute hover:text-bid-text">
                          <Trash2 className="size-4" aria-hidden="true" />Remove<span className="sr-only"> {l.name}</span>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
              {quote.issues.filter((i) => i.code === 'UNAVAILABLE').map((i) => (
                <li key={i.productId} className="flex items-center justify-between py-3 text-sm text-mute">
                  <span>An item in your cart is no longer sold.</span>
                  <button type="button" className={btn.ghost} onClick={() => remove(i.productId)}>Remove it</button>
                </li>
              ))}
            </ul>
          )}
          </section>
          <div className={stepPanel}>
            <ShippingChoice value={shippingMethodId} onChange={setShipping} legend={<StepTitle n={2} as="legend">Courier</StepTitle>} />
          </div>
        </div>

        <div className="lg:sticky lg:top-24">
          <OrderSummary quote={quote} loading={loading}>
            <form className="mt-5 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); setPromoCode(promoInput.trim()); }}>
              <label htmlFor="promo" className="text-sm font-semibold text-tag">Promo code</label>
              <div className="mt-1.5 flex gap-2">
                <input id="promo" value={promoInput} onChange={(e) => setPromoInput(e.target.value)} placeholder="WELCOME10" aria-describedby="promo-msg"
                  className="min-w-0 flex-1 rounded-full border border-line bg-shelf px-4 py-2 uppercase text-tag placeholder:normal-case placeholder:text-mute focus:outline-none focus-visible:border-[#d6b26e]" />
                <button type="submit" className="rounded-full bg-[#d6b26e] px-5 font-semibold text-tag-ink transition-colors hover:bg-[#e3c68c]">Apply</button>
              </div>
              <p id="promo-msg" className="mt-1.5 text-sm" aria-live="polite">
                {quote?.promoError && <span className="font-semibold text-bid-text">{quote.promoError}</span>}
                {quote?.promo && <span className="text-ok">{quote.promo.description}</span>}
              </p>
            </form>
            <button type="button" onClick={proceed} disabled={!quote?.canCheckout || loading} className={`${btn.bid} mt-4 w-full rounded-full py-3 text-base sm:py-3.5 sm:text-lg`}>Go to checkout</button>
            {quote && !quote.canCheckout && (
              <p className="mt-2 text-sm text-mute">{quote.issues.length > 0 ? 'Fix the items marked above to continue.' : !quote.shippingMethod ? 'Choose a delivery option to continue.' : ''}</p>
            )}
          </OrderSummary>
        </div>
      </div>
    </div>
  );
}

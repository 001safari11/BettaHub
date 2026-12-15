import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Check, CheckCircle2, ChevronLeft, Copy, Star } from 'lucide-react';
import ParcelMap, { sightings } from '../components/ParcelMap.jsx';
import PaymentPanel from '../components/PaymentPanel.jsx';
import RefundPanel from '../components/RefundPanel.jsx';
import { RatingForm } from '../components/ReviewForm.jsx';
import { api, errorMessage } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { dateShort, dateTime, dayShort, isMapLink, ORDER_STATUS, peso } from '../lib/format.js';
import StatusBadge from '../components/StatusBadge.jsx';
import { btn, EmptyBlock, ErrorBlock, LoadingBlock } from '../components/ui.jsx';

const STEPS = ['pending', 'processing', 'shipped', 'out_for_delivery', 'delivered'];

/** Some courier pages (LBC) don't take the number in their link, so buyers paste it there. */
function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  return (
    <button type="button" onClick={copy} className="inline-flex items-center gap-1 text-sm font-semibold text-glass underline underline-offset-4">
      {copied ? <><Check className="size-4" aria-hidden="true" />Copied</> : <><Copy className="size-4" aria-hidden="true" />Copy<span className="sr-only"> {label}</span></>}
    </button>
  );
}

function Progress({ order }) {
  if (order.status === 'cancelled') {
    const lapsed = order.statusHistory?.some((h) => h.reason === 'payment_expired');
    return <p className="text-mute">{lapsed ? 'The checkout link expired before payment, so this order was cancelled.' : 'This order was cancelled.'} Its items went back on the shelf.</p>;
  }
  const at = STEPS.indexOf(order.status);
  const when = (s) => (s === 'pending' ? order.createdAt : order.statusHistory?.find((h) => h.status === s)?.at);
  return (
    <ol className="grid gap-2 sm:grid-cols-5">
      {STEPS.map((s, i) => (
        <li key={s} aria-current={i === at ? 'step' : undefined}
          className={`border-t-2 pt-2 text-sm ${i <= at ? 'border-tag font-semibold text-tag' : 'border-line text-mute'}`}>
          {ORDER_STATUS[s]}{i < at && <span className="sr-only"> (done)</span>}
          {i <= at && when(s) && <span className="block text-xs font-normal text-mute tabular">{dateTime(when(s))}</span>}
        </li>
      ))}
    </ol>
  );
}

/** When the parcel should arrive: a date range while it's on its way, "today" once it's out for delivery. */
function Arrival({ order }) {
  const delivered = order.status === 'delivered' && order.statusHistory?.find((h) => h.status === 'delivered')?.at;
  const eta = order.estimatedArrival;
  let text = null;
  if (delivered) text = `Delivered ${dateTime(delivered)}`;
  else if (order.status === 'out_for_delivery') text = 'Arriving today';
  else if (eta) text = `Estimated arrival: ${dayShort(eta.from)}${eta.to !== eta.from ? ` – ${dayShort(eta.to)}` : ''}`;
  return text &&<p className="font-condensed text-xl font-extrabold uppercase text-ok sm:text-2xl">{text}</p>;
}

/** Once the parcel leaves the shop: a map of its way to the buyer and when it should arrive. */
function Tracking({ order }) {
  const { data: info } = useApi('/store-info');
  const onTheWay = ['shipped', 'out_for_delivery'].includes(order.status);
  const [live, setLive] = useState(order.live);
  const [, tick] = useState(0);

  // While the parcel is on its way, check every 10 seconds for the rider's live position.
  useEffect(() => {
    if (!onTheWay) return undefined;
    const poll = setInterval(() => {
      tick((n) => n + 1); // keeps "updated … ago" current
      if (document.visibilityState !== 'visible') return;
      api.get(`/account/orders/${order.number}`).then(({ data }) => setLive(data.order.live)).catch(() => {});
    }, 10_000);
    return () => clearInterval(poll);
  }, [onTheWay, order.number]);

  if (!onTheWay && order.status !== 'delivered') return null;
  const seen = sightings(order);
  const ago = live && Math.max(0, Math.round((Date.now() - Date.parse(live.at)) / 1000));
  return (
    <section aria-label="Parcel tracking" className="mt-8 overflow-hidden rounded-tag border border-line bg-shelf">
      <ParcelMap order={order} shopAddress={info?.placeholder ? null : info?.address} live={onTheWay ? live : null} />
      <div className="space-y-1 p-4 sm:p-5">
        <Arrival order={order} />
        {onTheWay && live && (
          <p className="flex items-center gap-2 text-sm font-semibold text-tag" role="status">
            <span className="size-2.5 animate-pulse rounded-full bg-bid" aria-hidden="true" />
            Live from the rider's phone · updated {ago < 60 ? `${ago} s` : `${Math.round(ago / 60)} min`} ago
          </p>
        )}
        {seen.length > 0 && (
          <ol className="mt-3 space-y-2 border-l-2 border-line pl-4" aria-label="Where the parcel has been">
            {seen.map((h, i) => (
              <li key={`${h.at}-${i}`} className={i === 0 ? 'text-tag' : 'text-mute'}>
                <span className="font-semibold">{h.detail || h.place}</span>
                {h.detail && h.place && <span className="block text-sm">{h.place}</span>}
                <span className="block text-xs text-mute tabular">{dateTime(h.at)}</span>
              </li>
            ))}
          </ol>
        )}
        {order.status !== 'delivered' && !seen.length && !live && <p className="text-sm text-mute">The parcel's place on the map is an estimate from the ship date and {order.shippingMethod?.provider ?? 'the courier'}'s delivery time. We update it as the courier reports where it is.</p>}
      </div>
    </section>
  );
}

function CancelOrder({ order, onCancelled }) {
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState({ busy: false, error: null });
  const cancel = async () => {
    setState({ busy: true, error: null });
    try {
      const { data } = await api.post(`/account/orders/${order.number}/cancel`);
      onCancelled(data.order);
    } catch (err) {
      setState({ busy: false, error: errorMessage(err) });
    }
  };
  if (!confirming) return <button type="button" className={btn.ghost} onClick={() => setConfirming(true)}>Cancel order</button>;
  return (
    <div role="group" aria-label="Confirm cancellation" className="rounded-tag border border-line p-4">
      <p className="font-semibold text-tag">Cancel {order.number}?</p>
      <p className="mt-1 text-sm text-mute">The fish and supplies go back on sale and can't be held for you again.</p>
      {state.error && <div className="mt-3"><ErrorBlock message={state.error} /></div>}
      <div className="mt-3 flex gap-3">
        <button type="button" className={btn.tag} disabled={state.busy} onClick={cancel}>{state.busy ? 'Cancelling…' : 'Yes, cancel order'}</button>
        <button type="button" className={btn.ghost} disabled={state.busy} onClick={() => setConfirming(false)}>Keep order</button>
      </div>
    </div>
  );
}

export default function OrderPage() {
  const { number } = useParams();
  const { state } = useLocation();
  const [search] = useSearchParams();
  const returning = search.get('payment') === 'return';
  const { data, loading, error, status, reload } = useApi(`/account/orders/${number}`);
  const [updated, setUpdated] = useState(null);

  if (loading) return <LoadingBlock label="Loading your order" />;
  if (status === 404) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyBlock title="Order not found"><p>It isn't in your account.</p><Link to="/account" className={`${btn.tag} mt-5`}>Your orders</Link></EmptyBlock>
      </div>
    );
  }
  if (error) return <div className="mx-auto max-w-3xl px-4 py-20"><ErrorBlock message={error} onRetry={reload} /></div>;

  const o = updated ?? data.order;
  const cancellable = ['pending', 'processing'].includes(o.status) && o.paymentStatus !== 'paid';
  const a = o.shippingAddress;

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <Link to="/account" className="mt-8 inline-flex items-center gap-1 text-mute hover:text-tag"><ChevronLeft className="size-4" aria-hidden="true" />Your orders</Link>

      {state?.placed && !updated && (
        <div role="status" className="mt-6 flex gap-3 rounded-tag border border-ok/40 p-5">
          <CheckCircle2 className="size-6 shrink-0 text-ok" aria-hidden="true" />
          <div>
            <p className="text-lg font-bold text-tag">Order placed. Your lots are held for you.</p>
            <p className="text-mute">{o.status === 'pending'
              ? 'Pay below to confirm it. We start preparing once payment is confirmed.'
              : "Cash on delivery: we're preparing your order. Pay the courier when it arrives."}</p>
          </div>
        </div>
      )}

      <header className="mt-8 flex flex-wrap items-center gap-3">
        <h1 className="font-condensed text-3xl font-extrabold uppercase text-tag tabular sm:text-5xl">{o.number}</h1>
        <StatusBadge status={o.status} />
        <StatusBadge status={o.paymentStatus} />
        <p className="w-full text-mute">Placed {dateShort(o.createdAt)}</p>
      </header>

      <Tracking order={o} />
      <section className="mt-8" aria-label="Order progress"><Progress order={o} /></section>

      <div className="mt-10 grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="items-title">
          <h2 id="items-title" className="font-condensed text-2xl font-extrabold uppercase text-tag">Items</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {o.items.map((i) => (
              <li key={i.sku} className="flex justify-between gap-4 py-4">
                <div><p className="font-semibold text-tag">{i.name}</p><p className="text-sm text-mute tabular">{i.sku} · {i.quantity} × {peso(i.unitPrice)}</p></div>
                <p className="font-semibold text-tag tabular">{peso(i.lineTotal)}</p>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1.5 text-mute tabular">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{peso(o.subtotal)}</dd></div>
            {o.discount > 0 && <div className="flex justify-between"><dt>Discount{o.promoCode && ` (${o.promoCode})`}</dt><dd>−{peso(o.discount)}</dd></div>}
            <div className="flex justify-between"><dt>Shipping</dt><dd>{peso(o.shippingFee)}</dd></div>
            <div className="flex items-end justify-between border-t border-line pt-3 text-tag"><dt className="font-bold">Total</dt><dd className="font-condensed text-2xl sm:text-3xl font-extrabold">{peso(o.total)}</dd></div>
          </dl>
        </section>

        <aside className="space-y-8">
          <PaymentPanel order={o} onOrder={setUpdated} returning={returning} method={state?.method} />
          <section aria-labelledby="ship-title">
            <h2 id="ship-title" className="font-condensed text-xl font-extrabold uppercase text-tag">Delivery</h2>
            <address className="mt-2 not-italic text-glass">{a.fullName}<br />{a.phone}<br />{a.line1}<br />{a.city}, {a.province} {a.postalCode}</address>
            <p className="mt-3 text-mute">{o.shippingMethod ? `${o.shippingMethod.provider} · ${o.shippingMethod.etaText}` : 'Courier not set'}</p>            {isMapLink(o.trackingNumber)
              ? <p className="text-mute">Tracking: <span className="font-semibold text-tag">live map from the rider</span></p>
              : <p className="flex flex-wrap items-center gap-x-2 text-mute">Tracking: <span className="font-semibold text-tag tabular">{o.trackingNumber ?? 'Not yet assigned'}</span>
                  {o.trackingNumber && <CopyButton text={o.trackingNumber} label="tracking number" />}</p>}
            {o.shippingMethod?.trackingUrl && (
              <a href={o.shippingMethod.trackingUrl} target="_blank" rel="noopener noreferrer" className={`${btn.ghost} mt-3`}>
                {isMapLink(o.trackingNumber) ? 'Watch the delivery live' : `Track with ${o.shippingMethod.provider}`}
                <span className="sr-only"> (opens the courier's site in a new tab)</span>
              </a>
            )}
          </section>
          {o.paymentStatus === 'paid' && o.status === 'processing' && (
            <p className="text-mute">Rather collect it yourself? <Link to={`/appointments?type=pickup&order=${o.number}`} className={btn.link}>Book a pickup time</Link></p>
          )}
          {o.status === 'delivered' && (o.shopRating ? (
            <section aria-label="Your rating of the shop" className="rounded-tag border border-line p-5">
              <p className="font-semibold text-tag">You rated the shop</p>
              <span className="mt-1 inline-flex" role="img" aria-label={`${o.shopRating.rating} out of 5`}>
                {Array.from({ length: 5 }, (_, i) => <Star key={i} aria-hidden="true" className={`size-5 ${i < o.shopRating.rating ? 'fill-warn text-warn' : 'text-line'}`} />)}
              </span>
              {o.shopRating.body && <p className="mt-2 text-glass">“{o.shopRating.body}”</p>}
            </section>
          ) : (
            <RatingForm title="Rate the shop" label="Comment (optional)" maxLength={1000} submitLabel="Send rating"
              hint="How were the replies, packing and delivery? Good comments may show on the home page with your first name and last initial."
              doneText="Thanks for rating us!" send={(body) => api.post(`/account/orders/${o.number}/rating`, body)} onDone={reload} />
          ))}
          <RefundPanel key={o.refund?.status ?? 'none'} order={o} onChange={() => { setUpdated(null); reload(); }} />
          {cancellable && <CancelOrder order={o} onCancelled={setUpdated} />}
        </aside>
      </div>
    </div>
  );
}

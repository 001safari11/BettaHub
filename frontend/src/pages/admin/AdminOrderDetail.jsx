import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { dateShort, ORDER_STATUS, peso } from '../../lib/format.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { btn, EmptyBlock, ErrorBlock, Field, LoadingBlock } from '../../components/ui.jsx';

const ACTION = {
  shipped: 'Mark shipped',
  out_for_delivery: 'Mark out for delivery',
  delivered: 'Mark delivered',
  cancelled: 'Cancel order',
};

function StatusActions({ order, onChange }) {
  const [next, setNext] = useState(order.allowedNext[0] ?? '');
  const [form, setForm] = useState({ trackingNumber: order.trackingNumber ?? '', note: '' });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ busy: false, error: null, confirm: false });

  if (order.allowedNext.length === 0) {
    return <p className="text-mute">This order is {ORDER_STATUS[order.status].toLowerCase()}. No further status changes.</p>;
  }

  const cancelling = next === 'cancelled';
  const paidCancel = cancelling && order.paymentStatus === 'paid';
  const submit = async (e) => {
    e.preventDefault();
    if (cancelling && !state.confirm) { setState({ ...state, confirm: true }); return; }
    setState({ busy: true, error: null, confirm: false });
    try {
      const { data } = await api.patch(`/admin/orders/${order.number}/status`, {
        status: next,
        trackingNumber: next === 'shipped' ? form.trackingNumber : undefined,
        note: form.note || undefined,
      });
      setErrors({});
      setForm({ ...form, note: '' });
      setNext(data.order.allowedNext[0] ?? '');
      setState({ busy: false, error: null, confirm: false });
      onChange();
    } catch (err) {
      setErrors(fieldErrors(err));
      setState({ busy: false, error: errorMessage(err), confirm: false });
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-tag">Next step</legend>
        <div className="flex flex-wrap gap-2">
          {order.allowedNext.map((s) => (
            <label key={s} className="cursor-pointer rounded-tag border border-line px-3 py-2 text-sm font-semibold text-mute has-[:checked]:border-glass has-[:checked]:bg-shelf has-[:checked]:text-tag">
              <input type="radio" name="next" value={s} checked={next === s} onChange={() => { setNext(s); setState({ ...state, confirm: false }); }} className="sr-only" />
              {ORDER_STATUS[s]}
            </label>
          ))}
        </div>
      </fieldset>
      {next === 'shipped' && (
        <Field label={`${order.shippingMethod?.provider ?? 'Courier'} tracking number`} value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} error={errors.trackingNumber}
          hint={order.shippingMethod?.provider === 'Lalamove' ? "Lalamove: paste the rider's live-map link from the Lalamove app (Share). The buyer can watch the delivery on the map." : 'The buyer gets a Track button and an email with it.'} />
      )}
      <Field as="textarea" rows={2} label={paidCancel ? 'Reason (required: the customer is owed a refund)' : 'Note (optional)'} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} error={errors.note} />
      {state.error && <ErrorBlock message={state.error} />}
      {state.confirm && (
        <p role="alert" className="rounded-tag border border-bid/50 bg-bid/10 p-3 text-sm text-tag">
          Cancel {order.number}? Its items go back on sale{paidCancel ? ' and the payment is marked "Refund due" (send the refund through Xendit)' : ''}. Press the button again to confirm.
        </p>
      )}
      <button type="submit" disabled={state.busy} className={btn.tag}>
        {state.busy ? 'Saving…' : state.confirm ? 'Yes, cancel order' : ACTION[next]}
      </button>
    </form>
  );
}

function TrackingFix({ order, onChange }) {
  const [value, setValue] = useState(order.trackingNumber ?? '');
  const [state, setState] = useState({ busy: false, error: null, done: false });
  if (!['shipped', 'out_for_delivery'].includes(order.status)) return null;
  const save = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, done: false });
    try {
      await api.patch(`/admin/orders/${order.number}/tracking`, { trackingNumber: value });
      setState({ busy: false, error: null, done: true });
      onChange();
    } catch (err) {
      setState({ busy: false, error: fieldErrors(err).trackingNumber ?? errorMessage(err), done: false });
    }
  };
  return (
    <form onSubmit={save} className="mt-6 flex flex-wrap items-end gap-3 border-t border-line pt-6">
      <Field className="min-w-48 flex-1" label="Correct the tracking number" value={value} onChange={(e) => setValue(e.target.value)} error={state.error} />
      <button type="submit" disabled={state.busy} className={btn.ghost}>{state.busy ? 'Saving…' : 'Save'}</button>
      {state.done && <p role="status" className="w-full text-sm text-ok">Tracking number saved.</p>}
    </form>
  );
}

/** Where the parcel is now, as the courier's tracking page says. The buyer's map moves the truck there. */
function ParcelLocation({ order, onChange }) {
  const [place, setPlace] = useState('');
  const [state, setState] = useState({ busy: false, error: null, done: false });
  if (!['shipped', 'out_for_delivery'].includes(order.status)) return null;
  const latest = order.statusHistory?.findLast((h) => h.reason === 'location');
  const save = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, done: false });
    try {
      await api.post(`/admin/orders/${order.number}/location`, { place });
      setPlace('');
      setState({ busy: false, error: null, done: true });
      onChange();
    } catch (err) {
      setState({ busy: false, error: fieldErrors(err).place ?? errorMessage(err), done: false });
    }
  };
  return (
    <form onSubmit={save} noValidate className="mt-6 space-y-3 border-t border-line pt-6">
      <Field label="Where is the parcel now?" value={place} onChange={(e) => setPlace(e.target.value)} error={state.error}
        placeholder="e.g. Mandaue City, Cebu"
        hint={`Copy the town or city from ${order.shippingMethod?.provider ?? 'the courier'}'s tracking page. The buyer's map moves the truck there.${latest ? ` Last set: ${latest.note}.` : ''}`} />
      <button type="submit" disabled={state.busy} className={btn.ghost}>{state.busy ? 'Saving…' : 'Update location'}</button>
      {state.done && <p role="status" className="text-sm text-ok">Location saved. The buyer sees it on their map.</p>}
    </form>
  );
}

/** A private link for whoever delivers: opened on their phone, it shares GPS so the buyer watches the parcel live. */
function RiderLink({ order }) {
  const [state, setState] = useState({ busy: false, error: null, url: null, copied: false });
  if (!['shipped', 'out_for_delivery'].includes(order.status)) return null;
  const make = async () => {
    setState({ busy: true, error: null, url: null, copied: false });
    try {
      const { data } = await api.post(`/admin/orders/${order.number}/ride-link`);
      setState({ busy: false, error: null, url: `${window.location.origin}/ride/${data.token}`, copied: false });
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), url: null, copied: false });
    }
  };
  const copy = () => navigator.clipboard?.writeText(state.url).then(() => setState((s) => ({ ...s, copied: true })));
  const share = () => navigator.share?.({ title: `Delivery ${order.number}`, text: 'Open this and press Start sharing location while you deliver.', url: state.url }).catch(() => {});
  return (
    <div className="mt-6 space-y-3 border-t border-line pt-6">
      <p className="text-sm font-semibold text-tag">Live tracking from the rider's phone</p>
      <p className="text-sm text-mute">Delivering it yourself or with your own rider? Send them this link. While it's open on their phone, the buyer's map shows the parcel moving live. It works for 3 days.</p>
      {state.url ? (
        <>
          <input readOnly value={state.url} aria-label="Rider link" onFocus={(e) => e.target.select()} className="w-full rounded-tag border border-line bg-shelf px-3 py-2 text-sm text-glass" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn.ghost} onClick={copy}>{state.copied ? 'Copied' : 'Copy link'}</button>
            {navigator.share && <button type="button" className={btn.ghost} onClick={share}>Send…</button>}
          </div>
        </>
      ) : (
        <button type="button" className={btn.ghost} disabled={state.busy} onClick={make}>{state.busy ? 'Making link…' : 'Get rider link'}</button>
      )}
      {state.error && <ErrorBlock message={state.error} />}
    </div>
  );
}

function MarkPaid({ order, onChange }) {
  const claimed = order.paymentStatus === 'unpaid' ? order.paymentReference : null; // the buyer pressed "I've paid"
  const [reference, setReference] = useState(claimed ?? '');
  const [state, setState] = useState({ busy: false, error: null });
  if (order.status === 'cancelled' || order.paymentStatus !== 'unpaid') return null;
  const cod = order.status !== 'pending'; // only cash on delivery moves on unpaid
  const save = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null });
    try {
      await api.patch(`/admin/orders/${order.number}/paid`, { reference });
      onChange();
    } catch (err) {
      setState({ busy: false, error: fieldErrors(err).reference ?? errorMessage(err) });
    }
  };
  return (
    <form onSubmit={save} noValidate className="mb-6 space-y-3 border-b border-line pb-6">
      {claimed && !cod && <p role="status" className="rounded-tag border border-warn/50 p-3 text-sm text-warn"><span className="font-semibold">The buyer says they paid.</span> Reference <span className="font-semibold tabular">{claimed}</span>. Check it in your GCash or bank app first, then mark it paid.</p>}
      <p className="text-sm text-mute">{cod
        ? 'Cash on delivery: ship it, and once the courier remits the cash, enter the remittance reference here.'
        : 'Paid you by GCash or bank transfer? Check the money arrived, then enter its reference number. The buyer is told the order is confirmed.'}</p>
      <Field label={cod ? 'COD remittance reference' : 'GCash or bank reference number'} value={reference} onChange={(e) => setReference(e.target.value)} error={state.error} />
      <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : `Mark paid (${peso(order.total)})`}</button>
    </form>
  );
}

export default function AdminOrderDetail() {
  const { number } = useParams();
  const { data, loading, error, status, reload } = useApi(`/admin/orders/${number}`);

  if (loading && !data) return <LoadingBlock label="Loading order" />;
  if (status === 404) return <EmptyBlock title="No order with that number"><Link to="/admin/orders" className={`${btn.tag} mt-4`}>All orders</Link></EmptyBlock>;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;

  const { order: o, payments } = data;
  const a = o.shippingAddress;
  return (
    <div>
      <Link to="/admin/orders" className="inline-flex items-center gap-1 text-mute hover:text-tag"><ChevronLeft className="size-4" aria-hidden="true" />All orders</Link>
      <header className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="font-condensed text-5xl font-extrabold uppercase text-tag tabular">{o.number}</h1>
        <StatusBadge status={o.status} />
        <StatusBadge status={o.paymentStatus} />
        <p className="w-full text-mute">Placed {dateShort(o.createdAt)} by {o.customer?.fullName} · {o.customer?.email}</p>
      </header>

      <div className="mt-8 grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-10">
          <section aria-labelledby="items-h">
            <h2 id="items-h" className="font-condensed text-2xl font-extrabold uppercase text-tag">Items</h2>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {o.items.map((i) => (
                <li key={i.sku} className="flex justify-between gap-4 py-3">
                  <div><p className="font-semibold text-tag">{i.name}</p><p className="text-sm text-mute tabular">{i.sku} · {i.quantity} × {peso(i.unitPrice)}</p></div>
                  <p className="font-semibold text-tag tabular">{peso(i.lineTotal)}</p>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 text-mute tabular">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{peso(o.subtotal)}</dd></div>
              {o.discount > 0 && <div className="flex justify-between"><dt>Discount ({o.promoCode})</dt><dd>−{peso(o.discount)}</dd></div>}
              <div className="flex justify-between"><dt>Shipping · {o.shippingMethod?.provider}</dt><dd>{peso(o.shippingFee)}</dd></div>
              <div className="flex justify-between border-t border-line pt-2 font-bold text-tag"><dt>Total</dt><dd>{peso(o.total)}</dd></div>
            </dl>
          </section>

          <section aria-labelledby="hist-h">
            <h2 id="hist-h" className="font-condensed text-2xl font-extrabold uppercase text-tag">History</h2>
            <ol className="mt-3 space-y-3">
              {(o.statusHistory ?? []).map((h, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <StatusBadge status={h.status} />
                  <span className="text-sm text-mute">{new Date(h.at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}{h.by && ' · by admin'}{h.reason === 'payment_expired' && ' · checkout expired'}{h.reason === 'location' && ' · parcel location'}</span>
                  {h.note && <p className="w-full text-sm text-glass">“{h.note}”</p>}
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="pay-h">
            <h2 id="pay-h" className="font-condensed text-2xl font-extrabold uppercase text-tag">Payments</h2>
            {payments.length === 0 ? <p className="mt-2 text-mute">No payment started yet.</p> : (
              <ul className="mt-3 divide-y divide-line border-y border-line">
                {payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                    <StatusBadge status={p.status} />
                    <span className="text-mute tabular">{p.providerSessionId}</span>
                    <span className="text-mute">{p.provider === 'demo' ? 'Demo' : 'Xendit'}</span>
                    <span className="ml-auto font-semibold text-tag tabular">{peso(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-8">
          <section aria-labelledby="act-h" className="rounded-tag border border-line p-5">
            <h2 id="act-h" className="mb-4 font-condensed text-xl font-extrabold uppercase text-tag">Update status</h2>
            <MarkPaid key={`p-${o.paymentStatus}`} order={o} onChange={reload} />
            <StatusActions key={o.status} order={o} onChange={reload} />
            <TrackingFix key={`t-${o.trackingNumber}`} order={o} onChange={reload} />
            <ParcelLocation order={o} onChange={reload} />
            <RiderLink order={o} />
          </section>
          <section aria-labelledby="ship-h">
            <h2 id="ship-h" className="font-condensed text-xl font-extrabold uppercase text-tag">Ship to</h2>
            <address className="mt-2 not-italic text-glass">{a.fullName}<br />{a.phone}<br />{a.line1}<br />{a.city}, {a.province} {a.postalCode}</address>
            <p className="mt-2 text-mute">{o.shippingMethod?.provider} · {o.shippingMethod?.etaText}</p>
            <p className="text-mute">Tracking: <span className="font-semibold text-tag tabular">{o.trackingNumber ?? 'None yet'}</span></p>
          </section>
        </aside>
      </div>
    </div>
  );
}

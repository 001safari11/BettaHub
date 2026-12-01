import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CreditCard, RotateCw } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { dateShort, peso } from '../lib/format.js';
import { btn, Spinner } from './ui.jsx';

const POLL_MS = 3000;
const POLL_TRIES = 6;

/**
 * Pay for an order and confirm it. Coming back from checkout proves nothing:
 * the page asks the server, which asks the payment provider.
 */
export default function PaymentPanel({ order, onOrder, returning }) {
  const health = useApi('/health');
  const info = useApi('/store-info');
  const demo = health.data?.payments === 'demo';
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [checkedAt, setCheckedAt] = useState(null);
  const tries = useRef(0);

  const check = useCallback(async () => {
    setBusy('check'); setError(null);
    try {
      const { data } = await api.post(`/account/orders/${order.number}/payment/check`);
      onOrder(data.order);
      setCheckedAt(new Date());
      return data.order;
    } catch (err) {
      setError(errorMessage(err));
      return null;
    } finally { setBusy(null); }
  }, [order.number, onOrder]);

  // After returning from checkout, poll a few times while the provider catches up.
  useEffect(() => {
    if (!returning || order.paymentStatus === 'paid' || order.status === 'cancelled') return;
    if (tries.current >= POLL_TRIES) return;
    const t = setTimeout(() => { tries.current += 1; check(); }, tries.current === 0 ? 0 : POLL_MS);
    return () => clearTimeout(t);
  }, [returning, order.paymentStatus, order.status, checkedAt, check]);

  const pay = async () => {
    setBusy('pay'); setError(null);
    try {
      const { data } = await api.post(`/account/orders/${order.number}/pay`);
      window.location.assign(data.payment.checkoutUrl);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  if (order.paymentStatus === 'paid') {
    return (
      <section aria-labelledby="pay-title" className="rounded-tag border border-ok/40 p-5">
        <h2 id="pay-title" className="flex items-center gap-2 font-condensed text-xl font-extrabold uppercase text-tag"><CheckCircle2 className="size-5 text-ok" aria-hidden="true" />Paid</h2>
        <p className="mt-1 text-mute">{peso(order.total)}{order.payment?.paidAt && ` on ${dateShort(order.payment.paidAt)}`}. We're preparing your order.</p>
        {order.paymentReference && <p className="mt-1 text-sm text-mute">Reference <span className="font-semibold text-glass tabular">{order.paymentReference}</span></p>}
      </section>
    );
  }
  if (order.status === 'cancelled') return null;

  if (health.data?.payments === 'unavailable') {
    const contact = info.data;
    return (
      <section aria-labelledby="pay-title" className="rounded-tag bg-tag p-5 text-tag-ink shadow-tag">
        <h2 id="pay-title" className="flex items-center gap-2 font-condensed text-xl font-extrabold uppercase"><CreditCard className="size-5" aria-hidden="true" />Payment</h2>
        <p className="mt-2 text-sm">Pay {peso(order.total)} by GCash or bank transfer. Message us with your order number <span className="font-semibold tabular">{order.number}</span> and we'll send the payment details. We confirm your order once the money arrives.</p>
        {contact && (
          <ul className="mt-3 space-y-1 text-sm font-semibold">
            {contact.social?.map((s) => <li key={s.url}><a className="underline" href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>)}
            {contact.email && <li><a className="underline" href={`mailto:${contact.email}?subject=${encodeURIComponent(`Payment for ${order.number}`)}`}>{contact.email}</a></li>}
            {contact.phone && <li className="tabular">{contact.phone}</li>}
          </ul>
        )}
        <p className="mt-3 text-xs text-tag-mute">Orders not paid within 24 hours are cancelled, so the fish can go to another buyer.</p>
      </section>
    );
  }

  const open = order.payment?.status === 'pending';
  const waiting = returning && tries.current < POLL_TRIES;

  return (
    <section aria-labelledby="pay-title" className="rounded-tag bg-tag p-5 text-tag-ink shadow-tag">
      <h2 id="pay-title" className="flex items-center gap-2 font-condensed text-xl font-extrabold uppercase"><CreditCard className="size-5" aria-hidden="true" />Payment</h2>

      {returning && open ? (
        <p role="status" className="mt-2 text-sm">
          {waiting ? <span className="[&_*]:text-tag-mute"><Spinner label="Confirming your payment with Xendit" /></span>
            : 'We have not received your payment yet. If you paid, it can take a minute to show up.'}
        </p>
      ) : (
        <p className="mt-2 text-sm">Pay {peso(order.total)} by card, e-wallet or bank transfer on Xendit's secure checkout.</p>
      )}

      {error && <p role="alert" className="mt-2 text-sm font-semibold text-[#b3261e]">{error}</p>}

      <button type="button" onClick={pay} disabled={Boolean(busy)} className={`${btn.bid} mt-3 w-full`}>
        {busy === 'pay' ? 'Opening checkout…' : open ? 'Continue to payment' : `Pay ${peso(order.total)}`}
      </button>
      {open && (
        <button type="button" onClick={check} disabled={Boolean(busy)} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-tag border border-tag-ink/25 py-2.5 font-semibold hover:bg-tag-2 disabled:opacity-50">
          <RotateCw className="size-4" aria-hidden="true" />{busy === 'check' ? 'Checking…' : "I've paid, check status"}
        </button>
      )}
      {order.payment?.expiresAt && open && <p className="mt-2 text-xs text-tag-mute">Checkout link open until {new Date(order.payment.expiresAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}. Unpaid orders are then cancelled.</p>}
      <p className="mt-2 text-xs text-tag-mute">
        {demo ? 'Demo mode: Xendit keys are not set, so checkout is simulated and no money moves.' : 'Xendit test mode: use Xendit test cards; no real money moves.'}
      </p>
    </section>
  );
}

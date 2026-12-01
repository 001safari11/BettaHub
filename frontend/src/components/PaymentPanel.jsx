import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CreditCard, RotateCw } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { dateShort, peso } from '../lib/format.js';
import { btn, Spinner } from './ui.jsx';
import { bankList, gcashQr, paymentChoices } from '../lib/payment.js';
import PaymentIcon from './PaymentIcon.jsx';

const POLL_MS = 3000;
const POLL_TRIES = 6;

/** "I've paid": the buyer sends the reference from their receipt, and the shop checks it arrived. */
function PaymentSent({ order, method, onOrder }) {
  const [reference, setReference] = useState('');
  const [state, setState] = useState({ busy: false, error: null, editing: false });
  const sent = order.paymentReference;

  if (sent && !state.editing) {
    return (
      <div role="status" className="mt-4 rounded-tag border border-tag-ink/30 p-3 text-sm">
        <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />Reference sent: <span className="tabular">{sent}</span></p>
        <p className="mt-1">We'll confirm your order as soon as the money arrives. Your fish stay reserved for you meanwhile.</p>
        <button type="button" className="mt-1 font-semibold underline" onClick={() => { setReference(sent); setState({ busy: false, error: null, editing: true }); }}>Fix the reference number</button>
      </div>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    if (reference.trim().length < 4) { setState({ ...state, error: 'Enter the reference number from your receipt.' }); return; }
    setState({ ...state, busy: true, error: null });
    try {
      const { data } = await api.post(`/account/orders/${order.number}/payment-sent`, { method, reference });
      onOrder(data.order);
      setState({ busy: false, error: null, editing: false });
    } catch (err) {
      setState({ ...state, busy: false, error: fieldErrors(err).reference ?? errorMessage(err) });
    }
  };

  return (
    <form noValidate onSubmit={submit} className="mt-4 rounded-tag border border-tag-ink/30 p-3">
      <label htmlFor={`pay-ref-${order.number}`} className="text-sm font-semibold">Paid already? Enter the reference number from your receipt:</label>
      <div className="mt-2 flex gap-2">
        <input id={`pay-ref-${order.number}`} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60}
          inputMode="text" autoComplete="off" placeholder="e.g. 9012 345 678 901" aria-invalid={Boolean(state.error)}
          aria-describedby={state.error ? `pay-ref-err-${order.number}` : undefined}
          className="min-w-0 flex-1 rounded-tag border border-tag-ink/30 bg-white px-3 py-2 text-tag-ink tabular placeholder:text-tag-mute" />
        <button type="submit" disabled={state.busy} className={btn.bid}>{state.busy ? 'Sending…' : "I've paid"}</button>
      </div>
      {state.error && <p id={`pay-ref-err-${order.number}`} role="alert" className="mt-2 text-sm font-semibold text-[#b3261e]">{state.error}</p>}
    </form>
  );
}

/**
 * Pay for an order and confirm it. Coming back from checkout proves nothing:
 * the page asks the server, which asks the payment provider.
 */
export default function PaymentPanel({ order, onOrder, returning, method }) {
  const health = useApi('/health');
  const info = useApi('/store-info');
  const demo = health.data?.payments === 'demo';
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [checkedAt, setCheckedAt] = useState(null);
  const [choice, setChoice] = useState(method ?? null); // what the buyer picked at checkout
  const [showBanks, setShowBanks] = useState(false);
  const [showQrs, setShowQrs] = useState(false);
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

  const contact = info.data;
  const pm = contact?.payment ?? {};
  const contacts = contact && (
    <ul className="mt-3 space-y-1 text-sm font-semibold">
      {contact.social?.map((s) => <li key={s.url}><a className="underline" href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>)}
      {contact.email && <li><a className="underline" href={`mailto:${contact.email}?subject=${encodeURIComponent(`Payment for ${order.number}`)}`}>{contact.email}</a></li>}
      {contact.phone && <li className="tabular">{contact.phone}</li>}
    </ul>
  );
  const shell = (children) => (
    <section aria-labelledby="pay-title" className="rounded-tag bg-tag p-5 text-tag-ink shadow-tag">
      <h2 id="pay-title" className="flex items-center gap-2 font-condensed text-xl font-extrabold uppercase"><CreditCard className="size-5" aria-hidden="true" />Payment</h2>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-[#b3261e]">{error}</p>}
      {children}
    </section>
  );

  // Only cash on delivery moves an order past pending while unpaid.
  if (order.status !== 'pending') {
    return shell(<p className="mt-2 text-sm">Cash on delivery: please prepare <span className="font-semibold tabular">{peso(order.total)}</span> for the courier when your order arrives.</p>);
  }

  const choices = paymentChoices(contact, health.data?.payments);
  const online = choices.some(([k]) => k === 'online');
  const picked = choices.some(([k]) => k === choice) ? choice : (returning && online ? 'online' : choices[0]?.[0]);
  const picker = choices.length > 1 && (
    <fieldset className="mt-3">
      <legend className="sr-only">How do you want to pay?</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map(([k, label, , Icon]) => (
          <label key={k} className="inline-flex cursor-pointer items-center gap-1.5 rounded-tag border border-tag-ink/25 px-3 py-2 text-sm font-semibold has-[:checked]:border-tag-ink has-[:checked]:bg-tag-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-tag-ink">
            <input type="radio" name="pay-method" value={k} checked={picked === k} onChange={() => setChoice(k)} className="sr-only" />
            <PaymentIcon icon={Icon} className="h-5 w-8" />{label}
          </label>
        ))}
      </div>
    </fieldset>
  );
  const sendProof = (
    <>
      <PaymentSent order={order} method={picked} onOrder={onOrder} />
      <p className="mt-3 text-sm">Questions, or want to send a screenshot too? Message us with your order number <span className="font-semibold tabular">{order.number}</span>:</p>
      {contacts}
      <p className="mt-3 text-xs text-tag-mute">We confirm your order once the money arrives. Orders with no payment or reference within 24 hours are cancelled, so the fish can go to another buyer.</p>
    </>
  );
  const chooseCod = async () => {
    setBusy('cod'); setError(null);
    try {
      const { data } = await api.post(`/account/orders/${order.number}/cod`);
      onOrder(data.order);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(null); }
  };

  const qrFigure = (q) => (
    <figure key={q.slot} className="mt-3">
      <figcaption className="text-center font-semibold">{q.label}</figcaption>
      <img src={q.url} alt={`BettaHub ${q.label} QR code`} className="mx-auto mt-1 w-full max-w-64 rounded-tag bg-white p-2" />
      <p className="mt-1 text-center text-sm"><a href={q.url} download={`BettaHub-${q.label}-${order.number}`} className="font-semibold underline">Save this QR code</a> to scan it from your gallery.</p>
    </figure>
  );

  if (picked === 'qrph') {
    return shell(<>{picker}
      <p className="mt-3 text-sm">Scan with GCash, Maya or any bank app and pay exactly <span className="font-semibold tabular">{peso(order.total)}</span>.</p>
      {pm.qrs.filter((_, i) => i === 0 || showQrs).map(qrFigure)}
      {pm.qrs.length > 1 && (
        <button type="button" onClick={() => setShowQrs(!showQrs)} aria-expanded={showQrs}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-tag border border-tag-ink/25 py-2.5 text-sm font-semibold hover:bg-tag-2">
          <PaymentIcon icon="/payments/qrph.png" className="h-5 w-8" />
          {showQrs ? 'Hide other QR codes' : `Other QR codes (${pm.qrs.slice(1).map((q) => q.label).join(', ')})`}
        </button>
      )}
      {sendProof}</>);
  }
  if (picked === 'gcash') {
    const qr = gcashQr(pm);
    return shell(<>{picker}
      {qr && <><p className="mt-3 text-sm">Open GCash, tap <b>Pay QR</b>, scan this and send exactly <span className="font-semibold tabular">{peso(order.total)}</span>.</p>{qrFigure(qr)}</>}
      {pm.gcashNumber && <>
        <p className="mt-3 text-sm">{qr ? 'Or send it to our GCash number:' : <>Send <span className="font-semibold tabular">{peso(order.total)}</span> by GCash to:</>}</p>
        <p className="mt-1 text-lg font-bold tabular">{pm.gcashNumber}</p>
        {pm.gcashName && <p className="text-sm">{pm.gcashName}</p>}
      </>}
      {sendProof}</>);
  }
  if (picked === 'bank') {
    const banks = bankList(pm);
    const account = (b) => (
      <div key={`${b.bankName}-${b.accountNumber}`} className="rounded-tag border border-tag-ink/20 p-3">
        <p className="font-semibold">{b.bankName}</p>
        <p className="text-lg font-bold tabular">{b.accountNumber}</p>
        {b.accountName && <p className="text-sm">{b.accountName}</p>}
      </div>
    );
    return shell(<>{picker}
      <p className="mt-3 text-sm">Transfer <span className="font-semibold tabular">{peso(order.total)}</span> to:</p>
      <div className="mt-2 space-y-2">
        {account(banks[0])}
        {showBanks && banks.slice(1).map(account)}
      </div>
      {banks.length > 1 && (
        <button type="button" onClick={() => setShowBanks(!showBanks)} aria-expanded={showBanks}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-tag border border-tag-ink/25 py-2.5 text-sm font-semibold hover:bg-tag-2">
          <PaymentIcon icon="/payments/bank-transfer.png" className="h-5 w-8" />
          {showBanks ? 'Hide other banks' : `Other banks (${banks.slice(1).map((b) => b.bankName).join(', ')})`}
        </button>
      )}
      {sendProof}</>);
  }
  if (picked === 'cod') {
    return shell(<>{picker}
      <p className="mt-3 text-sm">Pay <span className="font-semibold tabular">{peso(order.total)}</span> in cash to the courier when your order arrives.</p>
      <button type="button" onClick={chooseCod} disabled={Boolean(busy)} className={`${btn.bid} mt-3 w-full`}>{busy === 'cod' ? 'Saving…' : 'Choose cash on delivery'}</button></>);
  }
  if (picked !== 'online') {
    return shell(<>
      <p className="mt-2 text-sm">Pay {peso(order.total)} by GCash or bank transfer. Message us with your order number <span className="font-semibold tabular">{order.number}</span> and we'll send the payment details.</p>
      {contacts}
      <p className="mt-3 text-xs text-tag-mute">Orders not paid within 24 hours are cancelled, so the fish can go to another buyer.</p></>);
  }

  const open = order.payment?.status === 'pending';
  const waiting = returning && tries.current < POLL_TRIES;

  return shell(<>
      {picker}

      {returning && open ? (
        <p role="status" className="mt-2 text-sm">
          {waiting ? <span className="[&_*]:text-tag-mute"><Spinner label="Confirming your payment with Xendit" /></span>
            : 'We have not received your payment yet. If you paid, it can take a minute to show up.'}
        </p>
      ) : (
        <p className="mt-2 text-sm">Pay {peso(order.total)} by card, e-wallet or bank transfer on Xendit's secure checkout.</p>
      )}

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
    </>);
}

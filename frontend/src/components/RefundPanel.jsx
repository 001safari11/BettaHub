import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../lib/api.js';
import { peso, REFUND_REASON, REFUND_STATUS } from '../lib/format.js';
import { btn, ErrorBlock, Field } from './ui.jsx';

const TONE = { pending: 'text-warn border-warn/40', approved: 'text-ok border-ok/40', refunded: 'text-ok border-ok/40', rejected: 'text-bid-text border-bid/40' };

/** Shows the order's refund request, or a form to start one when the order qualifies. */
export default function RefundPanel({ order, onChange }) {
  const refundDue = order.status === 'cancelled' && order.paymentStatus === 'refund_due';
  const eligible = order.status === 'delivered' || refundDue;
  const open = order.refund && ['pending', 'approved'].includes(order.refund.status);
  const [formOpen, setFormOpen] = useState(false);
  const [reason, setReason] = useState(refundDue ? 'order_cancelled' : 'dead_on_arrival');
  const [details, setDetails] = useState('');
  const [qty, setQty] = useState(() => Object.fromEntries(order.items.map((i) => [i.productId, 0])));
  const [state, setState] = useState({ busy: false, error: null, fields: {} });

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {} });
    const items = refundDue ? undefined : Object.entries(qty).filter(([, q]) => q > 0).map(([productId, quantity]) => ({ productId, quantity }));
    if (!refundDue && items.length === 0) {
      setState({ busy: false, error: null, fields: { items: 'Choose at least one item.' } });
      return;
    }
    try {
      await api.post(`/account/orders/${order.number}/refund-request`, { reason, details, items });
      setFormOpen(false);
      setState({ busy: false, error: null, fields: {} });
      onChange();
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err) });
    }
  };

  if (!order.refund && !eligible) return null;

  return (
    <section aria-labelledby="refund-h" className="rounded-tag border border-line p-5">
      <h2 id="refund-h" className="flex items-center gap-2 font-condensed text-xl font-extrabold uppercase text-tag"><RotateCcw className="size-5" aria-hidden="true" />Refund</h2>
      {order.refund && (
        <div className="mt-2">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-tag tabular">{order.refund.number}</span>
            <span className={`rounded-full border px-2.5 py-0.5 text-sm font-semibold ${TONE[order.refund.status]}`}>{REFUND_STATUS[order.refund.status]}</span>
          </p>
          {order.refund.approvedAmount && <p className="mt-1 text-mute">Approved: <span className="font-semibold text-tag tabular">{peso(order.refund.approvedAmount)}</span>, back to your original payment method.</p>}
          {order.refund.adminNote && <p className="mt-1 text-sm text-glass">Note from the shop: {order.refund.adminNote}</p>}
        </div>
      )}

      {eligible && !open && !formOpen && (
        <div className="mt-3">
          <p className="text-sm text-mute">{refundDue ? 'We cancelled this paid order. Request your refund here.' : 'Something wrong with your order? Tell us within the window in our '}{!refundDue && <Link to="/policies/returns" className={btn.link}>return policy</Link>}{!refundDue && '.'}</p>
          <button type="button" className={`${btn.ghost} mt-3`} onClick={() => setFormOpen(true)}>Request a refund</button>
        </div>
      )}

      {formOpen && (
        <form onSubmit={submit} noValidate className="mt-4 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-tag">Reason</span>
            <select value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-tag border border-line bg-shelf px-3 py-2.5 text-tag">
              {Object.entries(REFUND_REASON).filter(([k]) => refundDue || k !== 'order_cancelled').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {!refundDue && (
            <fieldset>
              <legend className="mb-1.5 text-sm font-semibold text-tag">Which items?</legend>
              <ul className="space-y-2">
                {order.items.map((i) => (
                  <li key={i.productId} className="flex items-center justify-between gap-3">
                    <label htmlFor={`rq-${i.productId}`} className="text-glass">{i.name} <span className="text-sm text-mute">(of {i.quantity})</span></label>
                    <input id={`rq-${i.productId}`} type="number" min={0} max={i.quantity} value={qty[i.productId]}
                      onChange={(e) => setQty({ ...qty, [i.productId]: Math.max(0, Math.min(i.quantity, Number(e.target.value) || 0)) })}
                      className="w-16 rounded-tag border border-line bg-shelf px-2 py-1.5 text-tag tabular" />
                  </li>
                ))}
              </ul>
              {state.fields.items && <p className="mt-1.5 text-sm text-bid-text">{state.fields.items}</p>}
            </fieldset>
          )}
          <Field as="textarea" rows={3} label="What happened?" value={details} onChange={(e) => setDetails(e.target.value)} error={state.fields.details}
            hint={reason === 'dead_on_arrival' ? 'Mention your unboxing video; we may ask you to send it.' : undefined} />
          {state.error && !Object.keys(state.fields).length && <ErrorBlock message={state.error} />}
          <div className="flex gap-3">
            <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Sending…' : 'Send request'}</button>
            <button type="button" className={btn.ghost} onClick={() => setFormOpen(false)}>Back</button>
          </div>
        </form>
      )}
    </section>
  );
}

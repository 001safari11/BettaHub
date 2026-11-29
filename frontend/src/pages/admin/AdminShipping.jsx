import { useState } from 'react';
import { api, errorMessage, fieldErrors } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { btn, ErrorBlock, Field, LoadingBlock } from '../../components/ui.jsx';

function CourierForm({ method, onSaved }) {
  const [form, setForm] = useState({
    name: method.name, fee: String(method.fee), etaText: method.etaText, coverage: method.coverage ?? '',
    trackingUrlTemplate: method.trackingUrlTemplate ?? '', active: method.active,
  });
  const [state, setState] = useState({ busy: false, error: null, fields: {}, saved: false });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    const fee = Number(form.fee);
    if (form.fee.trim() === '' || !Number.isInteger(fee) || fee < 0) {
      setState({ busy: false, error: null, fields: { fee: 'Use a whole peso amount, 0 or more.' }, saved: false });
      return;
    }
    setState({ busy: true, error: null, fields: {}, saved: false });
    try {
      const { data } = await api.patch(`/admin/shipping-methods/${method.id}`, { ...form, fee });
      setState({ busy: false, error: null, fields: {}, saved: true });
      onSaved(data.method);
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err), saved: false });
    }
  };

  const titleId = `courier-${method.id}`;
  return (
    <form noValidate onSubmit={save} aria-labelledby={titleId} className="grid gap-4 rounded-tag border border-line p-5 sm:grid-cols-2">
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <h2 id={titleId} className="font-condensed text-2xl font-extrabold uppercase text-tag">{method.provider}</h2>
        <label className="ml-auto flex items-center gap-2 text-tag">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="size-4 accent-glass" />
          Offered at checkout
        </label>
      </div>
      {state.error && <div className="sm:col-span-2"><ErrorBlock message={state.error} /></div>}
      <Field label="Service name" value={form.name} onChange={set('name')} error={state.fields.name} />
      <Field label="Fee (₱)" inputMode="numeric" value={form.fee} onChange={set('fee')} error={state.fields.fee} hint="Applies to new orders only." />
      <Field label="Delivery time" value={form.etaText} onChange={set('etaText')} error={state.fields.etaText} hint="Shown to customers, like 2–4 days." />
      <Field label="Coverage" value={form.coverage} onChange={set('coverage')} error={state.fields.coverage} />
      <Field label="Tracking page (optional)" value={form.trackingUrlTemplate} onChange={set('trackingUrlTemplate')} error={state.fields.trackingUrlTemplate}
        className="sm:col-span-2" placeholder="https://courier.example/track?no={tracking}"
        hint="The courier's tracking link with {tracking} where the number goes. Customers then get a Track button on their order." />
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : `Save ${method.provider}`}</button>
        {state.saved && <p role="status" className="text-sm text-glass">Saved.</p>}
      </div>
    </form>
  );
}

/** Admin: couriers offered at checkout, their fees, delivery times and tracking pages. */
export default function AdminShipping() {
  const { data, loading, error, reload } = useApi('/admin/shipping-methods');
  return (
    <div>
      <h1 className="font-condensed text-5xl font-extrabold uppercase text-tag">Shipping</h1>
      <p className="mt-2 max-w-2xl text-mute">
        Couriers customers can choose at checkout. Courier APIs are not connected yet (pending configuration): fees are set here, and tracking numbers are added on each order.
      </p>
      <div className="mt-8 space-y-6">
        {loading && <LoadingBlock label="Loading couriers" />}
        {error && <ErrorBlock message={error} onRetry={reload} />}
        {data?.items.map((m) => <CourierForm key={m.id} method={m} onSaved={reload} />)}
      </div>
    </div>
  );
}

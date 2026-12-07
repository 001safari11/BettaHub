import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api.js';
import { peso } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { btn, ErrorBlock, Field, LoadingBlock } from '../../components/ui.jsx';

const whole = (s) => (s.trim() !== '' && Number.isInteger(Number(s)) ? Number(s) : s);
const offer = (c) => `${c.type === 'percent' ? `${c.value}% off` : `${peso(c.value)} off`}${c.minSubtotal ? `, min. ${peso(c.minSubtotal)}` : ''}`;

function PromoForm({ initial, onDone }) {
  const [form, setForm] = useState({
    code: initial?.code ?? '', type: initial?.type ?? 'percent', value: String(initial?.value ?? ''),
    minSubtotal: String(initial?.minSubtotal ?? 0), description: initial?.description ?? '', active: initial?.active ?? true,
    showOnHome: initial?.showOnHome ?? false,
  });
  const [state, setState] = useState({ busy: false, error: null, fields: {} });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {} });
    // Non-numbers are sent as typed so the server explains what is wrong with them.
    const body = { ...form, value: whole(form.value), minSubtotal: whole(form.minSubtotal) };
    try {
      if (initial) {
        const { code: _fixed, ...changes } = body;
        await api.patch(`/admin/promo-codes/${initial.code}`, changes);
      } else await api.post('/admin/promo-codes', body);
      onDone(true);
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err) });
    }
  };

  const f = state.fields;
  return (
    <form noValidate onSubmit={save} className="grid gap-4 rounded-tag border border-line p-4 sm:grid-cols-2">
      {state.error && <div className="sm:col-span-2"><ErrorBlock message={state.error} /></div>}
      {initial
        ? <p className="font-condensed text-2xl font-extrabold uppercase text-tag sm:col-span-2">{initial.code}</p>
        : <Field label="Code" value={form.code} onChange={set('code')} error={f.code} hint="3–20 letters and numbers. Customers can type it in any case. It cannot be changed later." maxLength={20} className="sm:col-span-2" />}
      <Field as="select" label="Discount type" value={form.type} onChange={set('type')} error={f.type}>
        <option value="percent">Percent off</option>
        <option value="fixed">Pesos off</option>
      </Field>
      <Field label={form.type === 'percent' ? 'Discount (%)' : 'Discount (₱)'} inputMode="numeric" value={form.value} onChange={set('value')} error={f.value} />
      <Field label="Minimum subtotal (₱)" inputMode="numeric" value={form.minSubtotal} onChange={set('minSubtotal')} error={f.minSubtotal} hint="0 for no minimum." />
      <Field label="Description" value={form.description} onChange={set('description')} error={f.description} hint="Shown to customers when the code is applied." maxLength={120} />
      <label className="flex items-center gap-2 text-tag sm:col-span-2">
        <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="size-4 accent-glass" />
        Customers can use this code
      </label>
      <label className="flex items-center gap-2 text-tag sm:col-span-2">
        <input type="checkbox" checked={form.showOnHome} onChange={(e) => setForm({ ...form, showOnHome: e.target.checked })} className="size-4 accent-glass" />
        Show on the home page banner
        <span className="text-sm text-mute">(leave off for private codes)</span>
      </label>
      <div className="flex gap-3 sm:col-span-2">
        <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : 'Save code'}</button>
        <button type="button" onClick={() => onDone(false)} className={btn.ghost}>Cancel</button>
      </div>
    </form>
  );
}

/** Admin: discount codes customers enter in the cart. */
export default function AdminPromoCodes() {
  const { data, loading, error, reload } = useApi('/admin/promo-codes');
  const [editing, setEditing] = useState(null); // null, 'new' or a code
  const done = (changed) => { setEditing(null); if (changed) reload(); };
  return (
    <div>
      <h1 className="font-condensed text-5xl font-extrabold uppercase text-tag">Promo codes</h1>
      <p className="mt-2 max-w-2xl text-mute">
        Codes customers enter in the cart. Changes apply to new orders only. Codes cannot be deleted, since past orders name them: switch one off instead.
      </p>
      <div className="mt-8 space-y-3">
        {loading && <LoadingBlock label="Loading promo codes" />}
        {error && <ErrorBlock message={error} onRetry={reload} />}
        <ul className="space-y-3 empty:hidden">
          {data?.items.map((c) => (editing === c.code ? (
            <li key={c.code}><PromoForm initial={c} onDone={done} /></li>
          ) : (
            <li key={c.code} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-tag border border-line p-4">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-condensed text-2xl font-extrabold uppercase text-tag">{c.code}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${c.active ? 'border-glass/40 text-glass' : 'border-line text-mute'}`}>{c.active ? 'Active' : 'Off'}</span>
                  {c.showOnHome && <span className="rounded-full border border-[#d6b26e]/50 px-2 py-0.5 text-xs font-semibold text-[#d6b26e]">On home page</span>}
                </p>
                <p className="mt-1 text-sm text-tag">{offer(c)}</p>
                <p className="text-sm text-mute">{c.description}</p>
              </div>
              <button type="button" className={btn.ghost} onClick={() => setEditing(c.code)}><Pencil className="size-4" aria-hidden="true" />Edit<span className="sr-only">: {c.code}</span></button>
            </li>
          )))}
        </ul>
        {editing === 'new'
          ? <PromoForm onDone={done} />
          : data && <button type="button" className={btn.tag} onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden="true" />Add a code</button>}
      </div>
    </div>
  );
}

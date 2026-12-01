import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { bankList } from '../../lib/payment.js';
import { btn, ErrorBlock, Field, LoadingBlock } from '../../components/ui.jsx';

const PLATFORMS = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok']];
const PH_BANKS = ['BDO', 'BPI', 'MariBank', 'Metrobank', 'UnionBank', 'Landbank', 'Security Bank', 'RCBC', 'China Bank', 'PNB', 'GoTyme', 'Maya Bank', 'SeaBank'];
const h2 = 'font-condensed text-3xl font-extrabold uppercase text-tag';

function DetailsForm({ info, onSaved }) {
  const links = Object.fromEntries(PLATFORMS.map(([p]) => [p, info.social?.find((s) => s.platform === p)?.url ?? '']));
  const { qrphUrl: _q, ...savedPayment } = info.payment ?? {};
  // Older settings kept one bank in bank* fields: they become the first row and are cleared on save.
  const payment = { gcashName: '', gcashNumber: '', cod: false, ...savedPayment, bankName: '', bankAccountName: '', bankAccountNumber: '', banks: bankList(info.payment) };
  const [form, setForm] = useState({ name: info.name, tagline: info.tagline ?? '', email: info.email, phone: info.phone, address: info.address, hours: info.hours, links, payment });
  const setPay = (k) => (e) => setForm({ ...form, payment: { ...form.payment, [k]: k === 'cod' ? e.target.checked : e.target.value } });
  const [state, setState] = useState({ busy: false, error: null, fields: {}, saved: false });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setBanks = (banks) => setForm({ ...form, payment: { ...form.payment, banks } });
  const setBank = (i, k) => (e) => setBanks(form.payment.banks.map((b, j) => (j === i ? { ...b, [k]: e.target.value } : b)));

  const save = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {}, saved: false });
    const social = PLATFORMS.filter(([p]) => form.links[p].trim()).map(([p]) => ({ platform: p, url: form.links[p].trim() }));
    try {
      const { links: _l, ...rest } = form;
      // A row left completely blank is dropped rather than refused.
      const banks = rest.payment.banks.filter((b) => b.bankName.trim() || b.accountNumber.trim() || b.accountName.trim());
      await api.put('/admin/store-info', { ...rest, payment: { ...rest.payment, banks }, social });
      setState({ busy: false, error: null, fields: {}, saved: true });
      onSaved();
    } catch (err) {
      // Server keys look like "social.1.url": show them on the matching link field.
      const fields = fieldErrors(err);
      for (const [k, v] of Object.entries(fields)) {
        const m = k.match(/^social\.(\d+)\./);
        if (m) fields[`link-${social[Number(m[1])]?.platform}`] = v;
      }
      setState({ busy: false, error: errorMessage(err), fields, saved: false });
    }
  };

  const f = state.fields;
  return (
    <form noValidate onSubmit={save} aria-labelledby="details-title" className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <h2 id="details-title" className={h2}>Store details</h2>
        <p className="mt-1 text-mute">Shown in the footer and on the contact page, and used by the chat assistant.</p>
        {info.placeholder && <p className="mt-2 text-sm text-warn">These are still placeholders. Saving marks them as your real details.</p>}
      </div>
      <Field label="Shop name" value={form.name} onChange={set('name')} error={f.name} />
      <Field label="Tagline (optional)" value={form.tagline} onChange={set('tagline')} error={f.tagline} />
      <Field label="Email" type="email" value={form.email} onChange={set('email')} error={f.email} />
      <Field label="Phone" type="tel" value={form.phone} onChange={set('phone')} error={f.phone} />
      <Field label="Address" value={form.address} onChange={set('address')} error={f.address} className="sm:col-span-2" />
      <Field label="Opening hours" value={form.hours} onChange={set('hours')} error={f.hours} hint="Like Mon–Sat, 10 AM – 6 PM." className="sm:col-span-2" />
      {PLATFORMS.map(([p, label]) => (
        <Field key={p} label={`${label} page (optional)`} type="url" value={form.links[p]} placeholder={`https://${p}.com/yourshop`}
          onChange={(e) => setForm({ ...form, links: { ...form.links, [p]: e.target.value } })} error={f[`link-${p}`]} />
      ))}
      <div className="mt-6 sm:col-span-2">
        <h2 className={h2}>Payment choices</h2>
        <p className="mt-1 text-mute">Shown to buyers at checkout and on their order page. Leave a method blank to hide it. The QR Ph code is uploaded below.</p>
      </div>
      <Field label="GCash account name" value={form.payment.gcashName} onChange={setPay('gcashName')} error={f['payment.gcashName']} />
      <Field label="GCash number" type="tel" value={form.payment.gcashNumber} onChange={setPay('gcashNumber')} error={f['payment.gcashNumber']} />
      <fieldset className="space-y-3 sm:col-span-2">
        <legend className="mb-2 font-semibold text-tag">Bank accounts</legend>
        <p className="text-sm text-mute">Buyers see the first one, with a button to show the others.</p>
        {form.payment.banks.map((b, i) => (
          <div key={i} className="grid gap-3 rounded-tag border border-line p-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
            <Field label="Bank" list="ph-banks" value={b.bankName} onChange={setBank(i, 'bankName')} error={f[`payment.banks.${i}.bankName`]} />
            <Field label="Account number" value={b.accountNumber} onChange={setBank(i, 'accountNumber')} error={f[`payment.banks.${i}.accountNumber`]} />
            <Field label="Account name" value={b.accountName} onChange={setBank(i, 'accountName')} error={f[`payment.banks.${i}.accountName`]} />
            <button type="button" className={btn.ghost} onClick={() => setBanks(form.payment.banks.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" aria-hidden="true" />Remove<span className="sr-only">: {b.bankName || 'this bank'}</span>
            </button>
          </div>
        ))}
        <datalist id="ph-banks">{PH_BANKS.map((n) => <option key={n} value={n} />)}</datalist>
        {form.payment.banks.length < 6 && (
          <button type="button" className={btn.ghost} onClick={() => setBanks([...form.payment.banks, { bankName: '', accountName: '', accountNumber: '' }])}>
            <Plus className="size-4" aria-hidden="true" />Add a bank account
          </button>
        )}
        {f['payment.banks'] && <p className="text-sm text-bid">{f['payment.banks']}</p>}
      </fieldset>
      <label className="flex items-center gap-3 font-semibold text-tag sm:col-span-2">
        <input type="checkbox" checked={form.payment.cod} onChange={setPay('cod')} className="size-5 accent-current" />
        Offer cash on delivery (the courier collects the payment)
      </label>
      {/* Beside the button: the form is long, so an error at the top would be out of sight. */}
      {state.error && <div className="sm:col-span-2"><ErrorBlock message={state.error} /></div>}
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : 'Save store details'}</button>
        {state.saved && <p role="status" className="text-sm text-glass">Saved.</p>}
      </div>
    </form>
  );
}

function QrPh({ url, onSaved }) {
  const [state, setState] = useState({ busy: false, error: null });
  const run = async (fn) => {
    setState({ busy: true, error: null });
    try { await fn(); setState({ busy: false, error: null }); onSaved(); } catch (err) { setState({ busy: false, error: errorMessage(err) }); }
  };
  const upload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024) { setState({ busy: false, error: 'That image is over 1 MB. Take a screenshot of the QR and upload that instead.' }); return; }
    // Sent as is, never shrunk: a blurred QR code may not scan.
    run(() => api.put('/admin/store-images/qrph', file, { headers: { 'Content-Type': file.type || 'application/octet-stream' } }));
  };
  return (
    <section aria-labelledby="qr-title" className="mt-12">
      <h2 id="qr-title" className={h2}>QR Ph code</h2>
      <p className="mt-1 max-w-prose text-mute">Buyers scan it with GCash, Maya or any bank app. In GCash or your bank app, open <b className="text-tag">Receive money → QR</b>, save or screenshot your QR Ph code, then upload it here.</p>
      <div className="mt-4 flex flex-wrap items-end gap-5">
        {url && <img src={url} alt="Your QR Ph code" className="size-40 rounded-tag bg-white object-contain p-2" />}
        <div className="flex flex-wrap gap-3">
          <label className={`${btn.tag} cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-glass`}>
            {state.busy ? 'Uploading…' : url ? 'Replace QR code' : 'Upload QR code'}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} disabled={state.busy} className="sr-only" />
          </label>
          {url && <button type="button" className={btn.ghost} disabled={state.busy} onClick={() => window.confirm('Remove the QR Ph code? Buyers will no longer see it.') && run(() => api.delete('/admin/store-images/qrph'))}><Trash2 className="size-4" aria-hidden="true" />Remove</button>}
        </div>
      </div>
      {state.error && <div className="mt-3"><ErrorBlock message={state.error} /></div>}
    </section>
  );
}

function FaqForm({ initial, onDone }) {
  const [form, setForm] = useState({ topic: initial?.topic ?? '', question: initial?.question ?? '', answer: initial?.answer ?? '' });
  const [state, setState] = useState({ busy: false, error: null, fields: {} });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {} });
    try {
      if (initial) await api.patch(`/admin/faqs/${initial.id}`, form);
      else await api.post('/admin/faqs', form);
      onDone(true);
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err) });
    }
  };
  return (
    <form noValidate onSubmit={save} className="space-y-3 rounded-tag border border-line p-4">
      {state.error && <ErrorBlock message={state.error} />}
      <Field label="Topic (optional)" value={form.topic} onChange={set('topic')} error={state.fields.topic} hint="Like Shipping or Care." maxLength={40} />
      <Field label="Question" value={form.question} onChange={set('question')} error={state.fields.question} />
      <Field as="textarea" rows={4} label="Answer" value={form.answer} onChange={set('answer')} error={state.fields.answer} />
      <div className="flex gap-3">
        <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : 'Save question'}</button>
        <button type="button" onClick={() => onDone(false)} className={btn.ghost}>Cancel</button>
      </div>
    </form>
  );
}

function Faqs() {
  const { data, loading, error, reload } = useApi('/admin/faqs');
  const [editing, setEditing] = useState(null); // null, 'new' or a faq id
  const [actionError, setActionError] = useState(null);
  const done = (changed) => { setEditing(null); if (changed) reload(); };
  const remove = async (f) => {
    if (!window.confirm(`Delete "${f.question}"?`)) return;
    setActionError(null);
    try { await api.delete(`/admin/faqs/${f.id}`); reload(); } catch (err) { setActionError(errorMessage(err)); }
  };
  return (
    <section aria-labelledby="faq-admin-title" className="mt-16">
      <h2 id="faq-admin-title" className={h2}>FAQ</h2>
      <p className="mt-1 text-mute">Shown on the contact page and used by the chat assistant. Starter answers are marked Sample until you edit them.</p>
      <div className="mt-5 space-y-3">
        {loading && <LoadingBlock label="Loading questions" />}
        {error && <ErrorBlock message={error} onRetry={reload} />}
        {actionError && <ErrorBlock message={actionError} />}
        <ul className="space-y-3 empty:hidden">
          {data?.items.map((f) => (editing === f.id ? (
            <li key={f.id}><FaqForm initial={f} onDone={done} /></li>
          ) : (
            <li key={f.id} className="rounded-tag border border-line p-4">
              <p className="flex flex-wrap items-center gap-2">
                {f.topic && <span className="text-sm text-mute">{f.topic}</span>}
                {f.sample && <span className="rounded-full border border-warn/40 px-2 py-0.5 text-xs font-semibold text-warn">Sample</span>}
              </p>
              <p className="mt-1 font-semibold text-tag">{f.question}</p>
              <p className="mt-1 text-sm text-mute">{f.answer}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className={btn.ghost} onClick={() => setEditing(f.id)}><Pencil className="size-4" aria-hidden="true" />Edit<span className="sr-only">: {f.question}</span></button>
                <button type="button" className={btn.ghost} onClick={() => remove(f)}><Trash2 className="size-4" aria-hidden="true" />Delete<span className="sr-only">: {f.question}</span></button>
              </div>
            </li>
          )))}
        </ul>
        {editing === 'new'
          ? <FaqForm onDone={done} />
          : data && <button type="button" className={btn.tag} onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden="true" />Add a question</button>}
      </div>
    </section>
  );
}

/** Admin: the shop's public details and FAQ. */
export default function AdminStore() {
  const { data, loading, error, reload } = useApi('/admin/store-info');
  return (
    <div>
      <h1 className="font-condensed text-5xl font-extrabold uppercase text-tag">Store</h1>
      <div className="mt-8">
        {loading && <LoadingBlock label="Loading store details" />}
        {error && <ErrorBlock message={error} onRetry={reload} />}
        {data && <DetailsForm key={JSON.stringify(data.info)} info={data.info} onSaved={reload} />}
      </div>
      {data && <QrPh url={data.info.payment?.qrphUrl} onSaved={reload} />}
      <Faqs />
    </div>
  );
}

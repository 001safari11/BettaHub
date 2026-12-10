import { useState } from 'react';
import { Pencil, Star, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, errorMessage, fieldErrors } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { ADDRESS_FIELDS, addressOnly, normalisePhone, PH_MOBILE, validateAddress } from '../lib/address.js';
import { btn, ErrorBlock, Field, LoadingBlock, PasswordField } from './ui.jsx';

const h2 = 'font-condensed text-3xl font-extrabold uppercase text-tag';
const h3 = 'font-condensed text-xl font-extrabold uppercase text-tag';

/** Runs `call` with busy/error/field-error state, the way every form here needs it. */
function useSubmit() {
  const [state, setState] = useState({ busy: false, error: null, fields: {}, done: null });
  const run = async (local, call, done) => {
    if (Object.keys(local).length) { setState({ busy: false, error: null, fields: local, done: null }); return; }
    setState({ busy: true, error: null, fields: {}, done: null });
    try {
      await call();
      setState({ busy: false, error: null, fields: {}, done });
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err), done: null });
    }
  };
  return [state, run];
}

function ProfileForm() {
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState({ fullName: user.fullName, phone: user.phone ?? '' });
  const [state, run] = useSubmit();
  const submit = (e) => {
    e.preventDefault();
    const local = {};
    if (!form.fullName.trim()) local.fullName = 'Enter your full name.';
    if (form.phone.trim() && !PH_MOBILE.test(normalisePhone(form.phone))) local.phone = 'Use a PH mobile number like 0917 123 4567.';
    run(local, async () => {
      const { data } = await api.patch('/account/profile', form);
      updateUser(data.user);
      setForm({ fullName: data.user.fullName, phone: data.user.phone ?? '' });
    }, 'Saved.');
  };
  return (
    <form noValidate onSubmit={submit} className="space-y-4" aria-labelledby="profile-title">
      <h3 id="profile-title" className={h3}>Personal information</h3>
      {state.error && <ErrorBlock message={state.error} />}
      <Field label="Full name" autoComplete="name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} error={state.fields.fullName} />
      <Field label="Mobile number (optional)" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={state.fields.phone} />
      <p className="text-sm text-mute">{user.email
        ? <>Username <span className="font-semibold text-tag">{user.username}</span> and email <span className="font-semibold text-tag">{user.email}</span> are your login names and can't be changed here.</>
        : <>You log in with Facebook as <span className="font-semibold text-tag">{user.username}</span>. Order updates show here and in your orders, not by email.</>}</p>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : 'Save details'}</button>
        {state.done && <p role="status" className="text-sm text-glass">{state.done}</p>}
      </div>
    </form>
  );
}

function PasswordForm() {
  const empty = { currentPassword: '', newPassword: '', confirm: '' };
  const [form, setForm] = useState(empty);
  const [state, run] = useSubmit();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    const local = {};
    if (!form.currentPassword) local.currentPassword = 'Enter your current password.';
    if (form.newPassword.length < 8) local.newPassword = 'Use at least 8 characters.';
    if (form.confirm !== form.newPassword) local.confirm = 'The passwords do not match.';
    run(local, async () => {
      await api.post('/auth/password/change', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm(empty);
    }, 'Password changed. You were logged out everywhere else.');
  };
  return (
    <form noValidate onSubmit={submit} className="space-y-4" aria-labelledby="password-title">
      <h3 id="password-title" className={h3}>Change password</h3>
      {state.error && <ErrorBlock message={state.error} />}
      <PasswordField label="Current password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} error={state.fields.currentPassword} />
      <PasswordField label="New password" autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} error={state.fields.newPassword} hint="At least 8 characters." />
      <PasswordField label="Confirm new password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={state.fields.confirm} />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Changing…' : 'Change password'}</button>
        {state.done && <p role="status" className="text-sm text-glass">{state.done}</p>}
      </div>
    </form>
  );
}

function AddressForm({ initial, onSaved, onCancel }) {
  const { user } = useAuth();
  const [form, setForm] = useState(() => initial
    ? { label: initial.label, ...addressOnly(initial) }
    : { label: '', ...addressOnly({ fullName: user.fullName, phone: user.phone ?? '' }) });
  const [state, run] = useSubmit();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    const local = validateAddress(form);
    if (!form.label.trim()) local.label = 'Name this address, like Home.';
    run(local, async () => {
      if (initial) await api.patch(`/account/addresses/${initial.id}`, form);
      else await api.post('/account/addresses', form);
      onSaved();
    });
  };
  return (
    <form noValidate onSubmit={submit} className="grid gap-4 rounded-tag border border-line p-5 sm:grid-cols-2">
      <p className={`${h3} sm:col-span-2`}>{initial ? `Edit ${initial.label}` : 'New address'}</p>
      {state.error && <div className="sm:col-span-2"><ErrorBlock message={state.error} /></div>}
      <Field label="Label" value={form.label} onChange={set('label')} error={state.fields.label} hint="Like Home or Office." className="sm:col-span-2" maxLength={30} />
      {ADDRESS_FIELDS.map(([key, label, ac]) => (
        <Field key={key} label={label} autoComplete={ac} value={form[key]} onChange={set(key)} error={state.fields[key]}
          className={key === 'line1' ? 'sm:col-span-2' : ''} inputMode={key === 'postalCode' ? 'numeric' : key === 'phone' ? 'tel' : undefined} />
      ))}
      <div className="flex gap-3 sm:col-span-2">
        <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : 'Save address'}</button>
        <button type="button" onClick={onCancel} className={btn.ghost}>Cancel</button>
      </div>
    </form>
  );
}

function Addresses() {
  const { data, loading, error, reload } = useApi('/account/addresses');
  const [editing, setEditing] = useState(null); // null, 'new' or an address
  const [actionError, setActionError] = useState(null);
  const act = async (call) => {
    setActionError(null);
    try { await call(); reload(); } catch (err) { setActionError(errorMessage(err)); }
  };
  const items = data?.items ?? [];
  return (
    <section aria-labelledby="addresses-title">
      <h3 id="addresses-title" className={h3}>Saved delivery addresses</h3>
      <p className="mt-1 text-sm text-mute">Up to 5. Your default fills in at checkout.</p>
      <div className="mt-4 space-y-3">
        {loading && <LoadingBlock label="Loading addresses" />}
        {error && <ErrorBlock message={error} onRetry={reload} />}
        {actionError && <ErrorBlock message={actionError} />}
        {data && items.length === 0 && editing !== 'new' && <p className="text-mute">No saved addresses yet.</p>}
        <ul className="space-y-3 empty:hidden">
          {items.map((a) => (editing?.id === a.id ? (
            <li key={a.id}><AddressForm initial={a} onSaved={() => { setEditing(null); reload(); }} onCancel={() => setEditing(null)} /></li>
          ) : (
            <li key={a.id} className="rounded-tag border border-line p-4">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-tag">{a.label}</span>
                {a.isDefault && <span className="rounded-full border border-glass/40 px-2 py-0.5 text-xs font-semibold text-glass">Default</span>}
              </p>
              <p className="mt-1 text-sm text-mute">{a.fullName} · <span className="tabular">{a.phone}</span></p>
              <p className="text-sm text-mute">{a.line1}, {a.city}, {a.province} <span className="tabular">{a.postalCode}</span></p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btn.ghost} onClick={() => setEditing(a)}><Pencil className="size-4" aria-hidden="true" />Edit<span className="sr-only"> {a.label}</span></button>
                {!a.isDefault && (
                  <button type="button" className={btn.ghost} onClick={() => act(() => api.patch(`/account/addresses/${a.id}`, { isDefault: true }))}>
                    <Star className="size-4" aria-hidden="true" />Make default<span className="sr-only"> {a.label}</span>
                  </button>
                )}
                <button type="button" className={btn.ghost} onClick={() => window.confirm(`Delete ${a.label}?`) && act(() => api.delete(`/account/addresses/${a.id}`))}>
                  <Trash2 className="size-4" aria-hidden="true" />Delete<span className="sr-only"> {a.label}</span>
                </button>
              </div>
            </li>
          )))}
        </ul>
        {editing === 'new'
          ? <AddressForm onSaved={() => { setEditing(null); reload(); }} onCancel={() => setEditing(null)} />
          : data && items.length < 5 && <button type="button" className={btn.tag} onClick={() => setEditing('new')}>Add an address</button>}
      </div>
    </section>
  );
}

/** "Your details" on the account page: profile, password and saved addresses. */
export default function AccountDetails() {
  return (
    <section className="mt-14" aria-labelledby="details-title">
      <h2 id="details-title" className={h2}>Your details</h2>
      <div className="mt-6 grid gap-12 lg:grid-cols-2">
        <div className="space-y-12">
          <ProfileForm />
          <PasswordForm />
        </div>
        <Addresses />
      </div>
    </section>
  );
}

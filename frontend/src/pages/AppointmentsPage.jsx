import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarCheck, MessageCircleQuestion, Package } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, errorMessage, fieldErrors } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { APPOINTMENT_STATUS, shopDateLong, shopTime } from '../lib/format.js';
import SlotPicker from '../components/SlotPicker.jsx';
import { btn, EmptyBlock, ErrorBlock, Field, LoadingBlock, PageTitle } from '../components/ui.jsx';

const TYPE_ICON = { pickup: Package, consultation: MessageCircleQuestion };

function StatusPill({ status }) {
  const tone = { approved: 'text-ok border-ok/40', completed: 'text-glass border-glass/40', rejected: 'text-bid-text border-bid/40', cancelled: 'text-mute border-line' }[status] ?? 'text-warn border-warn/40';
  return <span className={`rounded-full border px-2.5 py-0.5 text-sm font-semibold ${tone}`}>{APPOINTMENT_STATUS[status]}</span>;
}

function Booking({ settings, onBooked }) {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [type, setType] = useState(params.get('type') === 'pickup' ? 'pickup' : 'consultation');
  const [startsAt, setStartsAt] = useState(null);
  const [orderNumber, setOrderNumber] = useState(params.get('order') ?? '');
  const [notes, setNotes] = useState('');
  const [state, setState] = useState({ busy: false, error: null, fields: {}, done: null });
  const [clientRequestId, setClientRequestId] = useState(() => crypto.randomUUID());
  const orders = useApi(user?.role === 'customer' ? '/account/orders' : null);
  const pickupable = orders.data?.items.filter((o) => o.paymentStatus === 'paid' && o.status === 'processing') ?? [];

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {}, done: null });
    try {
      const { data } = await api.post('/appointments', { type, startsAt, orderNumber: type === 'pickup' ? orderNumber : undefined, notes, clientRequestId });
      setState({ busy: false, error: null, fields: {}, done: data.appointment });
      setStartsAt(null); setNotes(''); setClientRequestId(crypto.randomUUID());
      onBooked();
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err), done: null });
      if (err?.response?.data?.error?.code === 'SLOT_FULL') setStartsAt(null);
    }
  };

  if (state.done) {
    const a = state.done;
    return (
      <div role="status" className="rounded-2xl border border-[#d6b26e]/35 bg-gradient-to-br from-[#d6b26e]/12 via-shelf-2/80 to-shelf-2/80 p-6 text-tag backdrop-blur">
        <p className="flex items-center gap-2 font-condensed text-xl font-extrabold uppercase sm:text-2xl"><CalendarCheck className="size-6 text-[#d6b26e]" aria-hidden="true" />Request sent · {a.number}</p>
        <p className="mt-2 text-base sm:text-lg">{a.label} on <strong>{shopDateLong(a.startsAt)}</strong> at <strong>{shopTime(a.startsAt)}</strong>.</p>
        <p className="mt-1 text-mute">We'll confirm it soon. You'll see the status below.</p>
        <button type="button" className="mt-4 font-semibold text-[#d6b26e] underline" onClick={() => setState({ ...state, done: null })}>Book another</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5 sm:space-y-7">
      <fieldset>
        <legend className="mb-2 font-condensed text-base font-extrabold uppercase text-tag sm:mb-3 sm:text-xl">What for?</legend>
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {Object.entries(settings.types).map(([key, t]) => {
            const Icon = TYPE_ICON[key];
            return (
              <label key={key} className="flex cursor-pointer gap-2 rounded-xl border border-line p-2.5 has-[:checked]:shadow-[0_0_24px_-10px_rgb(214_178_110/0.6)] sm:gap-3 sm:rounded-2xl sm:p-4 has-[:checked]:border-gold/60 has-[:checked]:bg-gold/10">
                <input type="radio" name="type" value={key} checked={type === key} onChange={() => { setType(key); setStartsAt(null); }} className="mt-0.5 size-3.5 shrink-0 accent-[#d6b26e] sm:mt-1 sm:size-4" />
                <span>
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight text-tag sm:gap-2 sm:text-base sm:font-bold"><Icon className="size-3.5 shrink-0 sm:size-4" aria-hidden="true" />{t.label}</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-mute sm:text-sm"><span className="hidden sm:inline">{t.description} </span>{t.durationMinutes} minutes</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {type === 'pickup' && user && (
        <div>
          <label htmlFor="pickup-order" className="mb-1.5 block text-sm font-semibold text-tag">Order to pick up</label>
          {pickupable.length === 0 && !orders.loading ? (
            <p className="text-mute">You have no paid orders waiting to ship. Pickup is for orders that are paid and being prepared.</p>
          ) : (
            <select id="pickup-order" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} aria-invalid={Boolean(state.fields.orderNumber)}
              className="w-full rounded-tag border border-line bg-shelf px-3 py-2.5 text-tag sm:w-72">
              <option value="">Choose an order</option>
              {pickupable.map((o) => <option key={o.id} value={o.number}>{o.number} · {o.items.map((i) => i.name).join(', ')}</option>)}
            </select>
          )}
          {state.fields.orderNumber && <p className="mt-1.5 text-sm text-bid-text">{state.fields.orderNumber}</p>}
        </div>
      )}

      <SlotPicker key={type} type={type} value={startsAt} onChange={setStartsAt} />

      {type === 'consultation' && (
        <Field as="textarea" rows={3} label="What would you like to talk about? (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500}
          placeholder="Tank size, symptoms, the fish you have…" />
      )}

      {state.error && <ErrorBlock message={state.error} />}
      {user?.role === 'customer' ? (
        <button type="submit" disabled={!startsAt || state.busy || (type === 'pickup' && !orderNumber)} className={btn.tag}>
          {state.busy ? 'Sending…' : startsAt ? `Request ${shopTime(startsAt)}, ${shopDateLong(startsAt)}` : 'Choose a time'}
        </button>
      ) : (
        <Link to="/login" state={{ from: '/appointments' }} className={btn.tag}>Log in to book</Link>
      )}
      {/* Bookings open sooner than the change cutoff, so a near time can't be changed once booked: say so before they request it. */}
      <p className="text-sm text-mute">
        {startsAt && (new Date(startsAt) - Date.now()) / 3_600_000 < settings.changeCutoffHours
          ? `This time is less than ${settings.changeCutoffHours} hours away, so it can't be cancelled or rescheduled online once booked. Message us if your plans change.`
          : `You can cancel or reschedule up to ${settings.changeCutoffHours} hours before.`}
      </p>
    </form>
  );
}

function MyAppointment({ a, settings, onChange }) {
  const [mode, setMode] = useState(null);
  const [startsAt, setStartsAt] = useState(null);
  const [state, setState] = useState({ busy: false, error: null });
  const changeable = ['pending', 'approved'].includes(a.status) && (new Date(a.startsAt) - Date.now()) / 3_600_000 >= settings.changeCutoffHours;

  const run = async (path, body) => {
    setState({ busy: true, error: null });
    try { await api.post(path, body); setMode(null); setState({ busy: false, error: null }); onChange(); }
    catch (err) { setState({ busy: false, error: errorMessage(err) }); }
  };

  return (
    <li className="rounded-tag border border-line p-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-condensed text-xl font-extrabold text-tag tabular sm:text-2xl">{a.number}</p>
        <StatusPill status={a.status} />
        <p className="text-mute">{a.label}{a.orderNumber && ` · ${a.orderNumber}`}</p>
      </div>
      <p className="mt-2 text-base text-tag sm:text-lg">{shopDateLong(a.startsAt)}, {shopTime(a.startsAt)}–{shopTime(a.endsAt)}</p>
      {a.adminNote && <p className="mt-1 text-sm text-glass">Note from the shop: {a.adminNote}</p>}
      {state.error && <div className="mt-3"><ErrorBlock message={state.error} /></div>}
      {changeable && !mode && (
        <div className="mt-3 flex gap-3">
          <button type="button" className={btn.ghost} onClick={() => setMode('reschedule')}>Reschedule</button>
          <button type="button" className={btn.ghost} onClick={() => setMode('cancel')}>Cancel</button>
        </div>
      )}
      {mode === 'cancel' && (
        <div className="mt-3 rounded-tag border border-line p-4">
          <p className="font-semibold text-tag">Cancel {a.number}? The time goes back to other customers.</p>
          <div className="mt-3 flex gap-3">
            <button type="button" className={btn.tag} disabled={state.busy} onClick={() => run(`/account/appointments/${a.number}/cancel`)}>Yes, cancel</button>
            <button type="button" className={btn.ghost} onClick={() => setMode(null)}>Keep it</button>
          </div>
        </div>
      )}
      {mode === 'reschedule' && (
        <div className="mt-4 space-y-4 border-t border-line pt-4">
          <SlotPicker type={a.type} value={startsAt} onChange={setStartsAt} />
          <p className="text-sm text-mute">A new time needs confirming again.</p>
          <div className="flex gap-3">
            <button type="button" className={btn.tag} disabled={!startsAt || state.busy} onClick={() => run(`/account/appointments/${a.number}/reschedule`, { startsAt })}>Move to {startsAt ? shopTime(startsAt) : '…'}</button>
            <button type="button" className={btn.ghost} onClick={() => setMode(null)}>Back</button>
          </div>
        </div>
      )}
      {['pending', 'approved'].includes(a.status) && !changeable && <p className="mt-3 text-sm text-mute">Too close to change online. Contact us if you can't make it.</p>}
    </li>
  );
}

export default function AppointmentsPage() {
  const { user } = useAuth();
  const settings = useApi('/appointments/settings');
  const mine = useApi(user?.role === 'customer' ? '/account/appointments' : null);

  if (settings.loading) return <LoadingBlock label="Loading the schedule" />;
  if (settings.error) return <div className="mx-auto max-w-3xl px-4 py-20"><ErrorBlock message={settings.error} onRetry={settings.reload} /></div>;

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <PageTitle sub="Pick up a paid order at the shop, or talk to us about tank setup, illness or breeding.">Book a visit</PageTitle>
      <Booking settings={settings.data} onBooked={mine.reload} />
      {user?.role === 'customer' && (
        <section className="mt-16" aria-labelledby="mine-title">
          <h2 id="mine-title" className="font-condensed text-2xl sm:text-3xl font-extrabold uppercase text-tag">Your appointments</h2>
          <div className="mt-5">
            {mine.loading && <LoadingBlock />}
            {mine.error && <ErrorBlock message={mine.error} onRetry={mine.reload} />}
            {mine.data?.items.length === 0 && <EmptyBlock title="No appointments yet" />}
            <ul className="space-y-4">
              {mine.data?.items.map((a) => <MyAppointment key={`${a.id}-${a.status}-${a.startsAt}`} a={a} settings={settings.data} onChange={mine.reload} />)}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}

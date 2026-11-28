import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Plus, X } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { btn, ErrorBlock, LoadingBlock } from '../../components/ui.jsx';

const DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
const input = 'rounded-tag border border-line bg-shelf px-2.5 py-2 text-tag tabular focus:outline-none focus-visible:border-glass';

function Num({ label, value, onChange, error, suffix }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-mute">{label}</span>
      <span className="flex items-center gap-2">
        <input type="number" value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} className={`${input} w-24`} aria-invalid={Boolean(error)} />
        {suffix && <span className="text-sm text-mute">{suffix}</span>}
      </span>
      {error && <span className="mt-1 block text-sm text-bid-text">{error}</span>}
    </label>
  );
}

function Editor({ initial }) {
  const [s, setS] = useState(initial);
  const [newDate, setNewDate] = useState('');
  const [state, setState] = useState({ busy: false, error: null, fields: {}, saved: false });
  const f = state.fields;

  const setType = (t, k, v) => setS({ ...s, types: { ...s.types, [t]: { ...s.types[t], [k]: v } } });
  const setRange = (day, i, k, v) => setS({ ...s, weeklyHours: { ...s.weeklyHours, [day]: s.weeklyHours[day].map((r, j) => (j === i ? { ...r, [k]: v } : r)) } });

  const save = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {}, saved: false });
    try {
      const body = {
        types: Object.fromEntries(Object.entries(s.types).map(([k, t]) => [k, { durationMinutes: t.durationMinutes, capacity: t.capacity }])),
        weeklyHours: s.weeklyHours, closedDates: s.closedDates,
        minNoticeHours: s.minNoticeHours, changeCutoffHours: s.changeCutoffHours, bookingWindowDays: s.bookingWindowDays,
      };
      const { data } = await api.put('/admin/appointment-settings', body);
      setS(data.settings);
      setState({ busy: false, error: null, fields: {}, saved: true });
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err), saved: false });
    }
  };

  return (
    <form onSubmit={save} noValidate className="space-y-10">
      <section aria-labelledby="types-h">
        <h2 id="types-h" className="mb-4 font-condensed text-2xl font-extrabold uppercase text-tag">Appointment types</h2>
        <div className="grid gap-6 sm:grid-cols-2">
          {Object.entries(s.types).map(([k, t]) => (
            <fieldset key={k} className="rounded-tag border border-line p-4">
              <legend className="px-1 font-semibold text-tag">{t.label}</legend>
              <div className="flex gap-6">
                <Num label="Length" value={t.durationMinutes} onChange={(v) => setType(k, 'durationMinutes', v)} error={f[`types.${k}.durationMinutes`]} suffix="min" />
                <Num label="Bookings per slot" value={t.capacity} onChange={(v) => setType(k, 'capacity', v)} error={f[`types.${k}.capacity`]} />
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      <section aria-labelledby="hours-h">
        <h2 id="hours-h" className="mb-4 font-condensed text-2xl font-extrabold uppercase text-tag">Opening hours (Manila)</h2>
        <ul className="divide-y divide-line border-y border-line">
          {DAYS.map(([day, name]) => (
            <li key={day} className="flex flex-wrap items-center gap-3 py-3">
              <span className="w-28 font-semibold text-tag">{name}</span>
              {s.weeklyHours[day].length === 0 && <span className="text-mute">Closed</span>}
              {s.weeklyHours[day].map((r, i) => (
                <span key={i} className="flex items-center gap-1.5">
                  <input aria-label={`${name} opens`} type="time" value={r.start} onChange={(e) => setRange(day, i, 'start', e.target.value)} className={input} />
                  <span className="text-mute">to</span>
                  <input aria-label={`${name} closes`} type="time" value={r.end} onChange={(e) => setRange(day, i, 'end', e.target.value)} className={input} />
                  <button type="button" aria-label={`Remove ${name} hours ${r.start} to ${r.end}`} className="p-1 text-mute hover:text-tag"
                    onClick={() => setS({ ...s, weeklyHours: { ...s.weeklyHours, [day]: s.weeklyHours[day].filter((_, j) => j !== i) } })}><X className="size-4" aria-hidden="true" /></button>
                </span>
              ))}
              {s.weeklyHours[day].length < 4 && (
                <button type="button" className="inline-flex items-center gap-1 text-sm text-mute underline hover:text-tag"
                  onClick={() => setS({ ...s, weeklyHours: { ...s.weeklyHours, [day]: [...s.weeklyHours[day], { start: '10:00', end: '18:00' }] } })}>
                  <Plus className="size-3.5" aria-hidden="true" />{s.weeklyHours[day].length ? 'Add hours' : 'Open this day'}
                </button>
              )}
              {Object.entries(f).filter(([k]) => k.startsWith(`weeklyHours.${day}`)).map(([k, v]) => <span key={k} className="w-full text-sm text-bid-text">{v}</span>)}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="closed-h">
        <h2 id="closed-h" className="mb-4 font-condensed text-2xl font-extrabold uppercase text-tag">Closed dates</h2>
        <ul className="flex flex-wrap gap-2">
          {s.closedDates.map((d) => (
            <li key={d} className="flex items-center gap-1 rounded-full border border-line py-1 pl-3 pr-1 text-sm text-tag tabular">
              {d}
              <button type="button" aria-label={`Reopen ${d}`} className="p-1 text-mute hover:text-tag" onClick={() => setS({ ...s, closedDates: s.closedDates.filter((x) => x !== d) })}><X className="size-3.5" aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center gap-2">
          <input type="date" aria-label="Date to close" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={input} />
          <button type="button" className={btn.ghost} disabled={!newDate} onClick={() => { setS({ ...s, closedDates: [...new Set([...s.closedDates, newDate])].sort() }); setNewDate(''); }}>Close this date</button>
        </div>
      </section>

      <section aria-labelledby="rules-h">
        <h2 id="rules-h" className="mb-4 font-condensed text-2xl font-extrabold uppercase text-tag">Booking rules</h2>
        <div className="flex flex-wrap gap-8">
          <Num label="Minimum notice" value={s.minNoticeHours} onChange={(v) => setS({ ...s, minNoticeHours: v })} error={f.minNoticeHours} suffix="hours" />
          <Num label="Customers can change until" value={s.changeCutoffHours} onChange={(v) => setS({ ...s, changeCutoffHours: v })} error={f.changeCutoffHours} suffix="hours before" />
          <Num label="Bookable ahead" value={s.bookingWindowDays} onChange={(v) => setS({ ...s, bookingWindowDays: v })} error={f.bookingWindowDays} suffix="days" />
        </div>
      </section>

      {state.error && <ErrorBlock message={state.error} />}
      {state.saved && <p role="status" className="font-semibold text-ok">Saved. Existing appointments keep their times.</p>}
      <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : 'Save schedule'}</button>
    </form>
  );
}

export default function AdminScheduleSettings() {
  const { data, loading, error, reload } = useApi('/admin/appointment-settings');
  return (
    <div>
      <Link to="/admin/appointments" className="inline-flex items-center gap-1 text-mute hover:text-tag"><ChevronLeft className="size-4" aria-hidden="true" />Appointments</Link>
      <h1 className="mb-8 mt-4 font-condensed text-5xl font-extrabold uppercase text-tag">Hours & capacity</h1>
      {loading && <LoadingBlock />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && <Editor initial={data.settings} />}
    </div>
  );
}

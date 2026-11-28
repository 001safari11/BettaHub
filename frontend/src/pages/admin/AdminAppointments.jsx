import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Settings } from 'lucide-react';
import { api, errorMessage } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { APPOINTMENT_STATUS, shopDateLong, shopTime } from '../../lib/format.js';
import { btn, EmptyBlock, ErrorBlock, LoadingBlock } from '../../components/ui.jsx';
import { SearchBox, Select, useListParams } from '../../components/admin.jsx';

const NEXT = { pending: ['approved', 'rejected', 'cancelled'], approved: ['completed', 'cancelled'] };
const LABEL = { approved: 'Approve', rejected: 'Decline', cancelled: 'Cancel', completed: 'Mark completed' };
const TONE = { approved: 'text-ok border-ok/40', completed: 'text-glass border-glass/40', rejected: 'text-bid-text border-bid/40', cancelled: 'text-mute border-line', pending: 'text-warn border-warn/40' };

function Row({ a, onChange }) {
  const [action, setAction] = useState(null);
  const [note, setNote] = useState('');
  const [state, setState] = useState({ busy: false, error: null });
  const started = new Date(a.startsAt) <= new Date();

  const submit = async () => {
    setState({ busy: true, error: null });
    try {
      await api.patch(`/admin/appointments/${a.number}/status`, { status: action, note: note || undefined });
      setAction(null); setNote(''); setState({ busy: false, error: null }); onChange();
    } catch (err) {
      setState({ busy: false, error: errorMessage(err) });
    }
  };

  return (
    <li className="rounded-tag border border-line p-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-condensed text-2xl font-extrabold text-tag tabular">{a.number}</p>
        <span className={`rounded-full border px-2.5 py-0.5 text-sm font-semibold ${TONE[a.status]}`}>{APPOINTMENT_STATUS[a.status]}</span>
        <p className="font-semibold text-tag">{a.label}</p>
        {a.orderNumber && <Link to={`/admin/orders/${a.orderNumber}`} className="text-sm text-mute underline">{a.orderNumber}</Link>}
      </div>
      <p className="mt-2 text-lg text-tag">{shopDateLong(a.startsAt)}, {shopTime(a.startsAt)}–{shopTime(a.endsAt)}</p>
      <p className="text-mute">{a.customer?.fullName} · {a.customer?.email}</p>
      {a.notes && <p className="mt-2 text-glass">“{a.notes}”</p>}
      {a.adminNote && <p className="mt-1 text-sm text-mute">Shop note: {a.adminNote}</p>}

      {NEXT[a.status] && !action && (
        <div className="mt-4 flex flex-wrap gap-2">
          {NEXT[a.status].map((s) => (
            <button key={s} type="button" className={s === 'approved' ? btn.tag : btn.ghost}
              disabled={s === 'completed' && !started} title={s === 'completed' && !started ? 'Available once the appointment starts' : undefined}
              onClick={() => setAction(s)}>{LABEL[s]}</button>
          ))}
        </div>
      )}
      {action && (
        <div className="mt-4 space-y-3 rounded-tag border border-line p-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-tag">{action === 'rejected' ? 'Reason the customer will see (required)' : 'Note for the customer (optional)'}</span>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
              className="w-full rounded-tag border border-line bg-shelf px-3 py-2 text-tag focus:outline-none focus-visible:border-glass" />
          </label>
          {state.error && <ErrorBlock message={state.error} />}
          <div className="flex gap-3">
            <button type="button" className={btn.tag} disabled={state.busy || (action === 'rejected' && !note.trim())} onClick={submit}>{state.busy ? 'Saving…' : `Confirm: ${LABEL[action]}`}</button>
            <button type="button" className={btn.ghost} onClick={() => { setAction(null); setState({ busy: false, error: null }); }}>Back</button>
          </div>
        </div>
      )}
    </li>
  );
}

export default function AdminAppointments() {
  const { get, set, query } = useListParams();
  const { data, loading, error, reload } = useApi('/admin/appointments', { status: 'pending', ...query, ...(query.status === 'all' && { status: undefined }) });
  const status = get('status') || 'pending';

  return (
    <div>
      <h1 className="sr-only">Appointments</h1>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchBox label="Search number, customer or order" value={get('search')} onSearch={(v) => set('search', v)} />
        <Select label="Status" value={status} onChange={(v) => set('status', v)} options={[['pending', 'Awaiting confirmation'], ['approved', 'Confirmed'], ['completed', 'Completed'], ['rejected', 'Declined'], ['cancelled', 'Cancelled'], ['all', 'All']]} />
        <Select label="Type" value={get('type')} onChange={(v) => set('type', v)} options={[['', 'All'], ['pickup', 'Order pickup'], ['consultation', 'Care consultation']]} />
        <Link to="/admin/appointments/settings" className={btn.ghost}><Settings className="size-4" aria-hidden="true" />Hours & capacity</Link>
      </div>
      {loading && !data && <LoadingBlock label="Loading appointments" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyBlock title="Nothing here">No appointments with this status.</EmptyBlock>}
      <ul className="space-y-4">
        {data?.items.map((a) => <Row key={`${a.id}-${a.status}`} a={a} onChange={reload} />)}
      </ul>
    </div>
  );
}

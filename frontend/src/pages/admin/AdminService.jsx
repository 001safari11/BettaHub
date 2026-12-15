import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Mail, Search, Star } from 'lucide-react';
import { ChatThread } from '../../components/ChatThread.jsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { dateShort, peso, REFUND_REASON, REFUND_STATUS } from '../../lib/format.js';
import { btn, EmptyBlock, ErrorBlock, Field, LoadingBlock } from '../../components/ui.jsx';
import { Select, useListParams } from '../../components/admin.jsx';

const pill = (tone, text) => <span className={`rounded-full border px-2.5 py-0.5 text-sm font-semibold ${tone}`}>{text}</span>;
const REFUND_TONE = { pending: 'text-warn border-warn/40', approved: 'text-glass border-glass/40', refunded: 'text-ok border-ok/40', rejected: 'text-mute border-line' };

function RefundCard({ r, onChange }) {
  const [action, setAction] = useState(null);
  const [form, setForm] = useState({ amount: String(r.approvedAmount ?? r.requestedAmount), note: '', reference: '' });
  const [state, setState] = useState({ busy: false, error: null, fields: {} });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {} });
    try {
      await api.patch(`/admin/refunds/${r.number}`, {
        status: action,
        amount: action === 'approved' ? Number(form.amount) : undefined,
        note: form.note || undefined,
        reference: action === 'refunded' ? form.reference : undefined,
      });
      setAction(null); setState({ busy: false, error: null, fields: {} }); onChange();
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err) });
    }
  };
  const actions = { pending: [['approved', 'Approve'], ['rejected', 'Reject']], approved: [['refunded', 'Mark refund sent'], ['rejected', 'Reject']] }[r.status] ?? [];

  return (
    <li className="rounded-tag border border-line p-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-condensed text-2xl font-extrabold text-tag tabular">{r.number}</p>
        {pill(REFUND_TONE[r.status], REFUND_STATUS[r.status])}
        <Link to={`/admin/orders/${r.orderNumber}`} className="text-mute underline tabular">{r.orderNumber}</Link>
        <p className="ml-auto text-mute">{dateShort(r.createdAt)}</p>
      </div>
      <p className="mt-2 text-mute">{r.customer?.fullName} · {r.customer?.email}</p>
      <p className="mt-2 font-semibold text-tag">{REFUND_REASON[r.reason]}</p>
      <p className="mt-1 max-w-prose text-glass">“{r.details}”</p>
      <ul className="mt-2 text-sm text-mute">{r.items.map((i) => <li key={i.productId}>{i.quantity} × {i.name} ({peso(i.unitPrice)})</li>)}</ul>
      <p className="mt-2 text-sm text-mute">Requested <span className="font-semibold text-tag tabular">{peso(r.requestedAmount)}</span> of order total {peso(r.orderTotal)}
        {r.approvedAmount && <> · approved <span className="font-semibold text-tag tabular">{peso(r.approvedAmount)}</span></>}
        {r.reference && <> · ref <span className="tabular">{r.reference}</span></>}</p>
      {r.adminNote && <p className="mt-1 text-sm text-mute">Note to customer: {r.adminNote}</p>}

      {!action && actions.length > 0 && (
        <div className="mt-4 flex gap-2">{actions.map(([s, l]) => <button key={s} type="button" className={s === 'rejected' ? btn.ghost : btn.tag} onClick={() => setAction(s)}>{l}</button>)}</div>
      )}
      {action && (
        <form onSubmit={submit} noValidate className="mt-4 space-y-3 rounded-tag border border-line p-4">
          {action === 'approved' && <Field label="Amount to refund (₱)" inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} error={state.fields.amount} />}
          {action === 'refunded' && <Field label="Refund reference from Xendit" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} error={state.fields.reference} hint="Send the refund in the Xendit Dashboard first, then paste its reference here." />}
          <Field as="textarea" rows={2} label={action === 'rejected' ? 'Reason the customer will see (required)' : 'Note for the customer (optional)'} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} error={state.fields.note} />
          {state.error && !Object.keys(state.fields).length && <ErrorBlock message={state.error} />}
          <div className="flex gap-3">
            <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : 'Confirm'}</button>
            <button type="button" className={btn.ghost} onClick={() => setAction(null)}>Back</button>
          </div>
        </form>
      )}
    </li>
  );
}

export function AdminRefunds() {
  const { get, set } = useListParams();
  const status = get('status') || 'pending';
  const { data, loading, error, reload } = useApi('/admin/refunds', { status: status === 'all' ? undefined : status });
  return (
    <div>
      <h1 className="sr-only">Refunds</h1>
      <div className="mb-5 flex flex-wrap gap-3">
        <Select label="Status" value={status} onChange={(v) => set('status', v)} options={[['pending', 'Under review'], ['approved', 'Approved, to send'], ['refunded', 'Refunded'], ['rejected', 'Rejected'], ['all', 'All']]} />
      </div>
      <p className="mb-4 text-sm text-mute">Refunds are sent in the Xendit Dashboard. Approve here, send it there, then mark it sent with the reference.</p>
      {loading && !data && <LoadingBlock label="Loading refunds" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyBlock title="No refund requests here" />}
      <ul className="space-y-4">{data?.items.map((r) => <RefundCard key={`${r.id}-${r.status}`} r={r} onChange={reload} />)}</ul>
    </div>
  );
}

function ReviewRow({ r, onChange }) {
  const [hiding, setHiding] = useState(false);
  const [note, setNote] = useState('');
  const [state, setState] = useState({ busy: false, error: null });
  const save = async (status) => {
    setState({ busy: true, error: null });
    try { await api.patch(`/admin/reviews/${r.id}`, { status, note: note || undefined }); setHiding(false); setState({ busy: false, error: null }); onChange(); }
    catch (err) { setState({ busy: false, error: errorMessage(err) }); }
  };
  return (
    <li className="rounded-tag border border-line p-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-semibold text-tag">{r.productName}</p>
        <span className="inline-flex" role="img" aria-label={`${r.rating} out of 5`}>{Array.from({ length: 5 }, (_, i) => <Star key={i} aria-hidden="true" className={`size-4 ${i < r.rating ? 'fill-warn text-warn' : 'text-line'}`} />)}</span>
        {r.status === 'hidden' ? pill('text-mute border-line', 'Hidden') : pill('text-ok border-ok/40', 'Visible')}
        {r.sample && pill('text-warn border-warn/40', 'Sample')}
        <p className="ml-auto text-sm text-mute">{r.authorName} · {dateShort(r.createdAt)}</p>
      </div>
      <p className="mt-2 max-w-prose text-glass">{r.body}</p>
      {r.moderationNote && <p className="mt-1 text-sm text-mute">Hidden because: {r.moderationNote}</p>}
      {state.error && <div className="mt-3"><ErrorBlock message={state.error} /></div>}
      {r.status === 'approved' && !hiding && <button type="button" className={`${btn.ghost} mt-3`} onClick={() => setHiding(true)}>Hide</button>}
      {r.status === 'hidden' && <button type="button" className={`${btn.ghost} mt-3`} disabled={state.busy} onClick={() => save('approved')}>Show again</button>}
      {hiding && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Field className="min-w-60 flex-1" label="Why? (internal)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="button" className={btn.tag} disabled={state.busy} onClick={() => save('hidden')}>Hide review</button>
          <button type="button" className={btn.ghost} onClick={() => setHiding(false)}>Back</button>
        </div>
      )}
    </li>
  );
}

export function AdminReviews() {
  const { get, set } = useListParams();
  const { data, loading, error, reload } = useApi('/admin/reviews', { status: get('status') || undefined });
  return (
    <div>
      <h1 className="sr-only">Reviews</h1>
      <div className="mb-5"><Select label="Show" value={get('status')} onChange={(v) => set('status', v)} options={[['', 'All'], ['approved', 'Visible'], ['hidden', 'Hidden']]} /></div>
      <p className="mb-4 text-sm text-mute">New reviews from verified buyers go live at once. Hide spam, personal details or abuse.</p>
      {loading && !data && <LoadingBlock label="Loading reviews" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyBlock title="No reviews here" />}
      <ul className="space-y-4">{data?.items.map((r) => <ReviewRow key={`${r.id}-${r.status}`} r={r} onChange={reload} />)}</ul>
    </div>
  );
}

const stars = (n, size = 'size-4') => (
  <span className="inline-flex" role="img" aria-label={`${n} out of 5`}>{Array.from({ length: 5 }, (_, i) => <Star key={i} aria-hidden="true" className={`${size} ${i < n ? 'fill-warn text-warn' : 'text-line'}`} />)}</span>
);

export function AdminRatings() {
  const { get, set } = useListParams();
  const { data, loading, error, reload } = useApi('/admin/ratings', { kind: get('kind') || undefined });
  const [busy, setBusy] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const toggle = async (r) => {
    setBusy(r.id); setSaveError(null);
    try { await api.patch(`/admin/ratings/${r.id}`, { status: r.status === 'approved' ? 'hidden' : 'approved' }); reload(); }
    catch (err) { setSaveError(errorMessage(err)); }
    finally { setBusy(null); }
  };
  return (
    <div>
      <h1 className="sr-only">Ratings</h1>
      {data && (
        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          {[['shop', 'The shop', 'From buyers, once per delivered order'], ['site', 'The website', 'From any visitor, only you see these']].map(([k, title, about]) => (
            <div key={k} className="rounded-tag border border-line p-5">
              <p className="font-semibold text-tag">{title}</p>
              {data.summary[k].count
                ? <p className="mt-1 flex items-center gap-2 text-mute">{stars(Math.round(data.summary[k].average), 'size-5')}<span className="tabular">{data.summary[k].average} · {data.summary[k].count} {data.summary[k].count === 1 ? 'rating' : 'ratings'}</span></p>
                : <p className="mt-1 text-mute">No ratings yet</p>}
              <p className="mt-1 text-sm text-mute">{about}</p>
            </div>
          ))}
        </div>
      )}
      <div className="mb-5"><Select label="Show" value={get('kind')} onChange={(v) => set('kind', v)} options={[['', 'All'], ['shop', 'Shop'], ['site', 'Website']]} /></div>
      <p className="mb-4 text-sm text-mute">Good shop ratings with a comment can show on the home page. Hide spam, personal details or abuse. Hidden ratings don't count in the average.</p>
      {loading && !data && <LoadingBlock label="Loading ratings" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {saveError && <div className="mb-4"><ErrorBlock message={saveError} /></div>}
      {data?.items.length === 0 && <EmptyBlock title="No ratings here" />}
      <ul className="space-y-4">
        {data?.items.map((r) => (
          <li key={r.id} className="rounded-tag border border-line p-5">
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-semibold text-tag">{r.kind === 'shop' ? 'Shop' : 'Website'}</p>
              {stars(r.rating)}
              {r.status === 'hidden' ? pill('text-mute border-line', 'Hidden') : pill('text-ok border-ok/40', 'Visible')}
              {r.orderNumber && <Link to={`/admin/orders/${r.orderNumber}`} className="text-mute underline tabular">{r.orderNumber}</Link>}
              <p className="ml-auto text-sm text-mute">{r.authorName || 'Visitor'} · {dateShort(r.createdAt)}</p>
            </div>
            {r.body ? <p className="mt-2 max-w-prose text-glass">{r.body}</p> : <p className="mt-2 text-sm text-mute">No comment</p>}
            <button type="button" className={`${btn.ghost} mt-3`} disabled={busy === r.id} onClick={() => toggle(r)}>{r.status === 'approved' ? 'Hide' : 'Show again'}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const ago = (iso) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return new Date(iso).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
};
const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const glassPanel = 'rounded-3xl border border-gold/25 bg-gradient-to-b from-shelf-2/90 to-shelf/80 shadow-[0_0_48px_-16px_rgb(214_178_110/0.35)]';

/** Saves every conversation, photos and videos included, as one file the owner keeps. */
function ChatBackupButton() {
  const [state, setState] = useState({ busy: false, error: null });
  const save = async () => {
    setState({ busy: true, error: null });
    try {
      const res = await api.get('/admin/chats/backup', { responseType: 'blob', timeout: 300_000 });
      const name = res.headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1] ?? 'chats-backup.html';
      const url = URL.createObjectURL(res.data);
      Object.assign(document.createElement('a'), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setState({ busy: false, error: null });
    } catch (err) { setState({ busy: false, error: errorMessage(err) }); }
  };
  return (
    <div className="flex flex-col items-end">
      <button type="button" onClick={save} disabled={state.busy} className="inline-flex items-center gap-2 rounded-2xl border border-gold/50 px-3.5 py-2 text-sm font-semibold text-gold hover:bg-gold/10">
        <Download className="size-4" aria-hidden="true" />{state.busy ? 'Saving…' : 'Back up all chats'}
      </button>
      {state.error && <p role="alert" className="mt-1 text-sm text-bid-text">{state.error}</p>}
    </div>
  );
}

/** Customer conversations: the list with search, or one open conversation (?chat=<userId>). */
function AdminChats({ open, onOpen }) {
  const { data, loading, error, reload } = useApi('/admin/chats');
  const [q, setQ] = useState('');
  if (open) {
    const c = data?.items.find((x) => x.userId === open);
    return (
      <section aria-labelledby="chat-title">
        <div className="mb-4 flex items-center gap-3">
          <button type="button" className="inline-flex size-10 items-center justify-center rounded-full border border-line text-tag hover:border-gold/50" onClick={() => { onOpen(''); reload(); }}>
            <ArrowLeft className="size-5" aria-hidden="true" /><span className="sr-only">All chats</span>
          </button>
          <span className="grid size-11 place-items-center rounded-full border-2 border-gold/70 bg-shelf-2 font-bold text-gold">{initials(c?.name ?? 'C')}</span>
          <div className="min-w-0">
            <h2 id="chat-title" className="truncate font-semibold text-tag">{c?.name ?? 'Customer'}</h2>
            {c?.email && <p className="truncate text-sm text-mute">{c.email}</p>}
          </div>
        </div>
        <ChatThread path={`/admin/chats/${open}`} me="shop" />
      </section>
    );
  }
  const term = q.trim().toLowerCase();
  const items = data?.items.filter((c) => !term || [c.name, c.email, c.last.text].some((t) => t.toLowerCase().includes(term)));
  return (
    <section aria-label="Chats">
      <label className="relative mb-4 block">
        <span className="sr-only">Search chats</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-mute" aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or message…"
          className="w-full rounded-2xl border border-line bg-ink/60 py-3 pl-12 pr-4 text-tag placeholder:text-mute focus:border-gold/60 focus:outline-none" />
      </label>
      {loading && !data && <LoadingBlock label="Loading chats" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyBlock title="No chats yet">When a customer messages the shop from their account, it shows here.</EmptyBlock>}
      {items?.length === 0 && data.items.length > 0 && <p className="py-6 text-center text-mute">No chat matches “{q}”.</p>}
      <ul className="space-y-2">
        {items?.map((c) => (
          <li key={c.userId}>
            <button type="button" onClick={() => onOpen(c.userId)}
              className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors hover:border-gold/50 hover:bg-shelf-2 ${c.unread ? 'border-gold/40 bg-shelf-2/70' : 'border-line/70'}`}>
              <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-gold/70 bg-ink font-bold text-gold">{initials(c.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-tag">{c.name}</span>
                <span className={`block truncate text-sm ${c.unread ? 'text-tag' : 'text-mute'}`}>{c.last.sender === 'shop' ? 'You: ' : ''}{c.last.text}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="text-xs text-mute">{ago(c.last.createdAt)}</span>
                {c.unread > 0 && <span className="tabular grid h-6 min-w-6 place-items-center rounded-full bg-bid px-1.5 text-xs font-bold text-white">{c.unread}<span className="sr-only"> unread</span></span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AdminMessages() {
  const { get, set } = useListParams();
  const chat = get('chat');
  const tab = get('tab') || 'chats';
  const summary = useApi('/admin/summary').data;
  const status = get('status') || 'new';
  const { data, loading, error, reload } = useApi('/admin/messages', { status: status === 'all' ? undefined : status });
  const [busy, setBusy] = useState(null);
  const mark = async (m, next) => {
    setBusy(m.id);
    try { await api.patch(`/admin/messages/${m.id}`, { status: next }); reload(); } finally { setBusy(null); }
  };
  return (
    <div>
      <h1 className="sr-only">Inbox</h1>
      <div className={`${glassPanel} p-3 sm:p-5`}>
      {!chat && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Inbox" className="inline-flex rounded-2xl border border-line bg-ink/60 p-1">
            {[['chats', 'Chats', summary?.unreadChats], ['contact', 'Contact form', summary?.newMessages]].map(([k, label, n]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => set('tab', k === 'chats' ? '' : k)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${tab === k ? 'bg-gradient-to-r from-gold to-gold-2/80 text-tag-ink' : 'text-mute hover:text-tag'}`}>
                {label}{n > 0 && <span className="tabular grid h-5 min-w-5 place-items-center rounded-full bg-bid px-1 text-[11px] font-bold text-white">{n}</span>}
              </button>
            ))}
          </div>
          {tab === 'chats' && <ChatBackupButton />}
        </div>
      )}
      {(chat || tab === 'chats') && <AdminChats open={chat} onOpen={(id) => set('chat', id)} />}
      {!chat && tab === 'contact' && <>
      <div className="mb-5"><Select label="Show" value={status} onChange={(v) => set('status', v)} options={[['new', 'New'], ['handled', 'Handled'], ['all', 'All']]} /></div>
      <p className="mb-4 text-sm text-mute">Messages from the contact form. Reply by email, then mark them handled.</p>
      {loading && !data && <LoadingBlock label="Loading messages" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyBlock title={status === 'new' ? 'Inbox zero' : 'No messages here'} />}
      <ul className="space-y-4">
        {data?.items.map((m) => (
          <li key={m.id} className="rounded-tag border border-line p-5">
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-semibold text-tag">{m.subject || 'No subject'}</p>
              {m.status === 'new' ? pill('text-warn border-warn/40', 'New') : pill('text-ok border-ok/40', 'Handled')}
              <p className="ml-auto text-sm text-mute">{new Date(m.createdAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}</p>
            </div>
            <p className="mt-1 text-mute">{m.name} · {m.email}</p>
            <p className="mt-3 max-w-prose whitespace-pre-line text-glass">{m.message}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject || 'Your message to BettaHub'}`)}`} className={btn.ghost}><Mail className="size-4" aria-hidden="true" />Reply by email</a>
              <button type="button" className={btn.ghost} disabled={busy === m.id} onClick={() => mark(m, m.status === 'new' ? 'handled' : 'new')}>
                {m.status === 'new' ? 'Mark handled' : 'Mark as new'}
              </button>
            </div>
          </li>
        ))}
      </ul>
      </>}
      </div>
    </div>
  );
}

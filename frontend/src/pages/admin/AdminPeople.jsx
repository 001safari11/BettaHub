import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../lib/useApi.js';
import { dateShort, peso } from '../../lib/format.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../../components/ui.jsx';
import { Pager, SearchBox, Select, Table, td, useListParams } from '../../components/admin.jsx';

const linkCls = 'font-semibold text-tag underline decoration-glass/30 underline-offset-4 hover:decoration-glass';

const ago = (iso) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return dateShort(iso);
};
const pageName = (p) => (p === '/' ? 'Home page' : p);
const OnlineDot = () => <span className="relative inline-flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" /><span className="relative inline-flex size-2.5 rounded-full bg-ok" /></span>;
const glassPanel = 'rounded-3xl border border-gold/25 bg-gradient-to-b from-shelf-2/90 to-shelf/80 shadow-[0_0_48px_-16px_rgb(214_178_110/0.35)]';

/** Every few seconds, quietly reload (no loading flash). */
function useEvery(ms, fn) {
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && fn(), ms);
    return () => clearInterval(t);
  }, [ms, fn]);
}

/** Who is on the site now, and visitors per day for two weeks. */
function Visitors() {
  const { data, error, reload } = useApi('/admin/visitors');
  useEvery(15_000, reload);
  if (error && !data) return <ErrorBlock message={error} onRetry={reload} />;
  if (!data) return <LoadingBlock label="Loading visitors" />;
  const top = Math.max(1, ...data.days.map((d) => d.visitors));
  const stats = [['Online now', data.online.length, true], ['Visitors today', data.today.visitors], ['Page views today', data.today.views], ['Customers today', data.today.customers]];
  return (
    <section aria-labelledby="visitors-title" className={`${glassPanel} mb-8 p-4 sm:p-6`}>
      <h2 id="visitors-title" className="font-condensed text-2xl font-extrabold uppercase text-tag">Visitors</h2>
      <p className="mb-5 text-sm text-mute">Updates by itself every 15 seconds. Guests are people browsing without logging in. Your own visits are not counted.</p>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, n, live]) => (
          <div key={label} className="rounded-2xl border border-line bg-ink/50 p-4">
            <dt className="flex items-center gap-2 text-sm text-mute">{live && <OnlineDot />}{label}</dt>
            <dd className="mt-1 font-condensed text-3xl font-extrabold text-tag tabular">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-3 text-sm font-semibold text-tag">On the site right now</h3>
          {data.online.length === 0 && <p className="text-sm text-mute">Nobody right now.</p>}
          <ul className="space-y-2">
            {data.online.map((o, i) => (
              <li key={i} className="flex items-center gap-3 rounded-2xl border border-line/70 px-3 py-2">
                <OnlineDot />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-tag">{o.name ?? 'Guest'}</span>
                  <span className="block truncate text-sm text-mute">Viewing {pageName(o.path)}</span>
                </span>
                <span className="shrink-0 text-xs text-mute">{ago(o.at)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-semibold text-tag">Visitors, last 14 days</h3>
          <ol className="flex h-36 items-end gap-1.5" aria-label="Visitors per day">
            {data.days.map((d) => (
              <li key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.day}: ${d.visitors} visitors, ${d.views} page views`}>
                <span className="text-[10px] text-mute tabular">{d.visitors || ''}</span>
                <span className="w-full rounded-t-md bg-gradient-to-t from-gold/50 to-gold" style={{ height: `${Math.max(2, (d.visitors / top) * 100)}%` }} />
                <span className="sr-only">{d.day}: {d.visitors} visitors</span>
              </li>
            ))}
          </ol>
          <p className="mt-1 flex justify-between text-xs text-mute"><span>{dateShort(data.days[0].day)}</span><span>Today</span></p>
        </div>
      </div>
    </section>
  );
}

export function AdminCustomers() {
  const { get, set, query, page } = useListParams();
  const { data, loading, error, reload } = useApi('/admin/customers', query);
  useEvery(15_000, reload);
  return (
    <div>
      <h1 className="sr-only">Customers</h1>
      <Visitors />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchBox label="Search name, username or email" value={get('search')} onSearch={(v) => set('search', v)} />
      </div>
      {loading && !data && <LoadingBlock label="Loading customers" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyBlock title="No customers match" />}
      {data?.items.length > 0 && (
        <>
          <Table caption="Customers" head={[['Customer'], ['Last seen'], ['Username'], ['Joined'], ['Orders', true], ['Paid total', true], ['Last order']]} minWidth="52rem">
            {data.items.map((c) => (
              <tr key={c.id} className="hover:bg-shelf/60">
                <td className={td}><span className="block text-tag">{c.fullName}</span><span className="text-sm text-mute">{c.email}</span></td>
                <td className={td}>{c.online ? <span className="inline-flex items-center gap-2 whitespace-nowrap font-semibold text-ok"><OnlineDot />Online now</span> : <span className="text-mute">{c.lastSeenAt ? ago(c.lastSeenAt) : 'Not yet'}</span>}</td>
                <td className={`${td} text-mute`}>{c.username}</td>
                <td className={`${td} text-mute`}>{dateShort(c.createdAt)}</td>
                <td className={`${td} text-right tabular`}>
                  {c.orderCount > 0 ? <Link to={`/admin/orders?search=${encodeURIComponent(c.email)}`} className={linkCls}>{c.orderCount}</Link> : <span className="text-mute">0</span>}
                </td>
                <td className={`${td} text-right font-semibold text-tag tabular`}>{peso(c.totalSpent)}</td>
                <td className={`${td} text-mute`}>{c.lastOrderAt ? dateShort(c.lastOrderAt) : '—'}</td>
              </tr>
            ))}
          </Table>
          <Pager data={data} page={page} onPage={(p) => set('page', String(p))} />
        </>
      )}
    </div>
  );
}

const STATUSES = [['', 'All'], ['pending', 'Pending'], ['paid', 'Paid'], ['expired', 'Expired'], ['needs_review', 'Needs review']];

export function AdminPayments() {
  const { get, set, query, page } = useListParams();
  const { data, loading, error, reload } = useApi('/admin/payments', query);
  return (
    <div>
      <h1 className="sr-only">Payments</h1>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchBox label="Search order no., reference or email" value={get('search')} onSearch={(v) => set('search', v)} />
        <Select label="Status" value={get('status')} onChange={(v) => set('status', v)} options={STATUSES} />
      </div>
      <p className="mb-4 text-sm text-mute">"Needs review" means Xendit reported a different amount than the order total. Check it in the Xendit Dashboard before shipping.</p>
      {loading && <LoadingBlock label="Loading payments" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyBlock title="No payments match" />}
      {data?.items.length > 0 && (
        <>
          <Table caption="Payments" head={[['Date'], ['Order'], ['Customer'], ['Reference'], ['Via'], ['Status'], ['Amount', true]]}>
            {data.items.map((p) => (
              <tr key={p.id} className="hover:bg-shelf/60">
                <td className={`${td} text-mute`}>{dateShort(p.paidAt ?? p.createdAt)}</td>
                <td className={td}><Link to={`/admin/orders/${p.orderNumber}`} className={`${linkCls} tabular`}>{p.orderNumber}</Link></td>
                <td className={`${td} text-mute`}>{p.customer?.email}</td>
                <td className={`${td} max-w-[14rem] truncate text-sm text-mute tabular`} title={p.providerSessionId}>{p.providerSessionId}</td>
                <td className={`${td} text-mute`}>{p.provider === 'demo' ? 'Demo' : 'Xendit'}</td>
                <td className={td}><StatusBadge status={p.status} /></td>
                <td className={`${td} text-right font-semibold text-tag tabular`}>{peso(p.amount)}</td>
              </tr>
            ))}
          </Table>
          <Pager data={data} page={page} onPage={(n) => set('page', String(n))} />
        </>
      )}
    </div>
  );
}

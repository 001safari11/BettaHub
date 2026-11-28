import { Link } from 'react-router-dom';
import { useApi } from '../../lib/useApi.js';
import { dateShort, peso } from '../../lib/format.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../../components/ui.jsx';
import { Pager, SearchBox, Select, Table, td, useListParams } from '../../components/admin.jsx';

const linkCls = 'font-semibold text-tag underline decoration-glass/30 underline-offset-4 hover:decoration-glass';

export function AdminCustomers() {
  const { get, set, query, page } = useListParams();
  const { data, loading, error, reload } = useApi('/admin/customers', query);
  return (
    <div>
      <h1 className="sr-only">Customers</h1>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchBox label="Search name, username or email" value={get('search')} onSearch={(v) => set('search', v)} />
      </div>
      {loading && <LoadingBlock label="Loading customers" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyBlock title="No customers match" />}
      {data?.items.length > 0 && (
        <>
          <Table caption="Customers" head={[['Customer'], ['Username'], ['Joined'], ['Orders', true], ['Paid total', true], ['Last order']]} minWidth="44rem">
            {data.items.map((c) => (
              <tr key={c.id} className="hover:bg-shelf/60">
                <td className={td}><span className="block text-tag">{c.fullName}</span><span className="text-sm text-mute">{c.email}</span></td>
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

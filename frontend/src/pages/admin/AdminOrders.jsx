import { Link } from 'react-router-dom';
import { useApi } from '../../lib/useApi.js';
import { dateShort, ORDER_STATUS, peso } from '../../lib/format.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../../components/ui.jsx';
import { Pager, SearchBox, Select, Table, td, useListParams } from '../../components/admin.jsx';

const PAYMENT = [['', 'Any payment'], ['unpaid', 'Unpaid'], ['paid', 'Paid'], ['refund_due', 'Refund due']];

export default function AdminOrders() {
  const { get, set, query, page } = useListParams();
  const { data, loading, error, reload } = useApi('/admin/orders', query);

  return (
    <div>
      <h1 className="sr-only">Orders</h1>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchBox label="Search order no., customer, email or tracking" value={get('search')} onSearch={(v) => set('search', v)} />
        <Select label="Status" value={get('status')} onChange={(v) => set('status', v)} options={[['', 'All'], ...Object.entries(ORDER_STATUS)]} />
        <Select label="Payment" value={get('paymentStatus')} onChange={(v) => set('paymentStatus', v)} options={PAYMENT} />
      </div>
      {loading && <LoadingBlock label="Loading orders" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyBlock title="No orders match">Try a different status or search.</EmptyBlock>}
      {data?.items.length > 0 && (
        <>
          <Table caption="Orders" head={[['Order'], ['Placed'], ['Customer'], ['Courier'], ['Status'], ['Payment'], ['Total', true]]}>
            {data.items.map((o) => (
              <tr key={o.id} className="hover:bg-shelf/60">
                <td className={td}><Link to={`/admin/orders/${o.number}`} className="font-semibold text-tag underline decoration-glass/30 underline-offset-4 tabular hover:decoration-glass">{o.number}</Link></td>
                <td className={`${td} text-mute`}>{dateShort(o.createdAt)}</td>
                <td className={td}><span className="block text-tag">{o.customer?.fullName ?? 'Deleted user'}</span><span className="text-sm text-mute">{o.customer?.email}</span></td>
                <td className={`${td} text-mute`}>{o.shippingMethod?.provider ?? '—'}</td>
                <td className={td}><StatusBadge status={o.status} /></td>
                <td className={td}><StatusBadge status={o.paymentStatus} />{o.paymentStatus === 'unpaid' && o.paymentReference && <span className="mt-1 block text-sm font-semibold text-warn">Buyer says paid: check it</span>}</td>
                <td className={`${td} text-right font-semibold text-tag tabular`}>{peso(o.total)}</td>
              </tr>
            ))}
          </Table>
          <Pager data={data} page={page} onPage={(p) => set('page', String(p))} />
        </>
      )}
    </div>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { useApi } from '../../lib/useApi.js';
import { dateTime, peso } from '../../lib/format.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { btn, EmptyBlock, ErrorBlock, LoadingBlock } from '../../components/ui.jsx';
import { Table, td } from '../../components/admin.jsx';

const monthName = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });

/** Every checkout: a ledger by month (buyer, items, date and time, month totals), receipts, and what sold. */
export default function AdminSales() {
  const [month, setMonth] = useState('');
  const { data, loading, error, reload } = useApi('/admin/sales', { month: month || 'all' });
  const [printing, setPrinting] = useState(null); // an order number, 'all', or null

  const print = (what) => {
    setPrinting(what);
    requestAnimationFrame(() => { window.print(); setPrinting(null); });
  };

  const t = data?.totals;
  return (
    <div>
      <h1 className="sr-only">Sales</h1>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <label className="text-sm text-mute">
          Month
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)}
            className="mt-1 block rounded-tag border border-line bg-shelf px-3 py-2 text-tag [color-scheme:dark]" />
        </label>
        <button type="button" onClick={() => setMonth('')} aria-pressed={!month}
          className={`${btn.ghost} ${!month ? 'border-gold text-tag' : ''}`}>All months</button>
        {data?.receipts.length > 0 && <button type="button" onClick={() => print('all')} className={btn.ghost}><Printer className="size-4" aria-hidden="true" />Print all receipts</button>}
      </div>

      {loading && <LoadingBlock label="Loading sales" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && (
        <>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-tag border border-line bg-line md:grid-cols-4">
            {[['Paid orders', t.orders], ['Pieces sold', t.pieces], ['Items', peso(t.items)], ['Sales (with shipping)', peso(t.sales)]].map(([k, v]) => (
              <div key={k} className="bg-ink p-4">
                <dt className="text-sm text-mute">{k}</dt>
                <dd className="mt-1 font-condensed text-2xl font-extrabold text-tag tabular">{v}</dd>
              </div>
            ))}
          </dl>

          <Ledger data={data} />

          <section aria-labelledby="sold-title" className="mt-10">
            <h2 id="sold-title" className="mb-3 font-condensed text-xl font-extrabold uppercase text-tag">Items sold (paid orders)</h2>
            {data.sold.length === 0
              ? <p className="text-mute">Nothing paid yet.</p>
              : (
                <Table caption="Items sold this month" minWidth="32rem" head={[['Item'], ['SKU'], ['Pieces', true], ['Sales', true]]}>
                  {data.sold.map((r) => (
                    <tr key={r.productId}>
                      <td className={`${td} text-tag`}>{r.name}</td>
                      <td className={`${td} text-mute tabular`}>{r.sku}</td>
                      <td className={`${td} text-right tabular text-tag`}>{r.quantity}</td>
                      <td className={`${td} text-right font-semibold tabular text-tag`}>{peso(r.total)}</td>
                    </tr>
                  ))}
                </Table>
              )}
          </section>

          <section aria-labelledby="receipts-title" className={`mt-10 ${printing === 'all' ? 'print-area' : ''}`}>
            <h2 id="receipts-title" className="mb-3 font-condensed text-xl font-extrabold uppercase text-tag">Receipts</h2>
            {data.receipts.length === 0 && <EmptyBlock title="No checkouts yet">Pick another month above.</EmptyBlock>}
            <div className="grid gap-4 lg:grid-cols-2">
              {data.receipts.map((o) => <Receipt key={o.id} order={o} printing={printing === o.number} onPrint={() => print(o.number)} />)}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** One line per checkout, newest first, with a total line for each month (paid orders only). */
function Ledger({ data }) {
  if (data.receipts.length === 0) return null;
  const th = 'px-3 py-2 font-semibold';
  return (
    <section aria-labelledby="ledger-title" className="mt-10">
      <h2 id="ledger-title" className="mb-3 font-condensed text-xl font-extrabold uppercase text-tag">Sales ledger</h2>
      <div className="overflow-x-auto rounded-tag border border-line">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <caption className="sr-only">Every checkout with buyer, items, date and time, and month totals</caption>
          <thead className="bg-shelf text-mute">
            <tr><th scope="col" className={th}>Date &amp; time</th><th scope="col" className={th}>Order</th><th scope="col" className={th}>Buyer</th><th scope="col" className={th}>Items</th><th scope="col" className={`${th} text-right`}>Pcs</th><th scope="col" className={`${th} text-right`}>Total</th><th scope="col" className={th}>Payment</th></tr>
          </thead>
          {data.months.map((m) => (
            <tbody key={m.month} className="divide-y divide-line border-t border-line">
              <tr className="bg-shelf-2/60">
                <th scope="rowgroup" colSpan={4} className="px-3 py-2 font-condensed text-base font-extrabold uppercase text-tag">{monthName(m.month)}</th>
                <td className="px-3 py-2 text-right font-bold tabular text-tag">{m.pieces}</td>
                <td className="px-3 py-2 text-right font-bold tabular text-tag">{peso(m.sales)}</td>
                <td className="px-3 py-2 text-xs text-mute">{m.orders} paid {m.orders === 1 ? 'order' : 'orders'}</td>
              </tr>
              {data.receipts.filter((o) => o.month === m.month).map((o) => (
                <tr key={o.id} className="align-top">
                  <td className="whitespace-nowrap px-3 py-2 text-mute">{dateTime(o.createdAt)}</td>
                  <td className="px-3 py-2"><Link to={`/admin/orders/${o.number}`} className="font-semibold text-glass tabular hover:underline">{o.number}</Link></td>
                  <td className="px-3 py-2 text-tag">{o.customer?.fullName ?? o.shippingAddress?.fullName ?? 'Deleted user'}</td>
                  <td className="px-3 py-2 text-tag">{o.items.map((i) => <span key={i.productId} className="block">{i.name} <span className="text-mute">× {i.quantity} · {peso(i.unitPrice)}</span></span>)}</td>
                  <td className="px-3 py-2 text-right tabular text-tag">{o.items.reduce((n, i) => n + i.quantity, 0)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular text-tag">{peso(o.total)}</td>
                  <td className="px-3 py-2"><StatusBadge status={o.paymentStatus} /></td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <p className="mt-2 text-xs text-mute">Month totals count paid orders only; unpaid ones are listed but not added.</p>
    </section>
  );
}

function Receipt({ order: o, printing, onPrint }) {
  const pieces = o.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <article aria-label={`Receipt ${o.number}`} className={`receipt break-inside-avoid rounded-tag border border-line bg-shelf-2/40 p-4 ${printing ? 'print-area' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-condensed text-lg font-extrabold uppercase text-tag">BettaHub receipt</p>
          <Link to={`/admin/orders/${o.number}`} className="font-semibold text-glass tabular hover:underline">{o.number}</Link>
          <p className="text-sm text-mute">{dateTime(o.createdAt)}</p>
          <p className="text-sm text-tag">{o.customer?.fullName ?? o.shippingAddress?.fullName ?? 'Deleted user'}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={o.paymentStatus} />
          <button type="button" onClick={onPrint} className="no-print rounded-tag border border-line p-2 text-mute hover:text-tag" aria-label={`Print receipt ${o.number}`}><Printer className="size-4" aria-hidden="true" /></button>
        </div>
      </div>
      <table className="mt-3 w-full text-sm">
        <caption className="sr-only">Items in {o.number}</caption>
        <thead className="text-mute"><tr className="border-b border-line"><th scope="col" className="py-1.5 text-left font-semibold">Item</th><th scope="col" className="py-1.5 text-right font-semibold">Pcs</th><th scope="col" className="py-1.5 text-right font-semibold">Price</th><th scope="col" className="py-1.5 text-right font-semibold">Amount</th></tr></thead>
        <tbody>
          {o.items.map((i) => (
            <tr key={i.productId} className="border-b border-line/50">
              <td className="py-1.5 pr-2 text-tag">{i.name}<span className="block text-xs text-mute">{i.sku}</span></td>
              <td className="py-1.5 text-right tabular text-tag">{i.quantity}</td>
              <td className="py-1.5 text-right tabular text-mute">{peso(i.unitPrice)}</td>
              <td className="py-1.5 text-right tabular text-tag">{peso(i.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-2 space-y-0.5 text-sm tabular">
        <Row k={`Subtotal (${pieces} ${pieces === 1 ? 'pc' : 'pcs'})`} v={peso(o.subtotal)} />
        {o.discount > 0 && <Row k={`Discount${o.promoCode ? ` (${o.promoCode})` : ''}`} v={`−${peso(o.discount)}`} />}
        <Row k={`Shipping${o.shippingMethod?.provider ? ` (${o.shippingMethod.provider})` : ''}`} v={peso(o.shippingFee)} />
        <div className="flex justify-between border-t border-line pt-1 font-bold text-tag"><dt>Total</dt><dd>{peso(o.total)}</dd></div>
      </dl>
    </article>
  );
}

const Row = ({ k, v }) => <div className="flex justify-between text-mute"><dt>{k}</dt><dd className="text-tag">{v}</dd></div>;

import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../lib/useApi.js';
import { dateShort, peso } from '../lib/format.js';
import StatusBadge from '../components/StatusBadge.jsx';
import { btn, ErrorBlock, LoadingBlock, PageTitle } from '../components/ui.jsx';

export default function AdminPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useApi('/admin/summary');

  const figures = data && [
    ['Customers', data.totalCustomers],
    ['Active products', data.totalProducts],
    ['Orders', data.totalOrders],
    ['Paid sales', peso(data.totalSales)],
    ['Pending payments', data.pendingPayments],
    ['Pending appointments', data.pendingAppointments],
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle sub="Shop overview from the mock data. Management screens arrive phase by phase.">Admin</PageTitle>
        <button type="button" className={`${btn.ghost} mb-8`} onClick={() => { logout(); navigate('/'); }}><LogOut className="size-4" aria-hidden="true" />Log out</button>
      </div>
      {loading && <LoadingBlock label="Loading the overview" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && (
        <>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-tag border border-line bg-line md:grid-cols-3 xl:grid-cols-6">
            {figures.map(([k, v]) => (
              <div key={k} className="bg-ink p-5">
                <dt className="text-sm text-mute">{k}</dt>
                <dd className="mt-1 font-condensed text-3xl font-extrabold text-tag tabular">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-12 grid gap-12 lg:grid-cols-2">
            <section aria-labelledby="low-title">
              <h2 id="low-title" className="font-condensed text-2xl font-extrabold uppercase text-tag">Low stock (3 or fewer)</h2>
              <div className="mt-4 overflow-x-auto rounded-tag border border-line">
                <table className="w-full text-left">
                  <thead className="bg-shelf text-sm text-mute"><tr><th className="px-4 py-3 font-semibold">SKU</th><th className="px-4 py-3 font-semibold">Product</th><th className="px-4 py-3 text-right font-semibold">Stock</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {data.lowStock.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 text-mute tabular">{p.sku}</td>
                        <td className="px-4 py-3 text-tag">{p.name}</td>
                        <td className={`px-4 py-3 text-right font-semibold tabular ${p.stock === 0 ? 'text-bid-text' : 'text-warn'}`}>{p.stock === 0 ? 'Sold out' : p.stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section aria-labelledby="recent-title">
              <h2 id="recent-title" className="font-condensed text-2xl font-extrabold uppercase text-tag">Recent orders</h2>
              <div className="mt-4 overflow-x-auto rounded-tag border border-line">
                <table className="w-full text-left">
                  <thead className="bg-shelf text-sm text-mute"><tr><th className="px-4 py-3 font-semibold">Order</th><th className="px-4 py-3 font-semibold">Date</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 text-right font-semibold">Total</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {data.recentOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="px-4 py-3 font-semibold text-tag tabular">{o.number}</td>
                        <td className="px-4 py-3 text-mute">{dateShort(o.createdAt)}</td>
                        <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                        <td className="px-4 py-3 text-right font-semibold text-tag tabular">{peso(o.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

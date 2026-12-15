import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { api, errorMessage } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { dateShort, peso } from '../../lib/format.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { btn, ErrorBlock, LoadingBlock } from '../../components/ui.jsx';
import { ADMIN_AREAS } from '../../components/admin.jsx';

export default function AdminOverview() {
  const { data, loading, error, reload } = useApi('/admin/summary');

  const figures = data && [
    ['Customers', data.totalCustomers],
    ['Active products', data.totalProducts],
    ['Orders', data.totalOrders],
    ['Paid sales', peso(data.totalSales)],
    ['Pending payments', data.pendingPayments],
    ['Pending appointments', data.pendingAppointments],
    ['Open refunds', data.openRefunds],
    ['New messages', data.newMessages],
  ];

  return (
    <div>
      <h1 className="sr-only">Overview</h1>
      {loading && <LoadingBlock label="Loading the overview" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && (
        <>
          {data.setup?.length > 0 && (
            <section aria-labelledby="setup-title" className="mb-10 rounded-tag border border-warn/40 p-5">
              <h2 id="setup-title" className="font-condensed text-2xl font-extrabold uppercase text-tag">Before you open the shop</h2>
              <ul className="mt-3 space-y-2">
                {data.setup.map((item) => (
                  <li key={item.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-warn" aria-hidden="true">●</span>
                    <span className="text-tag">{item.text}</span>
                    {item.to
                      ? <Link to={item.to} className="text-sm font-semibold text-glass hover:underline">Fix it<span className="sr-only">: {item.text}</span></Link>
                      : <span className="text-sm text-mute">Set in Render's environment settings (see the README).</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-tag border border-line bg-line md:grid-cols-4">
            {figures.map(([k, v]) => (
              <div key={k} className="bg-ink p-5">
                <dt className="text-sm text-mute">{k}</dt>
                <dd className="mt-1 font-condensed text-3xl font-extrabold text-tag tabular">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-12 grid grid-cols-1 gap-12 lg:grid-cols-2">
            <section aria-labelledby="low-title">
              <h2 id="low-title" className="font-condensed text-2xl font-extrabold uppercase text-tag">Low stock (3 or fewer)</h2>
              <div className="mt-4 overflow-x-auto rounded-tag border border-line">
                <table className="w-full text-left">
                  <thead className="bg-shelf text-sm text-mute"><tr><th className="px-4 py-3 font-semibold">SKU</th><th className="px-4 py-3 font-semibold">Product</th><th className="px-4 py-3 text-right font-semibold">Stock</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {data.lowStock.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 text-mute tabular">{p.sku}</td>
                        <td className="px-4 py-3"><Link to={`/admin/products/${p.id}`} className="text-tag underline decoration-glass/30 underline-offset-4 hover:decoration-glass">{p.name}</Link></td>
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
                        <td className="px-4 py-3"><Link to={`/admin/orders/${o.number}`} className="font-semibold text-tag underline decoration-glass/30 underline-offset-4 tabular hover:decoration-glass">{o.number}</Link></td>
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
      <BackupSection />
      <section aria-labelledby="guide-title" className="mt-14">
        <h2 id="guide-title" className="font-condensed text-2xl font-extrabold uppercase text-tag">Where to find things</h2>
        <ul className="mt-4 grid gap-px overflow-hidden rounded-tag border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {ADMIN_AREAS.slice(1).map((a) => (
            <li key={a.to} className="bg-ink">
              <Link to={a.to} className="block h-full p-4 hover:bg-shelf">
                <span className="font-semibold text-tag">{a.label}</span>
                <span className="mt-1 block text-sm text-mute">{a.about}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Saves the whole database as one JSON file on this computer: a backup without the database password. */
function BackupSection() {
  const [state, setState] = useState({ busy: false, error: null, done: null });
  const download = async () => {
    setState({ busy: true, error: null, done: null });
    try {
      const res = await api.get('/admin/backup', { responseType: 'blob', timeout: 120_000 });
      const name = res.headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1] ?? 'bettahub-backup.json';
      const url = URL.createObjectURL(res.data);
      Object.assign(document.createElement('a'), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setState({ busy: false, error: null, done: name });
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), done: null });
    }
  };
  return (
    <section aria-labelledby="backup-title" className="mt-14">
      <h2 id="backup-title" className="font-condensed text-2xl font-extrabold uppercase text-tag">Backup</h2>
      <p className="mt-2 max-w-prose text-mute">Save a copy of every order, customer, product and setting to this computer. Keep the file private: it holds customers' names, addresses and phone numbers.</p>
      <button type="button" className={`${btn.tag} mt-4`} disabled={state.busy} onClick={download}>
        <Download className="size-4" aria-hidden="true" />{state.busy ? 'Preparing backup…' : 'Download backup'}
      </button>
      <p className="mt-3 text-sm" role="status" aria-live="polite">
        {state.done && <span className="text-ok">Saved {state.done} to your Downloads.</span>}
        {state.error && <span className="text-bid-text">{state.error}</span>}
      </p>
    </section>
  );
}

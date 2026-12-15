import { Link, useNavigate } from 'react-router-dom';
import { LogOut, MessageCircle, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../lib/useApi.js';
import { dateShort, isMapLink, peso, REFUND_STATUS } from '../lib/format.js';
import StatusBadge from '../components/StatusBadge.jsx';
import AccountDetails from '../components/AccountDetails.jsx';
import { btn, EmptyBlock, ErrorBlock, LoadingBlock, PageTitle } from '../components/ui.jsx';
import { useDemo } from '../lib/useDemo.js';

function RefundsAndReviews() {
  const refunds = useApi('/account/refunds');
  const reviews = useApi('/account/reviews');
  return (
    <div className="mt-14 grid gap-12 lg:grid-cols-2">
      <section aria-labelledby="refunds-title">
        <h2 id="refunds-title" className="font-condensed text-2xl font-extrabold uppercase text-tag sm:text-3xl">Refund requests</h2>
        {refunds.error && <ErrorBlock message={refunds.error} onRetry={refunds.reload} />}
        {refunds.data?.items.length === 0 && <p className="mt-3 text-mute">None. To request one, open a delivered order.</p>}
        <ul className="mt-4 divide-y divide-line border-y border-line empty:hidden">
          {refunds.data?.items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              <span className="font-semibold text-tag tabular">{r.number}</span>
              <Link to={`/account/orders/${r.orderNumber}`} className="text-mute underline">{r.orderNumber}</Link>
              <span className="text-sm text-glass">{REFUND_STATUS[r.status]}</span>
              <span className="ml-auto font-semibold text-tag tabular">{peso(r.approvedAmount ?? r.requestedAmount)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="reviews-title">
        <h2 id="reviews-title" className="font-condensed text-2xl font-extrabold uppercase text-tag sm:text-3xl">Your reviews</h2>
        {reviews.error && <ErrorBlock message={reviews.error} onRetry={reviews.reload} />}
        {reviews.data && (
          <>
            {reviews.data.reviewable.length > 0 && (
              <p className="mt-3 text-mute">Ready to review:{' '}
                {reviews.data.reviewable.map((p, i) => <span key={p.productId}>{i > 0 && ', '}<Link to={`/shop/${p.slug}#reviews-title`} className={btn.link}>{p.name}</Link></span>)}
              </p>
            )}
            {reviews.data.items.length === 0 && reviews.data.reviewable.length === 0 && <p className="mt-3 text-mute">You can review products once an order is delivered.</p>}
            <ul className="mt-4 divide-y divide-line border-y border-line empty:hidden">
              {reviews.data.items.map((r) => (
                <li key={r.id} className="py-3">
                  <p className="flex items-center gap-2"><Link to={`/shop/${r.productSlug}`} className="font-semibold text-tag underline decoration-glass/30 underline-offset-4">{r.productName}</Link><span className="inline-flex" role="img" aria-label={`${r.rating} out of 5`}>{Array.from({ length: r.rating }, (_, i) => <Star key={i} aria-hidden="true" className="size-3.5 fill-warn text-warn" />)}</span></p>
                  <p className="mt-1 text-sm text-mute">{r.body}</p>
                  {r.status === 'hidden' && <p className="mt-1 text-sm text-bid-text">Hidden by the shop{r.moderationNote && `: ${r.moderationNote}`}</p>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function Payments() {
  const { data, loading, error, reload } = useApi('/account/payments');
  return (
    <section className="mt-14" aria-labelledby="payments-title">
      <h2 id="payments-title" className="font-condensed text-2xl font-extrabold uppercase text-tag sm:text-3xl">Payments</h2>
      <div className="mt-5">
        {loading && <LoadingBlock label="Loading payments" />}
        {error && <ErrorBlock message={error} onRetry={reload} />}
        {data?.items.length === 0 && <EmptyBlock title="No payments yet">Payments you make for your orders will show here.</EmptyBlock>}
        {data?.items.length > 0 && (
          <div className="overflow-x-auto rounded-tag border border-line">
            <table className="w-full min-w-[34rem] text-left">
              <caption className="sr-only">Payment transactions</caption>
              <thead className="bg-shelf text-sm text-mute">
                <tr><th scope="col" className="px-4 py-3 font-semibold">Date</th><th scope="col" className="px-4 py-3 font-semibold">Order</th><th scope="col" className="px-4 py-3 font-semibold">Reference</th><th scope="col" className="px-4 py-3 font-semibold">Status</th><th scope="col" className="px-4 py-3 text-right font-semibold">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 text-mute">{dateShort(p.paidAt ?? p.createdAt)}</td>
                    <td className="px-4 py-3"><Link to={`/account/orders/${p.orderNumber}`} className="font-semibold text-tag underline decoration-glass/30 underline-offset-4 tabular">{p.orderNumber}</Link></td>
                    <td className="max-w-[12rem] truncate px-4 py-3 text-sm text-mute tabular" title={p.providerSessionId}>{p.providerSessionId}</td>
                    <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                    <td className="px-4 py-3 text-right font-semibold text-tag tabular">{peso(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default function AccountPage() {
  const demo = useDemo();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useApi('/account/orders');

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <PageTitle sub={`Logged in as ${user.username} · ${user.email}`}>Hi, {user.fullName.split(' ')[0]}</PageTitle>
      <button type="button" className={btn.ghost} onClick={() => { logout(); navigate('/'); }}><LogOut className="size-4" aria-hidden="true" />Log out</button>
      <Link to="/account/messages" className={`${btn.tag} ml-2`}><MessageCircle className="size-4" aria-hidden="true" />Messages with the shop</Link>

      <section className="mt-12" aria-labelledby="orders-title">
        <h2 id="orders-title" className="font-condensed text-2xl font-extrabold uppercase text-tag sm:text-3xl">Your orders</h2>
        <div className="mt-5">
          {loading && <LoadingBlock label="Loading orders" />}
          {error && <ErrorBlock message={error} onRetry={reload} />}
          {data?.items.length === 0 && <EmptyBlock title="No orders yet">Your orders and their tracking will show here.</EmptyBlock>}
          {data?.items.length > 0 && (
            <ul className="space-y-4">
              {data.items.map((o) => (
                <li key={o.id} className="rounded-tag border border-line p-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <Link to={`/account/orders/${o.number}`} className="font-condensed text-2xl font-extrabold text-tag tabular underline decoration-glass/30 underline-offset-4 hover:decoration-glass">{o.number}</Link>
                    <StatusBadge status={o.status} />
                    <StatusBadge status={o.paymentStatus} />
                    <p className="ml-auto text-mute">{dateShort(o.createdAt)}</p>
                  </div>
                  <ul className="mt-3 text-mute">
                    {o.items.map((i) => <li key={i.sku}>{i.quantity} × {i.name} <span className="tabular">({peso(i.unitPrice)})</span></li>)}
                  </ul>
                  <div className="mt-3 flex flex-wrap justify-between gap-3 border-t border-line pt-3 text-sm">
                    <p className="text-mute">Tracking: <span className="font-semibold text-tag tabular">{isMapLink(o.trackingNumber) ? 'Live map (open the order)' : o.trackingNumber ?? 'Not yet assigned'}</span></p>
                    <p className="font-semibold text-tag tabular">Total {peso(o.total)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {demo && <p className="mt-3 text-sm text-mute">BH-1001 and BH-1002 are sample orders.</p>}
        </div>
      </section>

      <section className="mt-14 flex flex-wrap items-center justify-between gap-4 border-y border-line py-6" aria-labelledby="visit-title">
        <div>
          <h2 id="visit-title" className="font-condensed text-2xl font-extrabold uppercase text-tag sm:text-3xl">Appointments</h2>
          <p className="text-mute">Book order pickup or a care consultation, and manage your bookings.</p>
        </div>
        <Link to="/appointments" className={btn.tag}>Your appointments</Link>
      </section>

      <Payments />
      <RefundsAndReviews />

      <AccountDetails />
    </div>
  );
}

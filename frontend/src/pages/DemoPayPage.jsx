import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { peso } from '../lib/format.js';
import { btn, EmptyBlock, ErrorBlock, LoadingBlock } from '../components/ui.jsx';

/** Stands in for Xendit's hosted checkout while no Xendit keys are set. */
export default function DemoPayPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { data, loading, error, status } = useApi(`/payments/demo/${sessionId}`);
  const [busy, setBusy] = useState(null);
  const [fail, setFail] = useState(null);

  const simulate = async (outcome) => {
    setBusy(outcome); setFail(null);
    try {
      const res = await api.post(`/payments/demo/${sessionId}/simulate`, { outcome });
      navigate(`/account/orders/${res.data.orderNumber}?payment=return`, { replace: true });
    } catch (err) {
      setFail(errorMessage(err)); setBusy(null);
    }
  };

  if (loading) return <LoadingBlock label="Opening demo checkout" />;
  if (status === 404) return <div className="mx-auto max-w-xl px-4 py-20"><EmptyBlock title="This demo checkout doesn't exist"><Link to="/account" className={`${btn.tag} mt-4`}>Your orders</Link></EmptyBlock></div>;
  if (error) return <div className="mx-auto max-w-xl px-4 py-20"><ErrorBlock message={error} /></div>;

  const p = data.payment;
  const open = p.status === 'pending';
  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-tag bg-tag p-7 text-tag-ink shadow-tag">
        <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#8a5a00]"><FlaskConical className="size-4" aria-hidden="true" />Demo checkout · no money moves</p>
        <h1 className="mt-3 font-condensed text-4xl font-extrabold uppercase">Order {p.orderNumber}</h1>
        <p className="mt-1 font-condensed text-5xl font-extrabold tabular">{peso(p.amount)}</p>
        <p className="mt-4 text-sm text-tag-mute">Xendit keys aren't set yet, so this page stands in for Xendit's checkout. Pick an outcome to test how BettaHub handles it.</p>
        {fail && <p role="alert" className="mt-3 text-sm font-semibold text-[#b3261e]">{fail}</p>}
        {open ? (
          <div className="mt-6 space-y-2">
            <button type="button" className={`${btn.bid} w-full`} disabled={Boolean(busy)} onClick={() => simulate('paid')}>{busy === 'paid' ? 'Paying…' : 'Simulate successful payment'}</button>
            <button type="button" className="w-full rounded-tag border border-tag-ink/25 py-3 font-semibold hover:bg-tag-2 disabled:opacity-50" disabled={Boolean(busy)} onClick={() => simulate('expired')}>{busy === 'expired' ? 'Expiring…' : 'Simulate expired checkout'}</button>
            <Link to={`/account/orders/${p.orderNumber}`} className="block pt-2 text-center text-sm font-semibold underline">Back to the order without paying</Link>
          </div>
        ) : (
          <p className="mt-6 font-semibold">This checkout is already {p.status}. <Link to={`/account/orders/${p.orderNumber}`} className="underline">View the order</Link></p>
        )}
      </div>
    </div>
  );
}

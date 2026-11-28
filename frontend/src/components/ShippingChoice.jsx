import { useApi } from '../lib/useApi.js';
import { peso } from '../lib/format.js';
import { ErrorBlock, Spinner } from './ui.jsx';

export default function ShippingChoice({ value, onChange }) {
  const { data, loading, error, reload } = useApi('/shipping-methods');
  return (
    <fieldset>
      <legend className="mb-3 font-condensed text-xl font-extrabold uppercase text-tag">Delivery</legend>
      {loading && <Spinner label="Loading couriers" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      <div className="space-y-2">
        {data?.items.map((m) => (
          <label key={m.id} className="flex cursor-pointer items-start gap-3 rounded-tag border border-line p-4 hover:border-glass/40 has-[:checked]:border-glass has-[:checked]:bg-shelf">
            <input type="radio" name="shipping" value={m.id} checked={value === m.id} onChange={() => onChange(m.id)} className="mt-1 size-4 accent-bid" />
            <span className="flex-1">
              <span className="flex justify-between gap-3 font-semibold text-tag"><span>{m.provider}</span><span className="tabular">{peso(m.fee)}</span></span>
              <span className="block text-sm text-mute">{m.name} · {m.etaText} · {m.coverage}</span>
            </span>
          </label>
        ))}
      </div>
      {data && <p className="mt-2 text-sm text-mute">Courier fees are demo rates until the courier accounts are connected.</p>}
    </fieldset>
  );
}

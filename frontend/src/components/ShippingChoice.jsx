import { useApi } from '../lib/useApi.js';
import { useDemo } from '../lib/useDemo.js';
import { peso } from '../lib/format.js';
import { ErrorBlock, Spinner } from './ui.jsx';

export default function ShippingChoice({ value, onChange }) {
  const { data, loading, error, reload } = useApi('/shipping-methods');
  const demo = useDemo();
  return (
    <fieldset>
      <legend className="mb-3 font-condensed text-lg sm:text-xl font-extrabold uppercase text-tag"><span className="block text-xs font-bold tracking-[0.2em] text-[#d6b26e]">( Choose a courier )</span>Delivery</legend>
      {loading && <Spinner label="Loading couriers" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      <div className="space-y-2">
        {data?.items.map((m) => (
          <label key={m.id} className="flex cursor-pointer items-start gap-3 rounded-2xl border border-glass/15 bg-shelf-2/60 p-4 transition-colors hover:border-[#d6b26e]/50 has-[:checked]:border-[#d6b26e] has-[:checked]:bg-[#d6b26e]/10">
            <input type="radio" name="shipping" value={m.id} checked={value === m.id} onChange={() => onChange(m.id)} className="mt-1 size-4 accent-[#d6b26e]" />
            <span className="flex-1">
              <span className="flex justify-between gap-3 font-semibold text-tag"><span>{m.provider}</span><span className="font-condensed text-lg font-extrabold text-[#d6b26e] tabular sm:text-xl">{peso(m.fee)}</span></span>
              <span className="block text-sm text-mute">{m.name} · {m.etaText} · {m.coverage}</span>
            </span>
          </label>
        ))}
      </div>
      {data && demo && <p className="mt-2 text-sm text-mute">Courier fees are demo rates until the courier accounts are connected.</p>}
    </fieldset>
  );
}

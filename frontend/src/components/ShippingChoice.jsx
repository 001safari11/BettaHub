import { useApi } from '../lib/useApi.js';
import { useDemo } from '../lib/useDemo.js';
import { peso } from '../lib/format.js';
import { ErrorBlock, Spinner } from './ui.jsx';

/** The courier list; `legend` is the heading the page gives it. */
export default function ShippingChoice({ value, onChange, legend }) {
  const { data, loading, error, reload } = useApi('/shipping-methods');
  const demo = useDemo();
  return (
    <fieldset>
      {legend}
      {loading && <Spinner label="Loading couriers" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && (
        <div className="divide-y divide-line overflow-hidden rounded-tag border border-line">
          {data.items.map((m) => (
            <label key={m.id} className="flex cursor-pointer items-start gap-3 px-3 py-2.5 transition-colors hover:bg-shelf has-[:checked]:bg-[#d6b26e]/10 sm:px-4">
              <input type="radio" name="shipping" value={m.id} checked={value === m.id} onChange={() => onChange(m.id)} className="mt-1 size-4 shrink-0 accent-[#d6b26e]" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-tag">{m.provider}</span>
                <span className="block text-xs text-mute">{m.etaText} · {m.coverage}</span>
              </span>
              <span className="font-condensed text-base font-extrabold text-[#d6b26e] tabular">{peso(m.fee)}</span>
            </label>
          ))}
        </div>
      )}
      {data && demo && <p className="mt-2 text-xs text-mute">Courier fees are demo rates until the courier accounts are connected.</p>}
    </fieldset>
  );
}

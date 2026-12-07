import { useState } from 'react';
import { useApi } from '../lib/useApi.js';
import { shopDay } from '../lib/format.js';
import { ErrorBlock, Spinner } from './ui.jsx';

const REASON = { closed: 'Closed', holiday: 'Holiday', past: 'Past', too_far: 'Not open yet', too_soon: 'No times left', full: 'Booked up' };

/** Pick a day from the next two weeks, then a time on that day. Times are shop (Manila) time. */
export default function SlotPicker({ type, value, onChange }) {
  const days = useApi('/appointments/days', { type, days: 14 });
  const [date, setDate] = useState(null);
  const firstOpen = days.data?.days.find((d) => d.available > 0)?.date;
  const selected = date ?? firstOpen;
  const slots = useApi(selected ? '/appointments/slots' : null, { type, date: selected });

  if (days.loading) return <Spinner label="Loading open days" />;
  if (days.error) return <ErrorBlock message={days.error} onRetry={days.reload} />;

  return (
    <div className="space-y-5">
      <fieldset className="min-w-0">{/* a fieldset otherwise widens to its content, so the day row could not scroll */}
        <legend className="mb-2 text-sm font-semibold text-tag">Day</legend>
        <div className="relative flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">{/* relative: keeps the screen-reader labels inside the scroll area */}
          {days.data.days.map((d) => {
            const { weekday, day, month } = shopDay(d.date);
            const bookable = d.available > 0;
            return (
              <button key={d.date} type="button" disabled={!bookable} aria-pressed={selected === d.date}
                onClick={() => { setDate(d.date); onChange(null); }}
                className={`flex w-16 shrink-0 flex-col items-center rounded-tag border py-2 text-center transition-colors disabled:cursor-not-allowed ${
                  selected === d.date ? 'border-tag bg-tag text-tag-ink' : bookable ? 'border-line text-tag hover:border-glass/50' : 'border-line/50 text-mute/60'}`}>
                <span className="text-xs font-semibold uppercase">{weekday}</span>
                <span className="font-condensed text-xl font-extrabold leading-tight tabular sm:text-2xl">{day}</span>
                <span className="text-xs">{month}</span>
                <span className="sr-only">{bookable ? `, ${d.available} times open` : `, ${REASON[d.closedReason ?? d.unavailableReason]}`}</span>
                {!bookable && <span aria-hidden="true" className="mt-0.5 text-[10px]">{REASON[d.closedReason ?? d.unavailableReason]}</span>}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-tag">Time (Manila)</legend>
        {!selected && <p className="text-mute">No open days in the next two weeks. Please contact us.</p>}
        {slots.loading && selected && <Spinner label="Loading times" />}
        {slots.error && <ErrorBlock message={slots.error} onRetry={slots.reload} />}
        {slots.data && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {slots.data.slots.map((s) => (
              <button key={s.startsAt} type="button" disabled={!s.available} aria-pressed={value === s.startsAt}
                onClick={() => onChange(s.startsAt)}
                className={`rounded-tag border px-2 py-2.5 font-semibold tabular transition-colors disabled:cursor-not-allowed disabled:border-line/50 disabled:text-mute/50 disabled:line-through ${
                  value === s.startsAt ? 'border-tag bg-tag text-tag-ink' : 'border-line text-tag hover:border-glass/50'}`}>
                {s.time}
                <span className="sr-only">{s.available ? '' : s.remaining === 0 ? ' (fully booked)' : ' (too soon)'}</span>
              </button>
            ))}
          </div>
        )}
      </fieldset>
    </div>
  );
}

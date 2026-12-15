import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useApi } from '../lib/useApi.js';
import { shopDateLong } from '../lib/format.js';
import { ErrorBlock, Spinner } from './ui.jsx';

const REASON = { closed: 'Closed', holiday: 'Holiday', past: 'Past', too_far: 'Not open yet', too_soon: 'No times left', full: 'Booked up' };
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS = 60; // how far ahead the calendar reaches (the server allows up to 60)
const glass = 'rounded-3xl border border-gold/25 bg-gradient-to-b from-shelf-2/90 to-shelf/80 shadow-[0_0_48px_-16px_rgb(214_178_110/0.3)]';
const gold = 'bg-gradient-to-r from-gold to-gold-2/80 text-tag-ink shadow-[0_0_20px_-6px_rgb(214_178_110/0.7)]';

/** "2026-12" → the month's name, and the dates to draw: blanks before the 1st, then each day as YYYY-MM-DD. */
function monthCells(ym) {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const name = first.toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const cells = [...Array(first.getUTCDay()).fill(null), ...Array.from({ length: count }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)];
  return { name, cells };
}

/** A month calendar of open days, then the times on the chosen day. Times are shop (Manila) time. */
export default function SlotPicker({ type, value, onChange }) {
  const days = useApi('/appointments/days', { type, days: DAYS });
  const [date, setDate] = useState(null);
  const [month, setMonth] = useState(null);
  const byDate = Object.fromEntries((days.data?.days ?? []).map((d) => [d.date, d]));
  const firstOpen = days.data?.days.find((d) => d.available > 0)?.date;
  const selected = date ?? firstOpen;
  const slots = useApi(selected ? '/appointments/slots' : null, { type, date: selected });

  if (days.loading) return <Spinner label="Loading open days" />;
  if (days.error) return <ErrorBlock message={days.error} onRetry={days.reload} />;

  const months = [...new Set(days.data.days.map((d) => d.date.slice(0, 7)))];
  const shown = month ?? (selected ?? days.data.days[0].date).slice(0, 7);
  const at = months.indexOf(shown);
  const { name, cells } = monthCells(shown);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <fieldset className={`${glass} min-w-0 rounded-2xl p-2.5 sm:rounded-3xl sm:p-5`}>
        <legend className="sr-only">Day</legend>
        <div className="mb-2 flex items-center justify-between gap-2 sm:mb-3">
          <button type="button" onClick={() => setMonth(months[at - 1])} disabled={at <= 0} aria-label="Previous month"
            className="grid size-7 place-items-center rounded-full border border-gold/40 sm:size-9 text-gold transition-colors hover:bg-gold/10 disabled:border-line disabled:text-mute/40">
            <ChevronLeft className="size-4 sm:size-5" aria-hidden="true" />
          </button>
          <p className="flex items-center gap-1.5 font-condensed text-sm font-extrabold uppercase text-tag sm:gap-2 sm:text-xl" aria-live="polite">
            <CalendarDays className="size-4 text-gold sm:size-5" aria-hidden="true" />{name}
          </p>
          <button type="button" onClick={() => setMonth(months[at + 1])} disabled={at >= months.length - 1} aria-label="Next month"
            className="grid size-7 place-items-center rounded-full border border-gold/40 sm:size-9 text-gold transition-colors hover:bg-gold/10 disabled:border-line disabled:text-mute/40">
            <ChevronRight className="size-4 sm:size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-0.5 sm:gap-1.5">
          {WEEK.map((w) => <span key={w} aria-hidden="true" className="pb-0.5 text-center text-[9px] font-semibold uppercase tracking-wide text-gold/70 sm:pb-1 sm:text-[11px] sm:tracking-wider">{w}</span>)}
          {cells.map((ymd, i) => {
            if (!ymd) return <span key={`blank-${i}`} aria-hidden="true" />;
            const d = byDate[ymd];
            const bookable = d?.available > 0;
            const on = selected === ymd;
            const why = d ? REASON[d.closedReason ?? d.unavailableReason] : ymd < days.data.days[0].date ? 'Past' : 'Not open yet';
            return (
              <button key={ymd} type="button" disabled={!bookable} aria-pressed={on} title={bookable ? `${d.available} times open` : why}
                onClick={() => { setDate(ymd); onChange(null); }}
                className={`relative mx-auto flex aspect-square w-full max-w-10 flex-col items-center justify-center rounded-lg text-xs font-medium tabular transition-colors sm:max-w-none sm:rounded-2xl sm:text-base sm:font-bold ${
                  on ? gold : bookable ? 'border border-gold/30 bg-gold/5 text-tag hover:border-gold hover:bg-gold/15' : 'cursor-not-allowed text-mute/35'}`}>
                {Number(ymd.slice(8))}
                {bookable && !on && <span aria-hidden="true" className="absolute bottom-0.5 size-1 rounded-full bg-gold sm:bottom-1.5" />}
                <span className="sr-only">{shopDateLong(`${ymd}T04:00:00Z`)}{bookable ? `, ${d.available} times open` : `, ${why}`}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-mute sm:mt-3 sm:gap-x-4 sm:text-xs">
          <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-gold" aria-hidden="true" />Open</span>
          <span className="inline-flex items-center gap-1.5"><span className={`size-3 rounded ${gold}`} aria-hidden="true" />Chosen</span>
          <span className="inline-flex items-center gap-1.5"><span className="text-mute/40" aria-hidden="true">12</span>Closed or full</span>
        </p>
      </fieldset>

      <fieldset className={`${glass} min-w-0 rounded-2xl p-2.5 sm:rounded-3xl sm:p-5`}>
        <legend className="sr-only">Time (Manila)</legend>
        <p className="mb-2 flex items-center gap-1.5 font-condensed text-sm font-extrabold uppercase text-tag sm:gap-2 sm:text-xl">
          <Clock className="size-4 text-gold sm:size-5" aria-hidden="true" />Time <span className="text-xs font-semibold normal-case text-mute">(Manila)</span>
        </p>
        {selected && <p className="mb-2 text-xs text-gold sm:mb-3 sm:text-sm">{shopDateLong(`${selected}T04:00:00Z`)}</p>}
        {!selected && <p className="text-mute">No open days in the next {DAYS} days. Please contact us.</p>}
        {slots.loading && selected && <Spinner label="Loading times" />}
        {slots.error && <ErrorBlock message={slots.error} onRetry={slots.reload} />}
        {slots.data && (
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-3 sm:gap-2">
            {slots.data.slots.map((s) => (
              <button key={s.startsAt} type="button" disabled={!s.available} aria-pressed={value === s.startsAt}
                onClick={() => onChange(s.startsAt)}
                className={`rounded-lg px-1 py-1.5 text-xs font-medium tabular sm:rounded-xl sm:px-2 sm:py-2.5 sm:text-sm sm:font-semibold transition-colors disabled:cursor-not-allowed disabled:border-line/50 disabled:text-mute/40 disabled:line-through ${
                  value === s.startsAt ? gold : 'border border-line text-tag hover:border-gold/60 hover:bg-gold/10'}`}>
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

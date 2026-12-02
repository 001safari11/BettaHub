import { useEffect, useRef } from 'react';
import { Trophy, X } from 'lucide-react';
import { AWARDS } from '../lib/awards.js';

/**
 * The shop's show wins in a pop-up over the page, opened from the showcase's trophy strip.
 * A native <dialog>: Esc closes it, focus stays inside while it is open, and a click on the dimmed backdrop closes it too.
 */
export default function AwardsDialog({ open, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      aria-labelledby="awards-title"
      className="awards-dialog m-auto max-h-[92svh] w-[min(56rem,94vw)] overflow-y-auto rounded-3xl border border-[#d6b26e]/35 bg-ink p-0 text-tag backdrop:bg-black/75 backdrop:backdrop-blur-sm">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-ink/95 px-5 py-4 backdrop-blur sm:px-7">
        <div>
          <p className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#d6b26e]">( Champion bloodlines )</p>
          <h2 id="awards-title" className="mt-1 flex items-center gap-2 font-condensed text-3xl font-extrabold uppercase leading-none sm:text-4xl">
            <Trophy className="size-6 text-[#d6b26e]" aria-hidden="true" />Winning history
          </h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close winning history" autoFocus
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-line text-glass transition-colors hover:border-[#d6b26e]/60 hover:text-tag">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-2">
        {AWARDS.map((a, k) => (
          <figure key={a.event} className="showcase-rise overflow-hidden rounded-2xl border border-glass/15 bg-shelf-2/70" style={{ animationDelay: `${k * 100}ms` }}>
            <img src={a.photo} alt={a.alt} className="aspect-[4/3] w-full bg-black object-contain" />
            <figcaption className="p-4">
              <span className="block font-condensed text-2xl font-extrabold uppercase leading-none text-tag">{a.event}</span>
              <span className="mt-3 flex flex-wrap gap-1.5">
                {a.titles.map((t) => (
                  <span key={t} className="rounded-full border border-[#d6b26e]/40 bg-[#d6b26e]/10 px-2.5 py-0.5 text-xs font-semibold text-[#d6b26e]">{t}</span>
                ))}
              </span>
              <span className="mt-3 block text-sm text-mute">{[`Owner ${a.owner}`, `Team ${a.team}`, a.groomer && `Groomer ${a.groomer}`, a.date].filter(Boolean).join(' · ')}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </dialog>
  );
}

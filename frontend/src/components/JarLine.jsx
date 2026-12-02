import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Jar from './art/Jar.jsx';
import LotTag from './LotTag.jsx';
import { lotNo } from '../lib/format.js';
import { useDemo } from '../lib/useDemo.js';

/**
 * The signature interaction: a shelf of jars. Choosing one switches the
 * photographer's light to it and swaps the hanging tag. Selection is carried by
 * light (a cross-fade), not by things sliding around. Arrow keys move along the line.
 */
export default function JarLine({ products, showcase = false }) {
  const demo = useDemo();
  const [index, setIndex] = useState(Math.floor(products.length / 2));
  const refs = useRef([]);
  const shelf = useRef(null);
  const n = products.length;
  const current = products[index];

  // On narrow screens the shelf scrolls sideways: keep the lit jar centred
  // above its tag. Only the shelf scrolls, never the page.
  useEffect(() => {
    const box = shelf.current;
    const jar = refs.current[index];
    if (!box || !jar || box.scrollWidth <= box.clientWidth) return;
    box.scrollTo({ left: jar.offsetLeft - (box.clientWidth - jar.offsetWidth) / 2, behavior: 'smooth' });
  }, [index]);

  const go = (i, focus = false) => {
    const next = (i + n) % n;
    setIndex(next);
    if (focus) refs.current[next]?.focus();
  };

  const onKey = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1, true); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1, true); }
  };

  const tagLeft = `clamp(13.5rem, ${((index + 0.5) / n) * 100}%, calc(100% - 13.5rem))`;

  return (
    <div>
      <div className="relative">
        <div ref={shelf} role="group" aria-label="Featured lots. Use the arrow keys to move along the shelf." onKeyDown={onKey}
          className="flex snap-x items-end gap-1 overflow-x-auto px-2 pb-1 pt-4 [scrollbar-width:none] sm:gap-3 sm:pt-6 lg:justify-between lg:overflow-visible lg:px-8">
          {products.map((p, i) => {
            const lit = i === index;
            return (
              <button
                key={p.id}
                ref={(el) => { refs.current[i] = el; }}
                type="button"
                aria-pressed={lit}
                aria-label={`${lotNo(p.lot)}, ${p.name}`}
                tabIndex={lit ? 0 : -1}
                onClick={() => go(i)}
                className={`relative shrink-0 snap-center ${lit ? 'w-32 sm:w-44 lg:w-48' : 'w-20 sm:w-24 lg:w-28'}`}
              >
                <Jar product={p} lit={lit} />
                <span className={`mt-2 block text-center font-condensed text-sm font-bold tracking-wider tabular transition-colors duration-500 ${lit ? 'text-tag' : 'text-mute'}`}>{lotNo(p.lot)}</span>
              </button>
            );
          })}
        </div>
        <div aria-hidden="true" className="h-px bg-gradient-to-r from-transparent via-glass/35 to-transparent" />
      </div>

      <div className="relative mt-3 sm:mt-5 lg:h-[19rem]">
        <div className="mx-auto w-full max-w-sm lg:absolute lg:top-0 lg:w-[27rem] lg:max-w-none lg:-translate-x-1/2" style={{ left: tagLeft }}>
          <div key={current.id} aria-live="polite" className="animate-[tag-in_600ms_var(--ease-out-expo)_both]">
            <LotTag product={current} size="lg" headingLevel={2} sample={demo} showcase={showcase} />
          </div>
        </div>
        <div className="mt-4 flex justify-center gap-2 lg:absolute lg:right-0 lg:top-0 lg:mt-0">
          <button type="button" onClick={() => go(index - 1)} className="inline-flex size-11 items-center justify-center rounded-tag border border-line text-tag hover:border-glass/50" aria-label="Previous lot"><ChevronLeft className="size-5" aria-hidden="true" /></button>
          <button type="button" onClick={() => go(index + 1)} className="inline-flex size-11 items-center justify-center rounded-tag border border-line text-tag hover:border-glass/50" aria-label="Next lot"><ChevronRight className="size-5" aria-hidden="true" /></button>
        </div>
      </div>
    </div>
  );
}

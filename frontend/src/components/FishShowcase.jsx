import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Calendar, Ruler, Trophy } from 'lucide-react';
import Jar from './art/Jar.jsx';
import { lotNo, SEX_LABEL, TAIL_LABEL } from '../lib/format.js';

const AUTOPLAY_MS = 7000;
const pad = (n) => String(n).padStart(2, '0');
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The home page's stage: one fish swims large in the centre on a lit ring, its name and details on the left,
 * the next fish waiting as cards on the right. Changing fish slides the stage in from the side it came from.
 * It moves on by itself every 7 seconds, except while the pointer or focus is on it, or under reduced motion.
 */
export default function FishShowcase({ products }) {
  const n = products.length;
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [paused, setPaused] = useState(false);
  const fish = products[index];
  const tail = TAIL_LABEL[fish.fish?.tail] ?? fish.fish?.tail ?? 'Betta';

  const go = (i, d) => { setDir(d); setIndex(((i % n) + n) % n); };
  const next = () => go(index + 1, 1);
  const prev = () => go(index - 1, -1);

  useEffect(() => {
    if (paused || n < 2 || reducedMotion()) return undefined;
    const t = setTimeout(() => go(index + 1, 1), AUTOPLAY_MS);
    return () => clearTimeout(t);
  }, [index, paused, n]); // eslint-disable-line react-hooks/exhaustive-deps

  const upcoming = Array.from({ length: Math.min(3, n - 1) }, (_, k) => (index + 1 + k) % n);
  const slide = { '--dir': dir };

  return (
    <div
      className="relative"
      onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      onKeyDown={(e) => { if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev(); }}
    >
      {/* The light: a warm cone behind the stage. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10"
        style={{ background: 'radial-gradient(ellipse 45% 55% at 52% 45%, rgb(214 178 110 / 0.22), rgb(214 178 110 / 0.06) 45%, transparent 72%)' }} />

      {/* The tail type, huge and faint, behind the fish. */}
      <p key={`word-${fish.id}`} aria-hidden="true" style={slide}
        className="showcase-word pointer-events-none absolute inset-x-0 top-[8%] select-none text-center font-condensed text-[22vw] font-extrabold uppercase leading-none text-tag lg:text-[13rem]">
        {tail}
      </p>


      <div className="grid items-center gap-8 lg:grid-cols-[1fr_auto_1fr] lg:gap-6">
        {/* Left: who this fish is. */}
        <div key={`text-${fish.id}`} aria-live="polite" className="relative order-2 lg:order-1">
          <p className="showcase-rise font-condensed text-sm font-bold uppercase tracking-[0.2em] text-[#d6b26e]" style={{ animationDelay: '0ms' }}>
            ( {tail} · {lotNo(fish.lot)} )
          </p>
          <h2 className="showcase-rise mt-3 font-condensed text-5xl font-extrabold uppercase leading-[0.9] text-tag sm:text-6xl" style={{ animationDelay: '80ms' }}>
            <Link to={`/shop/${fish.slug}`} className="hover:underline">{fish.name}</Link>
          </h2>
          <dl className="showcase-rise mt-5 flex flex-wrap gap-x-5 gap-y-1 text-sm" style={{ animationDelay: '160ms' }}>
            {[['Color', fish.fish?.color], ['Sex', SEX_LABEL[fish.fish?.sex]]].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex gap-1.5"><dt className="text-mute">{k}</dt><dd className="font-semibold text-glass">{v}</dd></div>
            ))}
          </dl>
          {fish.description && (
            <p className="showcase-rise mt-4 line-clamp-4 max-w-md text-mute" style={{ animationDelay: '240ms' }}>{fish.description}</p>
          )}
          <div className="showcase-rise mt-7 flex flex-wrap items-center gap-3" style={{ animationDelay: '320ms' }}>
            <Link to={`/shop/${fish.slug}`} className="inline-flex items-center gap-2 rounded-full bg-[#d6b26e] px-5 py-2.5 text-sm font-bold uppercase tracking-wider text-tag-ink transition-colors hover:bg-[#e3c68c]">
              View this betta <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link to="/shop" className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-glass transition-colors hover:border-glass/50">All lots</Link>
          </div>
        </div>

        {/* Centre: the fish, swimming in its frame on a lit ring. */}
        <div className="relative order-1 mx-auto w-60 sm:w-72 lg:order-2 lg:w-[22rem]">
          <div key={`fish-${fish.id}`} style={slide} className="showcase-fish relative z-10">
            <Link to={`/shop/${fish.slug}`} aria-label={`${fish.name}, ${lotNo(fish.lot)}`}><Jar product={fish} lit /></Link>
          </div>
          <svg aria-hidden="true" viewBox="0 0 400 80" className="absolute -bottom-7 left-1/2 w-[150%] -translate-x-1/2">
            <ellipse cx="200" cy="40" rx="190" ry="26" fill="none" stroke="#d6b26e" strokeOpacity="0.35" strokeWidth="1" />
            <ellipse cx="200" cy="40" rx="150" ry="18" fill="none" stroke="#d6b26e" strokeOpacity="0.6" strokeWidth="1.2" strokeDasharray="60 340" className="showcase-orbit" />
          </svg>
        </div>

        {/* Right: the fish waiting their turn. */}
        <div className="order-3 flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] lg:justify-end lg:overflow-visible">
          {upcoming.map((i, k) => (
            <button key={`${products[i].id}-${index}`} type="button" onClick={() => go(i, 1)}
              aria-label={`Show ${products[i].name}, ${lotNo(products[i].lot)}`}
              style={{ animationDelay: `${120 + k * 90}ms` }}
              className={`showcase-card group shrink-0 overflow-hidden rounded-2xl border border-glass/15 bg-shelf-2/70 p-2 text-left backdrop-blur transition-[border-color,transform] duration-300 hover:-translate-y-1 hover:border-[#d6b26e]/60 ${k === 0 ? 'w-36 lg:w-40' : 'w-28 lg:w-32 opacity-80'}`}>
              <div className="pointer-events-none"><Jar product={products[i]} /></div>
              <span className="mt-2 block truncate px-1 text-xs font-semibold text-glass">{products[i].name}</span>
              <span className="block px-1 font-condensed text-xs font-bold tracking-wider text-mute">{lotNo(products[i].lot)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom row: a way into the trophies, the counter and arrows, and two facts about this fish. */}
      <div className="mt-14 grid items-center gap-6 lg:grid-cols-[1fr_auto_1fr]">
        <a href="#winning-history" className="group relative hidden h-28 w-56 overflow-hidden rounded-2xl border border-glass/15 lg:block">
          <img src="/awards/bep-mindanao-2026.jpg" alt="" className="size-full object-cover opacity-70 transition-transform duration-700 group-hover:scale-105" />
          <span className="absolute inset-0 bg-gradient-to-t from-ink/90 to-transparent" />
          <span className="absolute bottom-3 left-3 flex items-center gap-2 font-condensed text-sm font-bold uppercase tracking-[0.15em] text-tag">
            <Trophy className="size-4 text-[#d6b26e]" aria-hidden="true" />Champion bloodlines
          </span>
        </a>

        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center gap-3 font-condensed text-sm font-bold tracking-widest text-glass tabular">
            <span>( {pad(index + 1)}</span>
            <span className="relative h-px w-24 bg-line">
              <span key={`bar-${index}-${paused}`} className={`absolute inset-y-0 left-0 bg-[#d6b26e] ${paused ? 'w-full' : 'showcase-progress'}`} style={{ animationDuration: `${AUTOPLAY_MS}ms` }} />
            </span>
            <span>{pad(n)} )</span>
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={prev} aria-label="Previous fish" className="inline-flex h-10 w-14 items-center justify-center rounded-xl bg-[#d6b26e] text-tag-ink transition-[background-color,transform] hover:bg-[#e3c68c] active:translate-y-px"><ArrowLeft className="size-5" aria-hidden="true" /></button>
            <button type="button" onClick={next} aria-label="Next fish" className="inline-flex h-10 w-14 items-center justify-center rounded-xl bg-[#d6b26e] text-tag-ink transition-[background-color,transform] hover:bg-[#e3c68c] active:translate-y-px"><ArrowRight className="size-5" aria-hidden="true" /></button>
          </div>
        </div>

        <div key={`facts-${fish.id}`} className="flex justify-center gap-3 lg:justify-end">
          {[[Ruler, fish.fish?.sizeCm && `${fish.fish.sizeCm} cm`, 'Body size'], [Calendar, fish.fish?.ageMonths && `${fish.fish.ageMonths} mo`, 'Age']].filter(([, v]) => v).map(([Icon, v, label], k) => (
            <div key={label} className="showcase-rise w-32 rounded-2xl border border-glass/15 bg-shelf-2/70 p-4 backdrop-blur" style={{ animationDelay: `${200 + k * 80}ms` }}>
              <Icon className="size-5 text-[#d6b26e]" aria-hidden="true" />
              <p className="mt-3 font-condensed text-3xl font-extrabold text-tag tabular">{v}</p>
              <p className="text-sm text-mute">{label}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

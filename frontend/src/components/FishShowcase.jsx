import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Calendar, Ruler, Trophy } from 'lucide-react';
import Jar from './art/Jar.jsx';
import AwardsDialog from './AwardsDialog.jsx';
import { lotNo, SEX_LABEL, TAIL_LABEL } from '../lib/format.js';
import { AWARDS } from '../lib/awards.js';

const bestOfShow = AWARDS.filter((a) => a.titles.includes('Best of Show')).length;

const AUTOPLAY_MS = 7000;
const pad = (n) => String(n).padStart(2, '0');
// [left %, size, seconds to rise, head start]: uneven on purpose, so the bubbles never rise in step.
const BUBBLES = [[6, 6, 11, 2], [18, 10, 14, 7], [31, 5, 9, 4], [47, 8, 13, 10], [58, 4, 10, 1], [69, 12, 16, 5], [80, 6, 12, 8], [92, 9, 15, 3]];
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The home page's stage, a slideshow: every fish stands in one line of frames; the chosen one is large, lit and
 * glowing on a gold ring, its name and details on the left, the rest wait in smaller frames to its right.
 * It moves on by itself every 7 seconds, except while the pointer or focus is on it, or under reduced motion.
 */
export default function FishShowcase({ products }) {
  const n = products.length;
  // An endless loop: the line holds every fish twice, so fish 1 already waits after fish 8. `pos` is the place in
  // that doubled line; once it moves into the second copy, it jumps unseen (`snap`, no motion) to the same fish in the first.
  const line = n > 1 ? [...products, ...products] : products;
  const [pos, setPos] = useState(0);
  const [snap, setSnap] = useState(false);
  const [dir, setDir] = useState(1);
  const [paused, setPaused] = useState(false);
  const [awardsOpen, setAwardsOpen] = useState(false);
  const index = pos % n;
  const fish = products[index];
  const tail = TAIL_LABEL[fish.fish?.tail] ?? fish.fish?.tail ?? 'Betta';

  const go = (p, d) => { setDir(d); setSnap(false); setPos(p); };
  const next = () => n > 1 && go(pos + 1, 1);
  const prev = () => {
    if (n < 2) return;
    if (pos > 0) { go(pos - 1, -1); return; }
    // Before fish 1: jump unseen to its copy, then step back to fish 8 with the usual motion.
    setSnap(true); setPos(n);
    requestAnimationFrame(() => requestAnimationFrame(() => go(n - 1, -1)));
  };

  useEffect(() => {
    if (pos < n) return undefined;
    const t = setTimeout(() => { setSnap(true); setPos(pos - n); }, 950); // after the 900 ms slide
    return () => clearTimeout(t);
  }, [pos, n]);

  useEffect(() => {
    if (paused || awardsOpen || n < 2 || reducedMotion()) return undefined;
    const t = setTimeout(() => go(pos + 1, 1), AUTOPLAY_MS);
    return () => clearTimeout(t);
  }, [pos, paused, awardsOpen, n]); // eslint-disable-line react-hooks/exhaustive-deps

  const slide = { '--dir': dir };

  // The counter above the arrows: under the fish on phones and tablets, in the bottom row on wide screens.
  const controls = (
    <div className="flex flex-col items-center justify-center gap-2 lg:gap-3">
      <div className="flex items-center gap-1.5 font-condensed text-sm font-bold tracking-widest text-mute tabular sm:gap-2 sm:text-base lg:gap-3">
        <span>( <span className="text-lg text-[#d6b26e] sm:text-2xl">{pad(index + 1)}</span></span>
        <span className="relative h-0.5 w-8 overflow-hidden rounded-full bg-line sm:w-12 lg:w-28">
          <span key={`bar-${index}-${paused}`} className={`absolute inset-y-0 left-0 bg-[#d6b26e] ${paused ? 'w-full' : 'showcase-progress'}`} style={{ animationDuration: `${AUTOPLAY_MS}ms` }} />
        </span>
        <span>{pad(n)} )</span>
      </div>
      <div className="flex gap-3">
        <button type="button" onClick={prev} aria-label="Previous fish" className="inline-flex h-8 w-10 items-center sm:h-9 sm:w-11 lg:h-10 lg:w-14 justify-center rounded-xl bg-[#d6b26e] text-tag-ink transition-[background-color,transform] hover:bg-[#e3c68c] active:translate-y-px"><ArrowLeft className="size-5" aria-hidden="true" /></button>
        <button type="button" onClick={next} aria-label="Next fish" className="inline-flex h-8 w-10 items-center sm:h-9 sm:w-11 lg:h-10 lg:w-14 justify-center rounded-xl bg-[#d6b26e] text-tag-ink transition-[background-color,transform] hover:bg-[#e3c68c] active:translate-y-px"><ArrowRight className="size-5" aria-hidden="true" /></button>
      </div>
    </div>
  );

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

      {/* A few bubbles drift up through the light, as in a tank. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        {BUBBLES.map(([left, size, dur, delay]) => (
          <span key={left} className="showcase-bubble absolute bottom-0 rounded-full border border-[#d6b26e]/40 bg-[#d6b26e]/10"
            style={{ left: `${left}%`, width: size, height: size, animationDuration: `${dur}s`, animationDelay: `-${delay}s` }} />
        ))}
      </div>

      {/* The tail type, huge and drawn in a thin gold outline, behind the fish. */}
      <p key={`word-${fish.id}`} aria-hidden="true" style={slide}
        className="showcase-word pointer-events-none absolute inset-x-0 top-[8%] select-none text-center font-condensed text-[18vw] sm:text-[22vw] font-extrabold uppercase leading-none text-transparent [-webkit-text-stroke:1.5px_rgb(214_178_110_/_0.28)] lg:text-[13rem]">
        {tail}
      </p>


      {/* The same layout on every screen, as on desktop: the fish's details on the left, the slideshow on the right. */}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-center gap-3 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-10">
        {/* Left: who this fish is. */}
        <div key={`text-${fish.id}`} aria-live="polite" className="relative">
          <p className="showcase-rise font-condensed text-[10px] font-bold uppercase tracking-[0.15em] text-[#d6b26e] sm:text-sm sm:tracking-[0.2em]" style={{ animationDelay: '0ms' }}>
            ( {tail} · {lotNo(fish.lot)} )
          </p>
          <h2 className="showcase-rise mt-1 font-condensed text-2xl [@media(max-height:600px)]:text-xl sm:mt-1.5 sm:text-4xl font-extrabold lg:mt-3 lg:text-5xl xl:text-6xl uppercase leading-[0.9] text-tag" style={{ animationDelay: '80ms' }}>
            <Link to={`/shop/${fish.slug}`} className="hover:underline">{fish.name}</Link>
          </h2>
          <dl className="showcase-rise mt-2 flex flex-wrap gap-1 text-[10px] sm:mt-3 sm:gap-1.5 sm:text-xs lg:mt-5 lg:gap-2 lg:text-sm" style={{ animationDelay: '160ms' }}>
            {[['Tail', tail], ['Color', fish.fish?.color], ['Sex', SEX_LABEL[fish.fish?.sex]]]
              .filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex max-w-full gap-1 rounded-full border border-[#d6b26e]/30 bg-[#d6b26e]/5 px-2 py-0.5 sm:gap-1.5 sm:px-2.5 lg:px-3 lg:py-1">
                <dt className="text-[#d6b26e]">{k}</dt><dd className="truncate font-semibold text-tag">{v}</dd>
              </div>
            ))}
          </dl>
          {fish.description && (
            <p className="showcase-rise mt-2 line-clamp-3 max-w-md text-[11px] leading-snug text-mute sm:mt-2.5 sm:text-sm sm:leading-normal lg:mt-4 lg:text-base" style={{ animationDelay: '240ms' }}>{fish.description.split(/\n\s*\n/)[0]}</p>
          )}
          <div className="showcase-rise mt-3 flex flex-wrap items-center gap-1.5 sm:mt-3.5 sm:gap-2 lg:mt-6 lg:gap-3" style={{ animationDelay: '320ms' }}>
            <Link to={`/shop/${fish.slug}`} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#d6b26e] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-tag-ink transition-colors hover:bg-[#e3c68c] sm:gap-2 sm:px-4 sm:py-2 sm:text-xs lg:px-5 lg:py-2.5 lg:text-sm">
              View this betta <ArrowRight className="size-3 sm:size-4" aria-hidden="true" />
            </Link>
            <Link to="/shop" className="whitespace-nowrap rounded-full border border-line px-3 py-1.5 text-[10px] font-semibold text-glass transition-colors hover:border-glass/50 sm:px-4 sm:py-2 sm:text-xs lg:px-5 lg:py-2.5 lg:text-sm">All lots</Link>
          </div>
        </div>

        {/* Right: every fish in one line, a slideshow. The line slides left so the chosen fish stands first,
            large and lit on its ring; the rest wait in smaller frames after it. */}
        <div className="relative overflow-hidden pb-7 pt-1"
          style={{ maskImage: 'linear-gradient(to right, #000 85%, transparent)' }}>
          <ol className={`showcase-track flex items-center ${snap ? 'showcase-snap' : ''}`} style={{ '--i': pos }}>
            {line.map((p, i) => {
              const on = i === pos;
              return (
                <li key={`${p.id}-${i}`} aria-current={on || undefined}
                  className={`showcase-slide relative shrink-0 ${on ? 'showcase-slide-on' : ''} ${i < pos ? 'opacity-0' : on ? 'opacity-100' : 'opacity-75 hover:opacity-100'}`}>
                  {on && <div aria-hidden="true" className="showcase-glow absolute inset-[2%] rounded-[2.5rem] bg-[radial-gradient(closest-side,rgb(214_178_110_/_0.14),transparent)] blur-2xl" />}
                  {on ? (
                    <Link to={`/shop/${p.slug}`} aria-label={`${p.name}, ${lotNo(p.lot)}`} className="relative z-10 block"><Jar product={p} lit /></Link>
                  ) : (
                    <button type="button" onClick={() => go(i, i > pos ? 1 : -1)} aria-label={`Show ${p.name}, ${lotNo(p.lot)}`}
                      className="block w-full rounded-xl border border-glass/15 bg-shelf-2/70 p-1.5 text-left lg:rounded-2xl lg:p-2 backdrop-blur transition-[border-color,transform] duration-300 hover:-translate-y-1 hover:border-[#d6b26e]/60">
                      <span className="pointer-events-none block"><Jar product={p} /></span>
                      <span className="mt-1.5 block truncate px-0.5 text-[11px] font-semibold leading-tight text-tag sm:text-xs lg:mt-2 lg:px-1 lg:text-sm">{p.name}</span>
                      <span className="mt-0.5 block truncate px-0.5 font-condensed text-[10px] font-bold uppercase leading-tight tracking-wide text-[#d6b26e] lg:px-1 lg:text-xs lg:tracking-wider">{lotNo(p.lot)} · {TAIL_LABEL[p.fish?.tail] ?? p.fish?.tail ?? ''}</span>
                    </button>
                  )}
                  {on && (
                    <svg aria-hidden="true" viewBox="0 0 400 80" className="absolute -bottom-7 left-1/2 w-[140%] -translate-x-1/2">
                      <ellipse cx="200" cy="40" rx="190" ry="26" fill="none" stroke="#d6b26e" strokeOpacity="0.35" strokeWidth="1" />
                      <ellipse cx="200" cy="40" rx="150" ry="18" fill="none" stroke="#d6b26e" strokeOpacity="0.6" strokeWidth="1.2" strokeDasharray="60 340" className="showcase-orbit" />
                    </svg>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="mt-6 lg:hidden">{controls}</div>
        </div>
      </div>

      {/* Bottom row: a way into the trophies, the counter and arrows, and two facts about this fish. */}
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-stretch gap-2 [@media(max-height:600px)]:mt-2.5 sm:gap-3 lg:mt-6 lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-6">
        {/* The trophy card: both show photos and what they won. */}
        <button type="button" onClick={() => setAwardsOpen(true)} aria-haspopup="dialog" className="group flex min-w-0 items-center gap-2 rounded-xl border border-[#d6b26e]/35 bg-gradient-to-r from-[#d6b26e]/15 via-shelf-2/70 to-shelf-2/70 p-1.5 pr-2 text-left backdrop-blur transition-colors hover:border-[#d6b26e]/70 sm:gap-3 sm:rounded-2xl sm:p-2 sm:pr-3 lg:w-[22rem] lg:p-2.5">
          <span className="flex shrink-0 -space-x-3">
            {AWARDS.slice(0, 2).map((a, k) => (
              <img key={a.photo} src={a.photo} alt="" className={`${k ? 'hidden sm:block' : ''} size-8 rounded-lg border-2 border-ink object-cover transition-transform duration-500 group-hover:scale-105 sm:size-11 sm:rounded-xl lg:size-14`} />
            ))}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1 whitespace-nowrap font-condensed text-[10px] font-bold uppercase tracking-normal text-tag sm:gap-1.5 sm:text-sm sm:tracking-[0.12em] lg:text-base">
              <Trophy className="size-3 shrink-0 text-[#d6b26e] sm:size-4" aria-hidden="true" />Champion bloodlines
            </span>
            <span className="mt-0.5 line-clamp-2 block text-[10px] leading-snug text-[#d6b26e] sm:text-xs lg:text-sm">{bestOfShow}× Best of Show · {AWARDS.map((a) => a.short).join(', ')}</span>
          </span>
          <ArrowRight className="ml-auto hidden size-4 shrink-0 text-[#d6b26e] transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden="true" />
        </button>

        <div className="hidden lg:block">{controls}</div>

        <div key={`facts-${fish.id}`} className="flex gap-2 lg:justify-end lg:gap-3">
          {[[Ruler, fish.fish?.sizeCm && `${fish.fish.sizeCm} cm`, 'Body size'], [Calendar, fish.fish?.ageMonths && `${fish.fish.ageMonths} mo`, 'Age']].filter(([, v]) => v).map(([Icon, v, label], k) => (
            <div key={label} className="showcase-rise w-16 rounded-xl border border-glass/15 bg-shelf-2/70 p-2 backdrop-blur sm:w-24 sm:p-3 lg:w-32 lg:rounded-2xl lg:p-4" style={{ animationDelay: `${200 + k * 80}ms` }}>
              <Icon className="size-3.5 text-[#d6b26e] sm:size-5" aria-hidden="true" />
              <p className="mt-1 whitespace-nowrap font-condensed text-base font-extrabold text-tag tabular sm:mt-1.5 sm:text-2xl lg:mt-3 lg:text-3xl">{v}</p>
              <p className="text-[10px] text-mute sm:text-xs lg:text-sm">{label}</p>
            </div>
          ))}
        </div>
      </div>
      <AwardsDialog open={awardsOpen} onClose={() => setAwardsOpen(false)} />
    </div>
  );
}

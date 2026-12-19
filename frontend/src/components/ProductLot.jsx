import { Link } from 'react-router-dom';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import BettaArt from './art/BettaArt.jsx';
import SupplyArt from './art/SupplyArt.jsx';
import { useCart } from '../context/CartContext.jsx';
import { lotNo, peso, SEX_LABEL, TAIL_LABEL } from '../lib/format.js';

/**
 * A lot as a photo card: a wide picture across the top (the lot's photo, shot on black, or its drawing on dark
 * water), then the gold lot line, a few details as chips, the price and a gold button. Fish open their page
 * (each is one of a kind, seen before it is bought); supplies go straight into the cart. A lot that is gone
 * carries a Sold mark on its picture. Used in every product grid: the shop, related lots and the home page.
 */
export default function ProductLot({ product: p, headingLevel = 3, delay = 0 }) {
  const { add } = useCart();
  const H = `h${headingLevel}`;
  const fish = p.type === 'fish';
  const f = p.fish ?? {};
  const to = `/shop/${p.slug}`;
  const chips = fish
    ? [SEX_LABEL[f.sex], f.sizeCm && `${f.sizeCm} cm`, f.ageMonths && `${f.ageMonths} mo`].filter(Boolean)
    : [p.category?.name, p.supply?.unit].filter(Boolean);
  const chip = 'shrink-0 rounded border border-line bg-ink/60 px-1 py-px text-[9px] leading-tight text-glass sm:px-1.5 sm:py-0.5 sm:text-[10px]';
  const button = 'inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-gold px-1.5 py-0.5 text-[10px] font-bold text-tag-ink transition-colors hover:bg-gold-2 disabled:cursor-not-allowed disabled:bg-line disabled:text-mute sm:px-2 sm:py-1 sm:text-[11px]';
  return (
    <article className="showcase-rise group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-shelf transition-[border-color,transform] duration-500 ease-[var(--ease-out-expo)] hover:-translate-y-1 hover:border-gold/50" style={{ animationDelay: `${delay}ms` }}>
      <Link to={to} tabIndex={-1} aria-hidden="true" className="relative block aspect-[16/11] overflow-hidden bg-[radial-gradient(ellipse_70%_70%_at_50%_45%,#0f2a3a,#05090c_75%)]">
        {p.photo ? (
          <img src={p.photo} alt="" loading="lazy" className={`size-full transition-transform duration-700 group-hover:scale-105 ${fish ? 'object-cover' : 'object-contain p-3'}`} />
        ) : (
          <span className="grid size-full place-items-center">
            {fish
              ? <BettaArt art={p.art} tail={f.tail} sex={f.sex} className="fin-beat w-[72%] brightness-110 transition-transform duration-700 group-hover:scale-105" />
              : <SupplyArt icon={p.supply?.icon} className="w-[55%] text-glass/80" />}
          </span>
        )}
        {!p.inStock && <span className="absolute left-2 top-2 rounded-full bg-gradient-to-r from-gold to-gold-2/80 px-2 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-wider text-tag-ink shadow sm:text-[11px]">Sold</span>}
      </Link>
      <div className="flex flex-1 flex-col gap-1 p-2 sm:gap-1.5 sm:p-2.5">
        <H className="truncate font-condensed text-[10px] font-bold uppercase tracking-[0.1em] text-gold sm:text-xs" title={p.name}>
          <Link to={to} className="hover:underline">
            {fish ? <>{lotNo(p.lot)} · {TAIL_LABEL[f.tail] ?? f.tail}<span className="sr-only">: {p.name}</span></> : p.name}
          </Link>
        </H>
        {chips.length > 0 && <ul className="flex gap-1 overflow-hidden">{chips.map((c) => <li key={c} className={chip}>{c}</li>)}</ul>}
        <div className="mt-auto flex items-center justify-between gap-1.5 pt-1">
          <span className="font-condensed text-sm font-extrabold text-tag tabular sm:text-base">{peso(p.price)}</span>
          {fish ? (
            <Link to={to} className={button}>
              View<span className="max-sm:sr-only"> Betta</span><span className="sr-only">: {p.name}</span><ArrowRight className="size-2.5 sm:size-3" aria-hidden="true" />
            </Link>
          ) : (
            <button type="button" onClick={() => add(p)} disabled={!p.inStock} className={button}>
              <ShoppingBag className="size-2.5 sm:size-3" aria-hidden="true" />{p.inStock ? 'Add' : 'Sold out'}<span className="sr-only">: {p.name}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

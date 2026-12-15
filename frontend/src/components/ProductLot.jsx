import { Link } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import Jar from './art/Jar.jsx';
import { StockLine, specRows } from './LotTag.jsx';
import { useCart } from '../context/CartContext.jsx';
import { lotNo, peso } from '../lib/format.js';

/**
 * A lot as a glass card in the showcase style: its frame on top, then the gold lot label, name, the main details,
 * price and stock, and the red Add to cart. Used in every product grid (shop, related lots, the starter kit).
 */
export default function ProductLot({ product: p, headingLevel = 3 }) {
  const { add } = useCart();
  const H = `h${headingLevel}`;
  const details = specRows(p).map(([, v]) => v).filter(Boolean).slice(0, 3).join(' · ');
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-3xl border border-gold/20 bg-gradient-to-b from-shelf-2/90 to-shelf/80 p-3 transition-[border-color,transform,box-shadow] duration-500 ease-[var(--ease-out-expo)] hover:-translate-y-1 hover:border-gold/60 hover:shadow-[0_0_40px_-12px_rgb(214_178_110/0.45)] sm:p-4">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-700 group-hover:opacity-100"
        style={{ background: 'radial-gradient(ellipse 70% 45% at 50% 28%, rgb(214 178 110 / 0.18), transparent 70%)' }} />
      <Link to={`/shop/${p.slug}`} tabIndex={-1} aria-hidden="true" className="relative mx-auto block w-3/4 max-w-[11rem]"><Jar product={p} /></Link>
      <div className="relative mt-3 flex items-baseline justify-between gap-2">
        <span className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#d6b26e]">( {lotNo(p.lot)} )</span>
      </div>
      <H className="relative mt-1 font-condensed text-base font-extrabold uppercase leading-tight text-tag sm:text-lg">
        <Link to={`/shop/${p.slug}`} className="hover:underline">{p.name}</Link>
      </H>
      {details && <p className="relative mt-1 line-clamp-2 text-sm text-mute">{details}</p>}
      <div className="relative mt-auto flex items-end justify-between gap-3 pt-3">
        <span className="font-condensed text-xl font-extrabold text-tag tabular sm:text-2xl">{peso(p.price)}</span>
        <span className="text-sm"><StockLine stock={p.stock} /></span>
      </div>
      <button type="button" onClick={() => add(p)} disabled={!p.inStock}
        className="relative mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-gold to-gold-2/80 py-2.5 text-sm font-bold text-tag-ink transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:bg-none disabled:bg-line disabled:text-mute sm:text-base">
        <ShoppingBag className="size-4" aria-hidden="true" />
        {p.inStock ? 'Add to cart' : 'Sold out'}
        <span className="sr-only">: {p.name}</span>
      </button>
    </article>
  );
}

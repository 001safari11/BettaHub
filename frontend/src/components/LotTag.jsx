import { CheckCircle2, CircleSlash, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { lotNo, peso, SEX_LABEL, TAIL_LABEL } from '../lib/format.js';

export function StockLine({ stock, dark = false }) {
  const muted = dark ? 'text-tag-mute' : 'text-mute';
  if (stock === 0) return <span className={`inline-flex items-center gap-1.5 font-semibold ${dark ? 'text-[#b3261e]' : 'text-bid-text'}`}><CircleSlash className="size-4" aria-hidden="true" />Sold out</span>;
  if (stock <= 3) return <span className={`inline-flex items-center gap-1.5 font-semibold ${dark ? 'text-[#8a5a00]' : 'text-warn'}`}><CheckCircle2 className="size-4" aria-hidden="true" />Only {stock} left</span>;
  return <span className={`inline-flex items-center gap-1.5 ${muted}`}><CheckCircle2 className="size-4" aria-hidden="true" />{stock} in stock</span>;
}

export function specRows(p) {
  if (p.type === 'fish' && p.fish) {
    return [
      ['Tail', TAIL_LABEL[p.fish.tail] ?? p.fish.tail],
      ['Color', p.fish.color],
      ['Sex', SEX_LABEL[p.fish.sex]],
      ['Age', `${p.fish.ageMonths} months`],
      ['Size', `${p.fish.sizeCm} cm`],
    ];
  }
  return [['Category', p.category?.name], ['Unit', p.supply?.unit]];
}

/**
 * The white paper tag that hangs under a jar: lot number, name, specs, price,
 * stock and the buy action. `size="lg"` is the lit hero tag; `sample` marks it as demo data.
 * `showcase` swaps price, stock and the buy action for the description (the home page shows fish, not prices).
 */
export default function LotTag({ product, size = 'md', headingLevel = 3, sample = false, showcase = false }) {
  const { add } = useCart();
  const H = `h${headingLevel}`;
  const lg = size === 'lg';
  return (
    <div className={`relative rounded-tag bg-tag text-tag-ink shadow-tag ${lg ? 'p-5' : 'p-4'}`}>
      <span aria-hidden="true" className="absolute -top-2 left-1/2 size-3 -translate-x-1/2 rounded-full border-2 border-glass/60 bg-ink" />
      <div className="flex items-baseline justify-between gap-3">
        <span className={`font-condensed font-extrabold tracking-wide tabular ${lg ? 'text-2xl' : 'text-lg'}`}>{lotNo(product.lot)}</span>
        <span className="text-xs font-semibold uppercase tracking-wider text-tag-mute">
          {lg && sample && <span className="mr-2 rounded-full border border-[#8a5a00]/50 px-2 py-0.5 normal-case tracking-normal text-[#8a5a00]">Sample listing</span>}
          {product.sku}
        </span>
      </div>
      <H className={`mt-1 font-bold leading-tight ${lg ? 'text-2xl' : 'text-base'}`}>
        <Link to={`/shop/${product.slug}`} className="hover:underline">{product.name}</Link>
      </H>
      <dl className={`mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-y border-tag-ink/15 py-2.5 ${lg ? 'grid-cols-[auto_1fr_auto_1fr] text-sm' : 'text-[13px]'}`}>
        {specRows(product).filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-tag-mute">{k}</dt><dd className="font-semibold">{v}</dd></div>
        ))}
      </dl>
      {showcase ? (
        <>
          {product.description && <p className={`mt-3 line-clamp-4 text-tag-ink/80 ${lg ? 'text-[15px]' : 'text-[13px]'}`}>{product.description}</p>}
          <Link to={`/shop/${product.slug}`} className="mt-3 inline-block text-sm font-semibold underline decoration-tag-ink/30 underline-offset-4 hover:decoration-tag-ink">
            View details<span className="sr-only">: {product.name}</span>
          </Link>
        </>
      ) : (
        <>
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className={`font-condensed font-extrabold tabular ${lg ? 'text-4xl' : 'text-2xl'}`}>{peso(product.price)}</span>
            <StockLine stock={product.stock} dark />
          </div>
          <button
            type="button"
            data-primary-action={lg ? '' : undefined}
            onClick={() => add(product)}
            disabled={!product.inStock}
            className={`mt-3 inline-flex w-full items-center justify-center gap-2 rounded-tag bg-bid font-semibold text-white transition-colors hover:bg-bid-hover disabled:cursor-not-allowed disabled:bg-tag-ink/15 disabled:text-tag-mute ${lg ? 'py-3 text-lg' : 'py-2.5'}`}
          >
            <ShoppingBag className="size-4" aria-hidden="true" />
            {product.inStock ? 'Add to cart' : 'Sold out'}
            <span className="sr-only">: {product.name}</span>
          </button>
        </>
      )}
    </div>
  );
}

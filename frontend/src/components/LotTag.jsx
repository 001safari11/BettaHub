import { CheckCircle2, CircleSlash } from 'lucide-react';
import { SEX_LABEL, TAIL_LABEL } from '../lib/format.js';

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

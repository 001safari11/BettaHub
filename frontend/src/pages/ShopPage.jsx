import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, CreditCard, Fish, Search, ShoppingBag, SlidersHorizontal, X } from 'lucide-react';
import { useApi } from '../lib/useApi.js';
import { SEX_LABEL, TAIL_LABEL } from '../lib/format.js';
import ProductLot from '../components/ProductLot.jsx';
import { EmptyBlock, ErrorBlock, LotSkeletons, SampleNote } from '../components/ui.jsx';
import { useDemo } from '../lib/useDemo.js';

const SORTS = [
  ['lot', 'Lot number'],
  ['newest', 'Newest'],
  ['best-selling', 'Best selling'],
  ['price-asc', 'Price: low to high'],
  ['price-desc', 'Price: high to low'],
];
const FILTER_KEYS = ['category', 'type', 'tail', 'sex', 'inStock', 'search'];
const LIMIT = 12;
const glass = 'rounded-3xl border border-gold/25 bg-gradient-to-b from-shelf-2/90 to-shelf/80 shadow-[0_0_48px_-16px_rgb(214_178_110/0.3)]';
const gold = 'bg-gradient-to-r from-gold to-gold-2/80 text-tag-ink shadow-[0_0_24px_-8px_rgb(214_178_110/0.6)]';

/** One choice in a filter group, drawn as a pill: gold when chosen. */
function Choice({ on, onClick, children }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`flex w-full items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-left text-[15px] font-semibold transition-colors ${on ? gold : 'text-mute hover:bg-shelf-2 hover:text-tag'}`}>
      {children}
      {on && <Check className="size-4 shrink-0" aria-hidden="true" />}
    </button>
  );
}

const STEPS = [[Fish, 'Choose a fish', 'Filter by tail, then open a lot to see it up close.'], [ShoppingBag, 'Add to cart', 'Each fish is one lot: once it sells, it is gone.'], [CreditCard, 'Check out', 'Pick a courier, then pay by GCash, bank or QR.']];

export default function ShopPage() {
  const demo = useDemo();
  const [params, setParams] = useSearchParams();
  const [term, setTerm] = useState(params.get('search') ?? '');
  const [showFilters, setShowFilters] = useState(false);
  const categories = useApi('/categories');

  const query = Object.fromEntries([...params.entries()].filter(([k]) => [...FILTER_KEYS, 'sort', 'page'].includes(k)));
  const page = Number(params.get('page') ?? 1);
  const { data, loading, error, reload } = useApi('/products', { ...query, limit: LIMIT });

  useEffect(() => { setTerm(params.get('search') ?? ''); }, [params]);

  const set = (key, value) => {
    const next = new URLSearchParams(params);
    if (value === '' || value == null) next.delete(key); else next.set(key, value);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };
  const clearAll = () => setParams(new URLSearchParams(params.get('sort') ? { sort: params.get('sort') } : {}));
  const active = FILTER_KEYS.filter((k) => params.get(k) && k !== 'category');
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  const category = params.get('category') ?? '';
  const cats = categories.data?.items ?? [];
  const total = cats.reduce((s, c) => s + c.productCount, 0);
  // All supplies, the starter kit included, sit together under one Betta Care tab.
  const care = cats.filter((c) => c.kind === 'supply' && c.productCount > 0);
  const careSlugs = care.map((c) => c.slug).join(',');
  const inCare = care.length > 0 && (category === careSlugs || care.some((c) => c.slug === category));
  const supplies = inCare;
  const tabs = [['', 'All', total, category === ''],
    ...cats.filter((c) => !care.includes(c) && (c.productCount > 0 || c.slug === category))
      .map((c) => [c.slug, c.slug === 'live-bettas' ? 'Bettas' : c.name, c.productCount, category === c.slug]),
    ...(care.length ? [[careSlugs, 'Betta Care', care.reduce((s, c) => s + c.productCount, 0), inCare]] : [])];
  const tab = (slug, name, n, on, small) => (
    <button key={slug || 'all'} type="button" aria-pressed={on} onClick={() => set('category', slug)}
      className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-colors ${small ? 'px-3 py-1.5 text-[13px]' : 'px-3.5 py-2 text-sm'} ${on ? gold : 'text-mute hover:text-tag'}`}>
      {name}{n != null && <span className={`tabular text-xs ${on ? 'text-tag-ink/70' : 'text-mute/70'}`}>{n}</span>}
    </button>
  );

  const group = (title, key, options) => (
    <div>
      <p className="px-3.5 pb-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-gold/80">{title}</p>
      <div className="space-y-1">
        {options.map(([v, label]) => <Choice key={v || 'any'} on={(params.get(key) ?? '') === v} onClick={() => set(key, v)}>{label}</Choice>)}
      </div>
    </div>
  );
  const filters = (
    <div className="space-y-5">
      {!supplies && group('Tail type', 'tail', [['', 'Any tail'], ...(data?.facets.tails ?? Object.keys(TAIL_LABEL)).map((t) => [t, TAIL_LABEL[t] ?? t])])}
      {!supplies && group('Sex', 'sex', [['', 'Any'], ...Object.entries(SEX_LABEL)])}
      <div>
        <p className="px-3.5 pb-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-gold/80">Availability</p>
        <Choice on={params.get('inStock') === 'true'} onClick={() => set('inStock', params.get('inStock') === 'true' ? '' : 'true')}>In stock only</Choice>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl overflow-x-clip px-4 pb-16 sm:px-6">
      {/* What this page is, and how buying works, in three steps. */}
      <header className="pt-8 sm:pt-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Bettas & Betta Care</p>
        <h1 className="mt-1 font-condensed text-4xl font-extrabold uppercase leading-none text-tag sm:text-5xl">Shop</h1>
        <ol className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
          {STEPS.map(([Icon, title, body], i) => (
            <li key={title} className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-shelf/70 p-2.5 text-center sm:flex-row sm:items-start sm:gap-3 sm:p-4 sm:text-left">
              <span className="grid size-9 shrink-0 place-items-center rounded-full border border-gold/40 bg-gold/10 text-gold"><Icon className="size-4" aria-hidden="true" /></span>
              <span>
                <span className="block text-xs font-bold text-tag sm:text-sm"><span className="text-gold">{i + 1}.</span> {title}</span>
                <span className="hidden text-[13px] leading-snug text-mute sm:block">{body}</span>
              </span>
            </li>
          ))}
        </ol>
      </header>

      {/* Categories as tabs: the first choice a buyer makes. */}
      <nav aria-label="Categories" className="-mx-4 mt-8 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <div className="inline-flex gap-1 rounded-2xl border border-line bg-ink/60 p-1">
          {tabs.map(([slug, name, n, on]) => tab(slug, name, n, on))}
        </div>
        {inCare && (
          <div className="mt-2 flex gap-1" aria-label="Betta Care">
            {[[careSlugs, 'All care', null], ...care.map((c) => [c.slug, c.name, c.productCount])].map(([slug, name, n]) => tab(slug, name, n, category === slug, true))}
          </div>
        )}
      </nav>

      <div className="mt-6 grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        {/* Computers: filters in a side panel. */}
        <aside aria-label="Filters" className="hidden lg:block">
          <div className={`${glass} sticky top-24 p-3`}>{filters}</div>
        </aside>

        <div className="min-w-0">
          <div className={`${glass} flex flex-wrap items-center gap-2 p-2 sm:gap-3 sm:p-3`}>
            <form role="search" className="relative min-w-0 flex-1 basis-full sm:basis-auto" onSubmit={(e) => { e.preventDefault(); set('search', term.trim()); }}>
              <label htmlFor="shop-search" className="sr-only">Search lots</label>
              <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-mute" aria-hidden="true" />
              <input id="shop-search" type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search name or color…"
                className="w-full rounded-2xl border border-line bg-ink/60 py-3 pl-12 pr-4 text-tag placeholder:text-mute focus:border-gold/60 focus:outline-none" />
            </form>
            <label className="flex items-center gap-2 text-sm text-mute">
              <span className="sr-only sm:not-sr-only">Sort</span>
              <select value={params.get('sort') ?? 'lot'} onChange={(e) => set('sort', e.target.value === 'lot' ? '' : e.target.value)}
                className="rounded-2xl border border-line bg-ink/60 px-3 py-3 font-semibold text-tag focus:border-gold/60 focus:outline-none">
                {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => setShowFilters(true)} aria-expanded={showFilters}
              className="ml-auto inline-flex items-center gap-2 rounded-2xl border border-gold/50 px-4 py-3 text-sm font-semibold text-gold hover:bg-gold/10 lg:hidden">
              <SlidersHorizontal className="size-4" aria-hidden="true" />Filters{active.length > 0 && <span className="tabular grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold text-tag-ink">{active.length}</span>}
            </button>
          </div>

          <div className="mb-5 mt-5 flex min-h-8 flex-wrap items-center gap-2" aria-live="polite">
            {data && <p className="mr-2 text-mute"><span className="font-semibold text-tag tabular">{data.total}</span> {data.total === 1 ? 'lot' : 'lots'}</p>}
            {active.map((k) => (
              <button key={k} type="button" onClick={() => set(k, '')} className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-sm font-semibold text-gold hover:bg-gold/20">
                {k === 'inStock' ? 'In stock' : k === 'tail' ? TAIL_LABEL[params.get(k)] ?? params.get(k) : k === 'sex' ? SEX_LABEL[params.get(k)] : k === 'type' ? (params.get(k) === 'fish' ? 'Fish only' : 'Supplies only') : params.get(k)}
                <X className="size-3.5" aria-hidden="true" /><span className="sr-only">Remove filter</span>
              </button>
            ))}
            {(active.length > 1 || (active.length > 0 && category !== '')) && <button type="button" onClick={clearAll} className="text-sm font-semibold text-mute underline hover:text-tag">Clear all</button>}
            {demo && <span className="ml-auto"><SampleNote>Sample listings</SampleNote></span>}
          </div>

          {loading && !data && <LotSkeletons count={12} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4" />}
          {error && <ErrorBlock message={error} onRetry={reload} />}
          {data && data.items.length === 0 && (
            <EmptyBlock title="No lots match those filters">
              <p>Try another tail type or remove a filter.</p>
              <button type="button" onClick={clearAll} className="mt-4 rounded-2xl border border-gold/50 px-4 py-2.5 font-semibold text-gold hover:bg-gold/10">Clear filters</button>
            </EmptyBlock>
          )}
          {data && data.items.length > 0 && (
            <div className={`grid grid-cols-2 gap-2.5 transition-opacity sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 ${loading ? 'opacity-60' : ''}`}>
              {data.items.map((p) => <ProductLot key={p.id} product={p} headingLevel={2} />)}
            </div>
          )}
          {data && pages > 1 && (
            <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-2">
              <button type="button" className="rounded-2xl border border-line px-4 py-2.5 font-semibold text-glass hover:border-gold/50 disabled:opacity-40" disabled={page <= 1} onClick={() => set('page', String(page - 1))}>Previous</button>
              <span className="px-3 text-mute tabular">Page {page} of {pages}</span>
              <button type="button" className="rounded-2xl border border-line px-4 py-2.5 font-semibold text-glass hover:border-gold/50 disabled:opacity-40" disabled={page >= pages} onClick={() => set('page', String(page + 1))}>Next</button>
            </nav>
          )}
        </div>
      </div>

      {/* Phones and tablets: filters slide up in a sheet. */}
      {showFilters && (
        <div className="fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setShowFilters(false)}>
          <section role="dialog" aria-label="Filters" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && setShowFilters(false)}
            className={`${glass} absolute inset-x-2 bottom-2 max-h-[80dvh] overflow-y-auto bg-shelf p-3`}>
            <div className="mb-3 flex items-center justify-between px-2">
              <p className="font-semibold text-tag">Filters</p>
              <button type="button" onClick={() => setShowFilters(false)} autoFocus className="inline-flex size-9 items-center justify-center rounded-full text-tag hover:bg-shelf-2">
                <X className="size-5" aria-hidden="true" /><span className="sr-only">Close</span>
              </button>
            </div>
            {filters}
            <button type="button" onClick={() => setShowFilters(false)} className={`mt-5 w-full rounded-2xl py-3 font-bold ${gold}`}>
              Show {data?.total ?? ''} {data?.total === 1 ? 'lot' : 'lots'}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}

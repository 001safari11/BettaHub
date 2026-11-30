import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useApi } from '../lib/useApi.js';
import { SEX_LABEL, TAIL_LABEL } from '../lib/format.js';
import ProductLot from '../components/ProductLot.jsx';
import { btn, EmptyBlock, ErrorBlock, LoadingBlock, PageTitle, SampleNote } from '../components/ui.jsx';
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

function Radio({ name, value, current, onChange, children }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 py-1.5 text-[15px] text-mute has-[:checked]:font-semibold has-[:checked]:text-tag">
      <input type="radio" name={name} value={value} checked={current === value} onChange={() => onChange(value)} className="size-4 accent-bid" />
      {children}
    </label>
  );
}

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
  const active = FILTER_KEYS.filter((k) => params.get(k));
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  const filters = (
    <div className="space-y-7">
      <fieldset>
        <legend className="mb-2 font-condensed text-sm font-bold uppercase tracking-widest text-tag">Category</legend>
        <Radio name="category" value="" current={params.get('category') ?? ''} onChange={(v) => set('category', v)}>All categories</Radio>
        {categories.data?.items.map((c) => (
          <Radio key={c.id} name="category" value={c.slug} current={params.get('category') ?? ''} onChange={(v) => set('category', v)}>
            {c.name} <span className="ml-auto tabular text-mute">{c.productCount}</span>
          </Radio>
        ))}
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-condensed text-sm font-bold uppercase tracking-widest text-tag">Tail type</legend>
        <Radio name="tail" value="" current={params.get('tail') ?? ''} onChange={(v) => set('tail', v)}>Any tail</Radio>
        {(data?.facets.tails ?? Object.keys(TAIL_LABEL)).map((t) => (
          <Radio key={t} name="tail" value={t} current={params.get('tail') ?? ''} onChange={(v) => set('tail', v)}>{TAIL_LABEL[t] ?? t}</Radio>
        ))}
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-condensed text-sm font-bold uppercase tracking-widest text-tag">Sex</legend>
        <Radio name="sex" value="" current={params.get('sex') ?? ''} onChange={(v) => set('sex', v)}>Any</Radio>
        {Object.entries(SEX_LABEL).map(([v, l]) => <Radio key={v} name="sex" value={v} current={params.get('sex') ?? ''} onChange={(x) => set('sex', x)}>{l}</Radio>)}
      </fieldset>
      <label className="flex cursor-pointer items-center gap-2.5 text-[15px] font-semibold text-tag">
        <input type="checkbox" checked={params.get('inStock') === 'true'} onChange={(e) => set('inStock', e.target.checked ? 'true' : '')} className="size-4 accent-bid" />
        In stock only
      </label>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <PageTitle sub="Every fish is a single animal, listed with its own lot number. Supplies are on the same shelf.">The shelf</PageTitle>

      <div className="mb-8 flex flex-wrap items-center gap-3">
        <form role="search" className="relative min-w-64 flex-1" onSubmit={(e) => { e.preventDefault(); set('search', term.trim()); }}>
          <label htmlFor="shop-search" className="sr-only">Search lots</label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-mute" aria-hidden="true" />
          <input id="shop-search" type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search by name, color or SKU"
            className="w-full rounded-tag border border-line bg-shelf py-3 pl-10 pr-24 text-tag placeholder:text-mute/80 focus:outline-none focus-visible:border-glass" />
          <button type="submit" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-tag bg-tag px-3 py-1.5 text-sm font-semibold text-tag-ink">Search</button>
        </form>
        <label className="flex items-center gap-2 text-sm text-mute">
          Sort by
          <select value={params.get('sort') ?? 'lot'} onChange={(e) => set('sort', e.target.value === 'lot' ? '' : e.target.value)}
            className="rounded-tag border border-line bg-shelf px-3 py-3 font-semibold text-tag focus:outline-none focus-visible:border-glass">
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <button type="button" className={`${btn.ghost} lg:hidden`} aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>
          <SlidersHorizontal className="size-4" aria-hidden="true" />Filters{active.length > 0 && ` (${active.length})`}
        </button>
      </div>

      <div className="grid gap-10 lg:grid-cols-[14rem_1fr]">
        <aside aria-label="Filters" className={`${showFilters ? 'block' : 'hidden'} lg:block`}>{filters}</aside>
        <div>
          <div className="mb-6 flex min-h-8 flex-wrap items-center gap-2" aria-live="polite">
            {data && <p className="mr-2 text-mute"><span className="font-semibold text-tag tabular">{data.total}</span> {data.total === 1 ? 'lot' : 'lots'}</p>}
            {active.map((k) => (
              <button key={k} type="button" onClick={() => set(k, '')} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm text-tag hover:border-glass/50">
                {k === 'inStock' ? 'In stock' : k === 'tail' ? TAIL_LABEL[params.get(k)] ?? params.get(k) : k === 'sex' ? SEX_LABEL[params.get(k)] : params.get(k)}
                <X className="size-3.5" aria-hidden="true" /><span className="sr-only">Remove filter</span>
              </button>
            ))}
            {active.length > 1 && <button type="button" onClick={clearAll} className={`${btn.link} text-sm`}>Clear all</button>}
            {demo && <span className="ml-auto"><SampleNote>Sample listings</SampleNote></span>}
          </div>

          {loading && <LoadingBlock label="Loading lots" />}
          {error && <ErrorBlock message={error} onRetry={reload} />}
          {data && data.items.length === 0 && (
            <EmptyBlock title="No lots match those filters">
              <p>Try another tail type or remove a filter.</p>
              <button type="button" onClick={clearAll} className={`${btn.ghost} mt-4`}>Clear filters</button>
            </EmptyBlock>
          )}
          {data && data.items.length > 0 && (
            <div className="grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 xl:grid-cols-3">
              {data.items.map((p) => <ProductLot key={p.id} product={p} headingLevel={2} />)}
            </div>
          )}
          {data && pages > 1 && (
            <nav aria-label="Pagination" className="mt-12 flex items-center justify-center gap-2">
              <button type="button" className={btn.ghost} disabled={page <= 1} onClick={() => set('page', String(page - 1))}>Previous</button>
              <span className="px-3 text-mute tabular">Page {page} of {pages}</span>
              <button type="button" className={btn.ghost} disabled={page >= pages} onClick={() => set('page', String(page + 1))}>Next</button>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}

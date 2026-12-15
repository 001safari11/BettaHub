import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { lotNo, peso } from '../../lib/format.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { btn, EmptyBlock, ErrorBlock, Field, LoadingBlock } from '../../components/ui.jsx';
import { Pager, SearchBox, Select, Table, td, useListParams } from '../../components/admin.jsx';

function Categories({ categories, onChange }) {
  const [form, setForm] = useState({ name: '', kind: 'fish' });
  const [editing, setEditing] = useState(null);
  const [state, setState] = useState({ busy: false, error: null, fields: {} });

  const run = async (fn) => {
    setState({ busy: true, error: null, fields: {} });
    try { await fn(); setState({ busy: false, error: null, fields: {} }); onChange(); return true; }
    catch (err) { setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err) }); return false; }
  };

  return (
    <section aria-labelledby="cat-h" className="rounded-tag border border-line p-5">
      <h2 id="cat-h" className="font-condensed text-xl font-extrabold uppercase text-tag">Categories</h2>
      <ul className="mt-3 divide-y divide-line">
        {categories.map((c) => (
          <li key={c.id} className="py-2.5">
            {editing?.id === c.id ? (
              <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.patch(`/admin/categories/${c.id}`, { name: editing.name }))) setEditing(null); }}>
                <label className="sr-only" htmlFor={`cat-${c.id}`}>New name for {c.name}</label>
                <input id={`cat-${c.id}`} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="min-w-0 flex-1 rounded-tag border border-line bg-shelf px-2.5 py-1.5 text-tag focus:outline-none focus-visible:border-glass" />
                <button type="submit" className="text-sm font-semibold text-tag underline">Save</button>
                <button type="button" className="text-sm text-mute" onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="text-tag">{c.name} <span className="text-sm text-mute tabular">({c.productCount})</span></span>
                <button type="button" className="text-sm text-mute underline hover:text-tag" onClick={() => setEditing({ id: c.id, name: c.name })}>Rename<span className="sr-only"> {c.name}</span></button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <form className="mt-4 space-y-3 border-t border-line pt-4" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post('/admin/categories', form))) setForm({ name: '', kind: form.kind }); }}>
        <Field label="New category" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={state.fields.name} />
        <div className="flex items-center gap-3">
          <select aria-label="Category type" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="rounded-tag border border-line bg-shelf px-3 py-2.5 text-tag">
            <option value="fish">Fish</option><option value="supply">Supplies</option>
          </select>
          <button type="submit" disabled={state.busy} className={btn.ghost}><Plus className="size-4" aria-hidden="true" />Add</button>
        </div>
      </form>
      {state.error && !Object.keys(state.fields).length && <p role="alert" className="mt-2 text-sm text-bid-text">{state.error}</p>}
    </section>
  );
}

export default function AdminProducts() {
  const { get, set, query, page } = useListParams();
  const { data, loading, error, reload } = useApi('/admin/products', query);
  const cats = useApi('/categories');
  const catName = (id) => cats.data?.items.find((c) => c.id === id)?.name ?? '—';

  return (
    <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <div>
        <h1 className="sr-only">Products</h1>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <SearchBox label="Search name, SKU or color" value={get('search')} onSearch={(v) => set('search', v)} />
          <Select label="Category" value={get('categoryId')} onChange={(v) => set('categoryId', v)} options={[['', 'All'], ...(cats.data?.items ?? []).map((c) => [c.id, c.name])]} />
          <Select label="Status" value={get('status')} onChange={(v) => set('status', v)} options={[['', 'All'], ['active', 'Active'], ['inactive', 'Inactive']]} />
          <Link to="/admin/products/new" className={btn.tag}><Plus className="size-4" aria-hidden="true" />New product</Link>
        </div>
        {loading && <LoadingBlock label="Loading products" />}
        {error && <ErrorBlock message={error} onRetry={reload} />}
        {data?.items.length === 0 && <EmptyBlock title="No products match" />}
        {data?.items.length > 0 && (
          <>
            <Table caption="Products" head={[['Lot'], ['Product'], ['Category'], ['Price', true], ['Stock', true], ['Status']]} minWidth="44rem">
              {data.items.map((p) => (
                <tr key={p.id} className="hover:bg-shelf/60">
                  <td className={`${td} font-condensed font-bold text-mute tabular`}>{lotNo(p.lot)}</td>
                  <td className={`${td} max-lg:col-span-2`}>
                    <Link to={`/admin/products/${p.id}`} className="font-semibold text-tag underline decoration-glass/30 underline-offset-4 hover:decoration-glass">{p.name}</Link>
                    <span className="block text-sm text-mute tabular">{p.sku}</span>
                  </td>
                  <td className={`${td} text-mute`}>{catName(p.categoryId)}</td>
                  <td className={`${td} text-right text-tag tabular`}>{peso(p.price)}</td>
                  <td className={`${td} text-right font-semibold tabular ${p.stock === 0 ? 'text-bid-text' : p.stock <= 3 ? 'text-warn' : 'text-tag'}`}>{p.stock === 0 ? 'Sold out' : p.stock}</td>
                  <td className={td}><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </Table>
            <Pager data={data} page={page} onPage={(p) => set('page', String(p))} />
          </>
        )}
      </div>
      {cats.data && <Categories categories={cats.data.items} onChange={() => { cats.reload(); reload(); }} />}
    </div>
  );
}

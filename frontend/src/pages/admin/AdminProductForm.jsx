import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { lotNo, SEX_LABEL, TAIL_LABEL } from '../../lib/format.js';
import Jar from '../../components/art/Jar.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { btn, EmptyBlock, ErrorBlock, Field, LoadingBlock } from '../../components/ui.jsx';

const ICONS = ['tank', 'bowl', 'food', 'bottle', 'leaf', 'box', 'heater'];
const BLANK = {
  name: '', sku: '', categoryId: '', type: 'fish', price: '', stock: '0', description: '', featured: false, bestSeller: false,
  fish: { tail: 'halfmoon', color: '', sex: 'male', ageMonths: '4', sizeCm: '5' },
  supply: { icon: 'box', unit: 'piece' },
  art: { body: '#c9ccd3', fin: '#6f86b8', edge: '#3f4f73' },
};

const toForm = (p) => ({
  ...BLANK, ...p,
  price: String(p.price), stock: String(p.stock),
  fish: p.fish ? { ...p.fish, ageMonths: String(p.fish.ageMonths), sizeCm: String(p.fish.sizeCm) } : BLANK.fish,
  supply: p.supply ?? BLANK.supply,
  art: p.art ?? BLANK.art,
});

const num = (v) => (v === '' ? undefined : Number(v));

function toBody(f, isNew) {
  const body = {
    name: f.name, sku: f.sku, categoryId: f.categoryId, type: f.type, price: num(f.price),
    description: f.description, featured: f.featured, bestSeller: f.bestSeller,
  };
  if (isNew) body.stock = num(f.stock);
  if (f.type === 'fish') {
    body.fish = { ...f.fish, ageMonths: num(f.fish.ageMonths), sizeCm: num(f.fish.sizeCm) };
    body.art = f.art;
  } else body.supply = f.supply;
  return body;
}

function Select({ label, value, onChange, options, error }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-tag">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)}
        className={`w-full rounded-tag border bg-shelf px-3 py-2.5 text-tag focus:outline-none focus-visible:border-glass ${error ? 'border-bid-text' : 'border-line'}`}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {error && <span className="mt-1.5 block text-sm text-bid-text">{error}</span>}
    </label>
  );
}

function StockAdjust({ product, onChange }) {
  const [form, setForm] = useState({ change: '', reason: '' });
  const [state, setState] = useState({ busy: false, error: null, fields: {} });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {} });
    try {
      await api.post(`/admin/products/${product.id}/stock`, { change: Number(form.change), reason: form.reason });
      setForm({ change: '', reason: '' });
      setState({ busy: false, error: null, fields: {} });
      onChange();
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err) });
    }
  };
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <p className="text-mute">In stock now: <span className="font-condensed text-3xl font-extrabold text-tag tabular">{product.stock}</span></p>
      <div className="grid grid-cols-[7rem_1fr] gap-3">
        <Field label="Change" inputMode="numeric" placeholder="+3 or -1" value={form.change} onChange={(e) => setForm({ ...form, change: e.target.value })} error={state.fields.change} />
        <Field label="Reason" placeholder="New spawn, loss, recount…" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} error={state.fields.reason} />
      </div>
      {state.error && !Object.keys(state.fields).length && <p role="alert" className="text-sm text-bid-text">{state.error}</p>}
      <button type="submit" disabled={state.busy} className={btn.ghost}>{state.busy ? 'Saving…' : 'Adjust stock'}</button>
    </form>
  );
}

/** Shrinks a photo to at most 1800 px on its long side, as a fine JPEG under the server's 1 MB limit. */
async function shrink(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const q of [0.92, 0.85, 0.75]) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
    if (blob.size < 950_000 || q === 0.75) return blob;
  }
}

/** Four photo slots. The first filled slot is the main photo (shop grid, cart, link previews). */
function PhotoPanel({ product, onChange }) {
  const [state, setState] = useState({ busy: null, error: null }); // busy: the slot being saved
  const slots = product.photos ?? [null, null, null, null];
  const main = slots.findIndex(Boolean);
  const run = async (slot, action) => {
    setState({ busy: slot, error: null });
    try {
      await action();
      setState({ busy: null, error: null });
      onChange();
    } catch (err) {
      setState({ busy: null, error: err.response ? errorMessage(err) : 'That file could not be read as a photo. Try a JPEG or PNG.' });
    }
  };
  const upload = (slot) => (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // picking the same file again still uploads
    // A GIF goes up as it is: shrinking it would keep only its first frame.
    if (file) run(slot, async () => api.put(`/admin/products/${product.id}/photos/${slot}`, file.type === 'image/gif' ? file : await shrink(file), { headers: { 'Content-Type': file.type === 'image/gif' ? 'image/gif' : 'image/jpeg' } }));
  };
  return (
    <section aria-labelledby="photo-h" className="rounded-tag border border-line p-5">
      <h2 id="photo-h" className="mb-2 font-condensed text-xl font-extrabold uppercase text-tag">Photos</h2>
      <p className="text-sm text-mute">
        {main < 0 ? 'No photos yet: the shop shows the drawing.' : 'Up to four, like both sides, fins and a close-up.'} The first one is the main photo. Photos are shrunk before upload.
      </p>
      {state.error && <p role="alert" className="mt-3 text-sm text-bid-text">{state.error}</p>}
      <ul className="mt-4 grid grid-cols-2 gap-3">
        {slots.map((url, slot) => (
          <li key={slot} className="space-y-1.5">
            <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-tag border border-line bg-shelf">
              {url ? <img src={url} alt={`Photo ${slot + 1}`} className="size-full object-cover" /> : <span className="text-sm text-mute">Photo {slot + 1}</span>}
              {slot === main && <span className="absolute left-1.5 top-1.5 rounded-full bg-ink/80 px-2 py-0.5 text-xs font-semibold text-tag">Main</span>}
            </div>
            <div className="flex flex-wrap gap-x-3 text-sm">
              <label className="cursor-pointer font-semibold text-glass hover:underline has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-glass">
                {state.busy === slot ? 'Saving…' : url ? 'Replace' : 'Upload'}<span className="sr-only"> photo {slot + 1}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={upload(slot)} disabled={state.busy !== null} className="sr-only" />
              </label>
              {url && (
                <button type="button" className="font-semibold text-glass hover:underline" disabled={state.busy !== null}
                  onClick={() => run(slot, () => api.delete(`/admin/products/${product.id}/photos/${slot}`))}>
                  Remove<span className="sr-only"> photo {slot + 1}</span>
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProductEditor({ product, movements, categories, onSaved }) {
  const isNew = !product;
  const navigate = useNavigate();
  const [f, setF] = useState(() => (product ? toForm(product) : { ...BLANK, categoryId: categories[0]?.id ?? '' }));
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ busy: false, error: null, saved: false, confirmStatus: false });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setIn = (group, k) => (e) => setF({ ...f, [group]: { ...f[group], [k]: e.target.value } });

  const save = async (e) => {
    e.preventDefault();
    setState({ ...state, busy: true, error: null, saved: false });
    try {
      const { data } = isNew ? await api.post('/admin/products', toBody(f, true)) : await api.patch(`/admin/products/${product.id}`, toBody(f, false));
      setErrors({});
      setState({ busy: false, error: null, saved: true, confirmStatus: false });
      if (isNew) navigate(`/admin/products/${data.product.id}`, { replace: true });
      else onSaved();
    } catch (err) {
      setErrors(fieldErrors(err));
      setState({ busy: false, error: errorMessage(err), saved: false, confirmStatus: false });
    }
  };

  const toggleStatus = async () => {
    if (!state.confirmStatus) { setState({ ...state, confirmStatus: true }); return; }
    setState({ ...state, busy: true });
    try {
      await api.patch(`/admin/products/${product.id}`, { status: product.status === 'active' ? 'inactive' : 'active' });
      setState({ busy: false, error: null, saved: false, confirmStatus: false });
      onSaved();
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), saved: false, confirmStatus: false });
    }
  };

  const preview = { ...f, photo: product?.photos?.find(Boolean), type: f.type, art: f.type === 'fish' ? f.art : null, fish: f.type === 'fish' ? f.fish : null, supply: f.type === 'supply' ? f.supply : null };
  const catOptions = categories.filter((c) => c.kind === f.type).map((c) => [c.id, c.name]);

  return (
    <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <form onSubmit={save} noValidate className="space-y-8">
        <fieldset className="grid gap-5 sm:grid-cols-2">
          <legend className="mb-4 font-condensed text-xl font-extrabold uppercase text-tag">Listing</legend>
          <Field className="sm:col-span-2" label="Name" value={f.name} onChange={set('name')} error={errors.name} />
          <Field label="SKU" value={f.sku} onChange={set('sku')} error={errors.sku} hint="Letters, numbers and dashes, e.g. BH-F-020." />
          <Select label="Type" value={f.type} onChange={(v) => setF({ ...f, type: v, categoryId: categories.find((c) => c.kind === v)?.id ?? '' })} options={[['fish', 'Live fish'], ['supply', 'Supply']]} error={errors.type} />
          <Select label="Category" value={f.categoryId} onChange={(v) => setF({ ...f, categoryId: v })} options={catOptions} error={errors.categoryId} />
          <Field label="Price (₱, whole pesos)" inputMode="numeric" value={f.price} onChange={set('price')} error={errors.price} />
          {isNew && <Field label="Starting stock" inputMode="numeric" value={f.stock} onChange={set('stock')} error={errors.stock} />}
          <Field as="textarea" rows={3} className="sm:col-span-2" label="Description" value={f.description} onChange={set('description')} error={errors.description} />
          <div className="flex flex-wrap gap-6 sm:col-span-2">
            <label className="flex items-center gap-2 text-tag"><input type="checkbox" checked={f.featured} onChange={set('featured')} className="size-4 accent-bid" />Featured on the home page</label>
            <label className="flex items-center gap-2 text-tag"><input type="checkbox" checked={f.bestSeller} onChange={set('bestSeller')} className="size-4 accent-bid" />Best seller</label>
          </div>
        </fieldset>

        {f.type === 'fish' ? (
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="mb-4 font-condensed text-xl font-extrabold uppercase text-tag">Fish details</legend>
            {errors.fish && <p role="alert" className="text-sm text-bid-text sm:col-span-2">{errors.fish}</p>}
            <Select label="Tail" value={f.fish.tail} onChange={(v) => setF({ ...f, fish: { ...f.fish, tail: v } })} options={Object.entries(TAIL_LABEL)} />
            <Select label="Sex" value={f.fish.sex} onChange={(v) => setF({ ...f, fish: { ...f.fish, sex: v } })} options={Object.entries(SEX_LABEL)} />
            <Field className="sm:col-span-2" label="Color" value={f.fish.color} onChange={setIn('fish', 'color')} error={errors['fish.color']} />
            <Field label="Age (months)" inputMode="numeric" value={f.fish.ageMonths} onChange={setIn('fish', 'ageMonths')} error={errors['fish.ageMonths']} />
            <Field label="Size (cm)" inputMode="decimal" value={f.fish.sizeCm} onChange={setIn('fish', 'sizeCm')} error={errors['fish.sizeCm']} />
            <div className="sm:col-span-2">
              <p className="mb-2 text-sm font-semibold text-tag">Drawing colors (until real photos exist)</p>
              <div className="flex flex-wrap gap-5">
                {[['body', 'Body'], ['fin', 'Fins'], ['edge', 'Edges']].map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2 text-mute">
                    <input type="color" value={f.art[k]} onChange={setIn('art', k)} className="h-9 w-12 cursor-pointer rounded-tag border border-line bg-shelf" />{l}
                  </label>
                ))}
              </div>
            </div>
          </fieldset>
        ) : (
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="mb-4 font-condensed text-xl font-extrabold uppercase text-tag">Supply details</legend>
            {errors.supply && <p role="alert" className="text-sm text-bid-text sm:col-span-2">{errors.supply}</p>}
            <Select label="Drawing" value={f.supply.icon} onChange={(v) => setF({ ...f, supply: { ...f.supply, icon: v } })} options={ICONS.map((i) => [i, i[0].toUpperCase() + i.slice(1)])} />
            <Field label="Sold per" value={f.supply.unit} onChange={setIn('supply', 'unit')} error={errors['supply.unit']} hint="piece, pack, bottle, kit…" />
          </fieldset>
        )}

        {state.error && <ErrorBlock message={state.error} />}
        {state.saved && <p role="status" className="font-semibold text-ok">Saved.</p>}
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Saving…' : isNew ? 'Create product' : 'Save changes'}</button>
          <Link to="/admin/products" className={btn.link}>Back to products</Link>
        </div>
      </form>

      <aside className="space-y-8">
        <div className="rounded-tag border border-line p-5">
          <p className="mb-2 text-sm text-mute">Preview</p>
          <div className="mx-auto w-40"><Jar product={preview} lit /></div>
        </div>
        {isNew && <p className="text-sm text-mute">You can add a photo once the product is created.</p>}
        {!isNew && (
          <>
            <PhotoPanel product={product} onChange={onSaved} />
            <section aria-labelledby="stock-h" className="rounded-tag border border-line p-5">
              <h2 id="stock-h" className="mb-3 font-condensed text-xl font-extrabold uppercase text-tag">Stock</h2>
              <StockAdjust product={product} onChange={onSaved} />
              {movements.length > 0 && (
                <ul className="mt-5 space-y-1.5 border-t border-line pt-4 text-sm">
                  {movements.map((m) => (
                    <li key={m.id} className="flex gap-3"><span className={`w-10 text-right font-semibold tabular ${m.change > 0 ? 'text-ok' : 'text-bid-text'}`}>{m.change > 0 ? `+${m.change}` : m.change}</span><span className="text-mute">{m.reason}</span></li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="vis-h" className="rounded-tag border border-line p-5">
              <h2 id="vis-h" className="mb-3 flex items-center gap-3 font-condensed text-xl font-extrabold uppercase text-tag">Visibility <StatusBadge status={product.status} /></h2>
              <p className="text-sm text-mute">{product.status === 'active' ? 'Deactivating hides it from the shop. Past orders keep their details.' : 'Hidden from the shop. Activate to list it again.'}</p>
              {state.confirmStatus && <p role="alert" className="mt-3 text-sm font-semibold text-tag">{product.status === 'active' ? 'Hide this product from the shop?' : 'Put this product back on sale?'} Press again to confirm.</p>}
              <button type="button" onClick={toggleStatus} disabled={state.busy} className={`${btn.ghost} mt-3`}>
                {state.confirmStatus ? 'Yes, confirm' : product.status === 'active' ? 'Deactivate' : 'Activate'}
              </button>
            </section>
          </>
        )}
      </aside>
    </div>
  );
}

export default function AdminProductForm() {
  const { id } = useParams();
  const isNew = id === undefined;
  const cats = useApi('/categories');
  const prod = useApi(isNew ? null : `/admin/products/${id}`);

  if (cats.loading || (!isNew && prod.loading && !prod.data)) return <LoadingBlock label="Loading product" />;
  if (!isNew && prod.status === 404) return <EmptyBlock title="No product with that id"><Link to="/admin/products" className={`${btn.tag} mt-4`}>All products</Link></EmptyBlock>;
  if (cats.error || prod.error) return <ErrorBlock message={cats.error ?? prod.error} onRetry={() => { cats.reload(); prod.reload(); }} />;

  const product = prod.data?.product;
  return (
    <div>
      <Link to="/admin/products" className="inline-flex items-center gap-1 text-mute hover:text-tag"><ChevronLeft className="size-4" aria-hidden="true" />All products</Link>
      <h1 className="mb-8 mt-4 font-condensed text-5xl font-extrabold uppercase text-tag">{isNew ? 'New product' : <><span className="text-mute tabular">{lotNo(product.lot)}</span> {product.name}</>}</h1>
      <ProductEditor key={product ? `${product.id}-${product.status}-${product.stock}` : 'new'} product={product} movements={prod.data?.stockMovements ?? []} categories={cats.data.items} onSaved={prod.reload} />
    </div>
  );
}

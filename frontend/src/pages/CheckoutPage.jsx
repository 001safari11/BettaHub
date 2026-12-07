import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Info } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useQuote } from '../lib/useQuote.js';
import { api, errorMessage } from '../lib/api.js';
import OrderSummary from '../components/OrderSummary.jsx';
import { btn, ErrorBlock, Field, PageTitle } from '../components/ui.jsx';
import { CHECKOUT_KEY, loadCheckout } from './CartPage.jsx';
import { useApi } from '../lib/useApi.js';
import { ADDRESS_FIELDS, addressOnly, validateAddress } from '../lib/address.js';
import { paymentChoices } from '../lib/payment.js';
import PaymentIcon from '../components/PaymentIcon.jsx';

/** Server field keys look like "shippingAddress.phone"; the form uses "phone". */
function addressErrors(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k.replace(/^shippingAddress\./, ''), v]));
}

export default function CheckoutPage() {
  const { user } = useAuth();
  const { items, clear } = useCart();
  const navigate = useNavigate();
  const saved = loadCheckout();
  const [form, setForm] = useState(() => ({ fullName: user?.fullName ?? '', ...saved.address }));
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  // One id per checkout visit: a double click or a retry after a timeout
  // returns the same order instead of creating a second one.
  const [clientRequestId] = useState(() => crypto.randomUUID());
  const { quote, loading } = useQuote({ shippingMethodId: saved.shippingMethodId, promoCode: saved.promoCode || undefined });

  // The session may finish loading after the form first renders (e.g. on reload).
  const userName = user?.fullName;
  useEffect(() => {
    if (userName) setForm((f) => (f.fullName ? f : { ...f, fullName: userName }));
  }, [userName]);

  // Saved addresses (customers only): the default fills an empty form once they load.
  const isCustomer = user?.role === 'customer';
  const addresses = useApi(isCustomer ? '/account/addresses' : null);
  const savedList = addresses.data?.items ?? [];
  const [pickedId, setPickedId] = useState('');
  const [saveIt, setSaveIt] = useState(false);
  const [saveLabel, setSaveLabel] = useState('');
  const hasTyped = Boolean(saved.address?.line1);
  useEffect(() => {
    const def = addresses.data?.items.find((a) => a.isDefault);
    // Once, when the list arrives, and only into an empty form: never over something the customer started typing.
    if (!def || hasTyped || form.line1?.trim()) return;
    setForm(addressOnly(def));
    setPickedId(def.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the list loads, not on every keystroke
  }, [addresses.data, hasTyped]);
  const info = useApi('/store-info');
  const health = useApi('/health');
  const choices = paymentChoices(info.data, health.data?.payments);
  const [method, setMethod] = useState('');
  const pickedMethod = choices.some(([k]) => k === method) ? method : choices[0]?.[0];

  const matchesSaved =savedList.some((a) => ADDRESS_FIELDS.every(([k]) => (a[k] ?? '') === (form[k] ?? '')));
  const canSave = isCustomer && addresses.data && !matchesSaved && savedList.length < 5;

  if (items.length === 0 && !busy) return <Navigate to="/cart" replace />;

  const pick = (e) => {
    const chosen = savedList.find((a) => a.id === e.target.value);
    setPickedId(e.target.value);
    setForm(chosen ? addressOnly(chosen) : addressOnly({ fullName: user?.fullName ?? '' }));
    setErrors({});
  };

  const update = (key) => (e) => {
    setPickedId('');
    const next = { ...form, [key]: e.target.value };
    setForm(next);
    // Keep what the visitor typed if they leave and come back.
    sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify({ ...loadCheckout(), address: next }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = validateAddress(form);
    if (saveIt && !saveLabel.trim()) found.saveLabel = 'Name this address, like Home.';
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const { data } = await api.post('/orders', {
        items,
        shippingMethodId: saved.shippingMethodId,
        promoCode: saved.promoCode || undefined,
        shippingAddress: form,
        clientRequestId,
      });
      sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify({ address: form }));
      // Saving the address is a convenience: a failure here (e.g. 5 already saved) must not block the order.
      if (saveIt) await api.post('/account/addresses', { label: saveLabel, ...form }).catch(() => {});
      // If this fails, the order page still offers cash on delivery.
      if (pickedMethod === 'cod') await api.post(`/account/orders/${data.order.number}/cod`).catch(() => {});
      clear();
      navigate(`/account/orders/${data.order.number}`, { replace: true, state: { placed: true, method: pickedMethod } });
    } catch (err) {
      const code = err?.response?.data?.error?.code;
      setErrors(addressErrors(err?.response?.data?.error?.fields));
      setFailure({ message: errorMessage(err), backToCart: code === 'STOCK_CHANGED' || code === 'PROMO_INVALID' || err?.response?.data?.error?.fields?.shippingMethodId });
      setBusy(false);
    }
  };

  const isAdmin = user?.role === 'admin';
  // A picked saved address shows as a short card; the fields open for a new address, an edit, or a mistake to fix.
  const showFields = !pickedId || ADDRESS_FIELDS.some(([k]) => errors[k]);
  const step = (n, title) => (
    <legend className="mb-4 flex items-center gap-2.5 font-condensed text-lg font-extrabold uppercase text-tag sm:text-xl">
      <span className="flex size-6 items-center justify-center rounded-full bg-[#d6b26e] font-sans text-xs font-bold text-tag-ink">{n}</span>{title}
    </legend>
  );
  const panel = 'rounded-2xl border border-line bg-shelf-2/40 p-4 sm:p-6';
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <PageTitle sub="Where to send your fish, and how you'll pay.">Checkout</PageTitle>
      {!user && (
        <p className="mb-8 flex items-center gap-2 rounded-tag border border-line p-4 text-mute">
          <Info className="size-5 shrink-0" aria-hidden="true" />
          <span>You need an account to place an order. <Link to="/login" state={{ from: '/checkout' }} className={btn.link}>Log in</Link> or <Link to="/signup" className={btn.link}>sign up</Link>; what you type here is kept.</span>
        </p>
      )}
      {isAdmin && (
        <p className="mb-8 flex items-center gap-2 rounded-tag border border-line p-4 text-mute">
          <Info className="size-5 shrink-0" aria-hidden="true" />Admin accounts can't place orders. Log in with a customer account to buy.
        </p>
      )}
      <form noValidate onSubmit={submit} className="grid items-start gap-6 lg:grid-cols-[1fr_22rem] lg:gap-8">
        <div className="space-y-4 sm:space-y-6">
          <fieldset className={panel} disabled={busy}>
            {step(1, 'Delivery address')}
            {savedList.length > 0 && (
              <select id="saved-address" aria-label="Saved addresses" value={pickedId} onChange={pick} className="mb-4 w-full rounded-tag border border-line bg-shelf px-3 py-2.5 text-sm text-tag focus:outline-none focus-visible:border-glass">
                {savedList.map((a) => <option key={a.id} value={a.id}>{a.label}{a.isDefault ? ' (default)' : ''}: {a.line1}, {a.city}</option>)}
                <option value="">A different address</option>
              </select>
            )}
            {showFields ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {ADDRESS_FIELDS.map(([key, label, ac]) => (
                  <Field key={key} label={label} name={key} autoComplete={ac} value={form[key] ?? ''} onChange={update(key)} error={errors[key]}
                    className={key === 'line1' ? 'sm:col-span-2' : ''} inputMode={key === 'postalCode' ? 'numeric' : key === 'phone' ? 'tel' : undefined} />
                ))}
                {canSave && (
                  <div className="space-y-3 sm:col-span-2">
                    <label className="flex items-center gap-2 text-sm text-tag">
                      <input type="checkbox" checked={saveIt} onChange={(e) => setSaveIt(e.target.checked)} className="size-4 accent-glass" />
                      Save this address to my account
                    </label>
                    {saveIt && <Field label="Name it" value={saveLabel} onChange={(e) => setSaveLabel(e.target.value)} error={errors.saveLabel} hint="Like Home or Office." maxLength={30} />}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-start justify-between gap-3 rounded-tag border border-line bg-shelf px-4 py-3 text-sm">
                <address className="not-italic leading-relaxed text-mute">
                  <span className="font-semibold text-tag">{form.fullName}</span> · {form.phone}<br />
                  {form.line1}, {form.city}, {form.province} {form.postalCode}
                </address>
                <button type="button" onClick={() => setPickedId('')} className="shrink-0 font-semibold text-tag underline underline-offset-4 hover:text-tag-2">Edit</button>
              </div>
            )}
          </fieldset>

          {choices.length > 0 && (
            <fieldset className={panel} disabled={busy}>
              {step(2, 'Payment method')}
              <div className="divide-y divide-line overflow-hidden rounded-tag border border-line">
                {choices.map(([k, label, about, Icon]) => (
                  <label key={k} className="flex cursor-pointer items-start gap-3 px-3 py-2.5 transition-colors hover:bg-shelf has-[:checked]:bg-[#d6b26e]/10 sm:px-4">
                    <input type="radio" name="payment-method" value={k} checked={pickedMethod === k} onChange={() => setMethod(k)} className="mt-2 size-4 shrink-0 accent-[#d6b26e]" />
                    <PaymentIcon icon={Icon} className="h-7 w-11 shrink-0 text-glass" />
                    <span className="min-w-0 pt-1">
                      <span className="block text-sm font-semibold text-tag">{label}</span>
                      {pickedMethod === k && <span className="mt-0.5 block text-xs text-mute">{about}</span>}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>

        <div className="space-y-3 lg:sticky lg:top-24">
          <OrderSummary quote={quote} loading={loading}>
            {failure && (
              <div className="mt-5">
                <ErrorBlock message={failure.message} />
                {failure.backToCart && <Link to="/cart" className="mt-2 inline-block font-semibold underline">Review your cart</Link>}
              </div>
            )}
            {user && !isAdmin ? (
              <button type="submit" disabled={busy || loading || !quote?.canCheckout} className={`${btn.bid} mt-4 w-full rounded-full py-3.5 text-lg`}>
                {busy ? 'Placing order…' : 'Place order'}
              </button>
            ) : (
              <Link to="/login" state={{ from: '/checkout' }} className={`${btn.tag} mt-4 w-full py-3.5 text-lg`}>Log in to place order</Link>
            )}
            <p className="mt-2 text-sm text-mute">{pickedMethod === 'cod'
              ? 'You pay the courier in cash when your order arrives.'
              : 'The payment details show on the next screen. Placing the order holds the stock for 24 hours.'}</p>
          </OrderSummary>
          <p className="text-center text-xs text-mute"><Link to="/cart" className={btn.link}>Back to cart</Link> to change items, courier or promo code.</p>
        </div>
      </form>
    </div>
  );
}

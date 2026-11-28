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

const FIELDS = [
  ['fullName', 'Full name', 'name'],
  ['phone', 'Mobile number', 'tel'],
  ['line1', 'House no., street, barangay', 'address-line1'],
  ['city', 'City / municipality', 'address-level2'],
  ['province', 'Province', 'address-level1'],
  ['postalCode', 'Postal code', 'postal-code'],
];

function validate(form) {
  const errors = {};
  for (const [key, label] of FIELDS) if (!form[key]?.trim()) errors[key] = `Enter your ${label.toLowerCase()}.`;
  if (form.phone && !/^(\+63|0)9\d{9}$/.test(form.phone.replace(/[\s-]/g, ''))) errors.phone = 'Use a PH mobile number like 0917 123 4567.';
  if (form.postalCode && !/^\d{4}$/.test(form.postalCode.trim())) errors.postalCode = 'Postal codes have 4 digits.';
  return errors;
}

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

  if (items.length === 0 && !busy) return <Navigate to="/cart" replace />;

  const update = (key) => (e) => {
    const next = { ...form, [key]: e.target.value };
    setForm(next);
    // Keep what the visitor typed if they leave and come back.
    sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify({ ...loadCheckout(), address: next }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(form);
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
      clear();
      navigate(`/account/orders/${data.order.number}`, { replace: true, state: { placed: true } });
    } catch (err) {
      const code = err?.response?.data?.error?.code;
      setErrors(addressErrors(err?.response?.data?.error?.fields));
      setFailure({ message: errorMessage(err), backToCart: code === 'STOCK_CHANGED' || code === 'PROMO_INVALID' || err?.response?.data?.error?.fields?.shippingMethodId });
      setBusy(false);
    }
  };

  const isAdmin = user?.role === 'admin';
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <PageTitle sub="Check your delivery details. Prices and stock are confirmed by the server when you place the order.">Checkout</PageTitle>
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
      <form noValidate onSubmit={submit} className="grid items-start gap-10 lg:grid-cols-[1fr_24rem]">
        <fieldset className="grid gap-5 sm:grid-cols-2" disabled={busy}>
          <legend className="mb-5 font-condensed text-xl font-extrabold uppercase text-tag">Delivery address</legend>
          {FIELDS.map(([key, label, ac]) => (
            <Field key={key} label={label} name={key} autoComplete={ac} value={form[key] ?? ''} onChange={update(key)} error={errors[key]}
              className={key === 'line1' ? 'sm:col-span-2' : ''} inputMode={key === 'postalCode' ? 'numeric' : key === 'phone' ? 'tel' : undefined} />
          ))}
          <p className="sm:col-span-2"><Link to="/cart" className={btn.link}>Back to cart</Link> to change items, delivery or promo code.</p>
        </fieldset>

        <div className="lg:sticky lg:top-24">
          <OrderSummary quote={quote} loading={loading}>
            {failure && (
              <div className="mt-5 [&_p]:text-tag-ink">
                <ErrorBlock message={failure.message} />
                {failure.backToCart && <Link to="/cart" className="mt-2 inline-block font-semibold underline">Review your cart</Link>}
              </div>
            )}
            {user && !isAdmin ? (
              <button type="submit" disabled={busy || loading || !quote?.canCheckout} className={`${btn.bid} mt-4 w-full py-3.5 text-lg`}>
                {busy ? 'Placing order…' : 'Place order'}
              </button>
            ) : (
              <Link to="/login" state={{ from: '/checkout' }} className={`${btn.tag} mt-4 w-full py-3.5 text-lg`}>Log in to place order</Link>
            )}
            <p className="mt-2 text-sm text-tag-mute">You'll pay online on the next screen once Xendit is connected. Placing the order holds the stock for you.</p>
          </OrderSummary>
        </div>
      </form>
    </div>
  );
}

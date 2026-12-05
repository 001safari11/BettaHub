/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { LogOut, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { btn } from './ui.jsx';

/** Every admin area, most used first, with one line on what it is for (also shown as the guide on Overview). */
export const ADMIN_AREAS = [
  { to: '/admin', label: 'Overview', end: true, about: 'Sales, stock running low, and what still needs setting up.' },
  { to: '/admin/orders', label: 'Orders', about: 'See new orders, mark them paid, add tracking and ship, or cancel.' },
  { to: '/admin/products', label: 'Products', about: 'Add fish and supplies, upload photos, change prices and stock.' },
  { to: '/admin/store', label: 'Store & payments', about: 'Contact details, GCash, bank accounts, QR codes, cash on delivery and the FAQ.' },
  { to: '/admin/messages', label: 'Inbox', about: 'Messages from the Contact page and the chat.' },
  { to: '/admin/shipping', label: 'Shipping', about: 'Couriers buyers can choose and their fees.' },
  { to: '/admin/appointments', label: 'Appointments', about: 'Pickup and care consultation bookings, and your opening days.' },
  { to: '/admin/refunds', label: 'Refunds', about: 'Refund requests from buyers (for example a fish that arrived dead).' },
  { to: '/admin/reviews', label: 'Reviews', about: 'Approve or hide buyer reviews.' },
  { to: '/admin/ratings', label: 'Ratings', about: 'Star ratings of the shop and of this website.' },
  { to: '/admin/promo-codes', label: 'Promos', about: 'Discount codes buyers type in the cart.' },
  { to: '/admin/customers', label: 'Customers', about: 'Buyer accounts and what each has ordered.' },
  { to: '/admin/payments', label: 'Online payments', about: 'Card and e-wallet payments made through Xendit (once it is turned on).' },
];

export function AdminLayout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <div className="mt-10 flex flex-wrap items-end justify-between gap-4 border-b border-line">
        <div>
          <p className="font-condensed text-5xl font-extrabold uppercase leading-none text-tag">Admin</p>
          <nav aria-label="Admin" className="mt-5 flex flex-wrap gap-x-1">
            {ADMIN_AREAS.map((t) => (
              <NavLink key={t.to} to={t.to} end={t.end}
                className={({ isActive }) => `whitespace-nowrap border-b-2 px-3 pb-3 pt-1 font-semibold ${isActive ? 'border-tag text-tag' : 'border-transparent text-mute hover:text-tag'}`}>
                {t.label}
              </NavLink>
            ))}
          </nav>
        </div>
        <button type="button" className={`${btn.ghost} mb-3`} onClick={() => { logout(); navigate('/'); }}><LogOut className="size-4" aria-hidden="true" />Log out</button>
      </div>
      <div className="pt-8"><Outlet /></div>
    </div>
  );
}

/** Read and write list filters in the URL, so a filtered view can be bookmarked and survives reloads. */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const get = (k) => params.get(k) ?? '';
  const set = (k, v) => {
    const next = new URLSearchParams(params);
    if (v === '' || v == null) next.delete(k); else next.set(k, v);
    if (k !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };
  const query = Object.fromEntries(params.entries());
  return { get, set, query, page: Number(params.get('page') ?? 1) };
}

export function SearchBox({ value, onSearch, label }) {
  const [term, setTerm] = useState(value);
  useEffect(() => { setTerm(value); }, [value]);
  return (
    <form role="search" className="relative min-w-60 flex-1" onSubmit={(e) => { e.preventDefault(); onSearch(term.trim()); }}>
      <label className="sr-only" htmlFor="admin-search">{label}</label>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" aria-hidden="true" />
      <input id="admin-search" type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={label}
        className="w-full rounded-tag border border-line bg-shelf py-2.5 pl-9 pr-3 text-tag placeholder:text-mute/80 focus:outline-none focus-visible:border-glass" />
    </form>
  );
}

export function Select({ label, value, onChange, options }) {
  return (
    <label className="flex items-center gap-2 text-sm text-mute">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded-tag border border-line bg-shelf px-3 py-2.5 font-semibold text-tag focus:outline-none focus-visible:border-glass">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

export function Table({ caption, head, children, minWidth = '48rem' }) {
  return (
    <div className="overflow-x-auto rounded-tag border border-line">
      <table className="w-full text-left" style={{ minWidth }}>
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-shelf text-sm text-mute">
          <tr>{head.map(([label, right]) => <th key={label} scope="col" className={`px-4 py-3 font-semibold ${right ? 'text-right' : ''}`}>{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function Pager({ data, page, onPage }) {
  const pages = Math.max(1, Math.ceil(data.total / data.limit));
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-mute">
      <p><span className="font-semibold text-tag tabular">{data.total}</span> total</p>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <button type="button" className={btn.ghost} disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
          <span className="tabular">Page {page} of {pages}</span>
          <button type="button" className={btn.ghost} disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}

export const td = 'px-4 py-3';

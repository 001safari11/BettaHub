/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LogOut, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { btn } from './ui.jsx';

/** Every admin area, most used first, with one line on what it is for (also shown as the guide on Overview). */
export const ADMIN_AREAS = [
  { to: '/admin', label: 'Overview', end: true, about: 'Sales, stock running low, and what still needs setting up.' },
  { to: '/admin/orders', label: 'Orders', about: 'See new orders, mark them paid, add tracking and ship, or cancel.' },
  { to: '/admin/messages', label: 'Inbox', about: 'Messages from the Contact page and the chat.' },
  { to: '/admin/products', label: 'Products', about: 'Add fish and supplies, upload photos, change prices and stock.' },
  { to: '/admin/store', label: 'Store & payments', about: 'Contact details, GCash, bank accounts, QR codes, cash on delivery and the FAQ.' },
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
  const { pathname } = useLocation();
  const nav = useRef(null);
  // Smaller text on phones while in admin only (see admin-compact in index.css).
  useEffect(() => {
    document.documentElement.classList.add('admin-compact');
    return () => document.documentElement.classList.remove('admin-compact');
  }, []);
  // On phones the menu is one sideways-scrolling row: keep the open page's tab in view, and show arrows
  // (with a fade) on the side that has more tabs, so it is clear the row goes on.
  const [more, setMore] = useState({ left: false, right: false });
  const measure = () => {
    const el = nav.current;
    if (el) setMore({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };
  useEffect(() => {
    const el = nav.current, on = el?.querySelector('[aria-current="page"]');
    if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [pathname]);
  const scrollBy = (dir) => nav.current?.scrollBy({ left: dir * nav.current.clientWidth * 0.7, behavior: 'smooth' });
  const arrow = 'absolute top-0 z-10 flex h-[calc(100%-0.75rem)] w-12 items-center text-tag sm:hidden';
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <div className="mt-6 border-b border-line sm:mt-10">
        <div className="flex items-center justify-between gap-4">
          <p className="font-condensed text-3xl font-extrabold uppercase leading-none text-tag sm:text-5xl">Admin</p>
          <button type="button" className={`${btn.ghost} max-sm:px-3 max-sm:py-1.5 max-sm:text-sm`} onClick={() => { logout(); navigate('/'); }}><LogOut className="size-4" aria-hidden="true" />Log out</button>
        </div>
        {/* Phones: one row of pills that scrolls sideways. Wider screens: underlined tabs that wrap. */}
        <div className="relative">
        <nav ref={nav} aria-label="Admin" onScroll={measure}
          className="relative -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:mt-5 sm:flex-wrap sm:gap-x-0.5 sm:gap-y-0 sm:overflow-visible sm:px-0 sm:pb-0">
          {ADMIN_AREAS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end}
              className={({ isActive }) => `shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors sm:rounded-none sm:border-0 sm:border-b-2 sm:px-2.5 sm:pb-3 sm:pt-1 sm:text-[15px] ${isActive ? 'border-[#d6b26e] bg-[#d6b26e] text-tag-ink sm:border-tag sm:bg-transparent sm:text-tag' : 'border-line text-mute hover:text-tag sm:border-transparent'}`}>
              {t.label}
            </NavLink>
          ))}
        </nav>
        {more.left && (
          <button type="button" aria-label="Show earlier admin pages" onClick={() => scrollBy(-1)}
            className={`${arrow} -left-4 justify-start bg-gradient-to-r from-ink from-40% to-transparent pl-2`}><ChevronLeft className="size-5" aria-hidden="true" /></button>
        )}
        {more.right && (
          <button type="button" aria-label="Show more admin pages" onClick={() => scrollBy(1)}
            className={`${arrow} -right-4 justify-end bg-gradient-to-l from-ink from-40% to-transparent pr-2`}><ChevronRight className="size-5" aria-hidden="true" /></button>
        )}
        </div>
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
  // On phones each row shows as a card (see .admin-table in index.css): every cell gets its column's name
  // as a label. Copied after each render, so rows added later get theirs too.
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelectorAll('tbody tr').forEach((tr) => [...tr.cells].forEach((cell, i) => cell.setAttribute('data-label', head[i]?.[0] ?? '')));
  });
  return (
    <div className="overflow-x-auto rounded-tag border border-line">
      <table ref={ref} className="admin-table w-full text-left" style={{ '--min-w': minWidth }}>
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

/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarDays, CreditCard, Fish, LayoutDashboard, LogOut, MessageCircle, MoreHorizontal, Package, ReceiptText, Search, Star,
  Store, Tag, ThumbsUp, Truck, Undo2, Users, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import { btn } from './ui.jsx';

/** Every admin area, grouped, with one line on what it is for (also shown as the guide on Overview). `badge` names a count from /admin/summary. */
export const ADMIN_AREAS = [
  { to: '/admin', label: 'Overview', end: true, icon: LayoutDashboard, group: 'Daily', about: 'Sales, stock running low, and what still needs setting up.' },
  { to: '/admin/orders', label: 'Orders', icon: Package, group: 'Daily', badge: 'ordersToDo', about: 'See new orders, mark them paid, add tracking and ship, or cancel.' },
  { to: '/admin/sales', label: 'Sales', icon: ReceiptText, group: 'Daily', about: 'A receipt for every checkout (items, pieces, prices) and what sold each month. Printable.' },
  { to: '/admin/messages', label: 'Inbox', icon: MessageCircle, group: 'Daily', badge: 'inbox', about: 'Chats with customers, photos and videos, and messages from the Contact page.' },
  { to: '/admin/appointments', label: 'Appointments', icon: CalendarDays, group: 'Daily', badge: 'pendingAppointments', about: 'Pickup and care consultation bookings, and your opening days.' },
  { to: '/admin/refunds', label: 'Refunds', icon: Undo2, group: 'Daily', badge: 'openRefunds', about: 'Refund requests from buyers (for example a fish that arrived dead).' },
  { to: '/admin/products', label: 'Products', icon: Fish, group: 'Shop', about: 'Add fish and supplies, upload photos, change prices and stock.' },
  { to: '/admin/promo-codes', label: 'Promos', icon: Tag, group: 'Shop', about: 'Discount codes buyers type in the cart.' },
  { to: '/admin/shipping', label: 'Shipping', icon: Truck, group: 'Shop', about: 'Couriers buyers can choose and their fees.' },
  { to: '/admin/store', label: 'Store & payments', icon: Store, group: 'Shop', about: 'Contact details, GCash, bank accounts, QR codes, cash on delivery and the FAQ.' },
  { to: '/admin/customers', label: 'Customers', icon: Users, group: 'People', about: 'Buyer accounts and what each has ordered.' },
  { to: '/admin/reviews', label: 'Reviews', icon: Star, group: 'People', about: 'Approve or hide buyer reviews.' },
  { to: '/admin/ratings', label: 'Ratings', icon: ThumbsUp, group: 'People', about: 'Star ratings of the shop and of this website.' },
  { to: '/admin/payments', label: 'Online payments', icon: CreditCard, group: 'People', about: 'Card and e-wallet payments made through Xendit (once it is turned on).' },
];
const GROUPS = ['Daily', 'Shop', 'People'];
const PHONE_BAR = ['/admin', '/admin/orders', '/admin/messages', '/admin/products'];

/** Counts for the menu badges, refreshed every 30 seconds while the admin is open. */
function useBadges(pathname) {
  const [counts, setCounts] = useState({});
  useEffect(() => {
    let live = true;
    const load = () => api.get('/admin/summary').then(({ data: d }) => live && setCounts({ ...d, inbox: d.unreadChats + d.newMessages }), () => {});
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => { live = false; clearInterval(t); };
  }, [pathname]);
  return counts;
}

const Badge = ({ n, className = '' }) => (n > 0
  ? <span className={`tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-bid px-1.5 text-[11px] font-bold leading-none text-white ${className}`}>{n > 99 ? '99+' : n}<span className="sr-only"> waiting</span></span>
  : null);

const glass = 'rounded-3xl border border-gold/25 bg-gradient-to-b from-shelf-2/90 to-shelf/80 shadow-[0_0_48px_-16px_rgb(214_178_110/0.35)]';

function SideLink({ a, counts }) {
  const Icon = a.icon;
  return (
    <NavLink to={a.to} end={a.end}
      className={({ isActive }) => `flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[15px] font-semibold transition-colors ${isActive
        ? 'bg-gradient-to-r from-gold to-gold-2/80 text-tag-ink shadow-[0_0_24px_-6px_rgb(214_178_110/0.6)]'
        : 'text-mute hover:bg-shelf-2 hover:text-tag'}`}>
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{a.label}</span>
      <Badge n={counts[a.badge]} />
    </NavLink>
  );
}

export function AdminLayout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const counts = useBadges(pathname);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [pathname]);
  // Smaller text on phones while in admin only (see admin-compact in index.css).
  useEffect(() => {
    document.documentElement.classList.add('admin-compact');
    return () => document.documentElement.classList.remove('admin-compact');
  }, []);
  const current = [...ADMIN_AREAS].reverse().find((a) => (a.end ? pathname === a.to : pathname.startsWith(a.to))) ?? ADMIN_AREAS[0];
  const out = () => { logout(); navigate('/'); };
  const moreCount = ADMIN_AREAS.filter((a) => !PHONE_BAR.includes(a.to)).reduce((n, a) => n + (counts[a.badge] ?? 0), 0);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-28 sm:px-6 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8 lg:pb-16">
      {/* Computers: a sticky side menu in groups. */}
      <aside className="hidden lg:block">
        <nav aria-label="Admin" className={`${glass} sticky top-24 mt-8 space-y-5 p-3`}>
          {GROUPS.map((g) => (
            <div key={g}>
              <p className="px-3.5 pb-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-gold/80">{g}</p>
              <div className="space-y-1">{ADMIN_AREAS.filter((a) => a.group === g).map((a) => <SideLink key={a.to} a={a} counts={counts} />)}</div>
            </div>
          ))}
          <button type="button" onClick={out} className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[15px] font-semibold text-mute hover:bg-shelf-2 hover:text-tag">
            <LogOut className="size-5" aria-hidden="true" />Log out
          </button>
        </nav>
      </aside>

      <div className="min-w-0">
        <div className="mb-6 mt-6 flex items-start justify-between gap-4 sm:mt-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Admin</p>
            <p className="mt-1 font-condensed text-3xl font-extrabold uppercase leading-none text-tag sm:text-4xl">{current.label}</p>
            <p className="mt-2 max-w-prose text-sm text-mute">{current.about}</p>
          </div>
          <button type="button" className={`${btn.ghost} shrink-0 whitespace-nowrap rounded-2xl max-sm:px-3 max-sm:py-1.5 max-sm:text-sm lg:hidden`} onClick={out}><LogOut className="size-4" aria-hidden="true" />Log out</button>
        </div>
        <Outlet />
      </div>

      {/* Phones and tablets: the four most used pages, and More for the rest. */}
      <nav aria-label="Admin" className={`${glass} fixed inset-x-2 bottom-2 z-40 grid grid-cols-5 gap-1 p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden`}>
        {PHONE_BAR.map((to) => {
          const a = ADMIN_AREAS.find((x) => x.to === to);
          const Icon = a.icon;
          return (
            <NavLink key={to} to={to} end={a.end}
              className={({ isActive }) => `relative flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-semibold ${isActive ? 'bg-gradient-to-b from-gold to-gold-2/80 text-tag-ink' : 'text-mute'}`}>
              <Icon className="size-5" aria-hidden="true" />{a.label}
              <Badge n={counts[a.badge]} className="absolute right-1.5 top-1" />
            </NavLink>
          );
        })}
        <button type="button" onClick={() => setMore(true)} aria-expanded={more}
          className={`relative flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-semibold ${PHONE_BAR.includes(current.to) ? 'text-mute' : 'bg-gradient-to-b from-gold to-gold-2/80 text-tag-ink'}`}>
          <MoreHorizontal className="size-5" aria-hidden="true" />More
          <Badge n={moreCount} className="absolute right-1.5 top-1" />
        </button>
      </nav>
      {more && (
        <div className="fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setMore(false)}>
          <section role="dialog" aria-label="All admin pages" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && setMore(false)}
            className={`${glass} absolute inset-x-2 bottom-2 max-h-[80dvh] overflow-y-auto bg-shelf p-3`}>
            <div className="mb-2 flex items-center justify-between px-2">
              <p className="font-semibold text-tag">All pages</p>
              <button type="button" onClick={() => setMore(false)} className="inline-flex size-9 items-center justify-center rounded-full text-tag hover:bg-shelf-2" autoFocus>
                <X className="size-5" aria-hidden="true" /><span className="sr-only">Close</span>
              </button>
            </div>
            {GROUPS.map((g) => (
              <div key={g} className="mb-3">
                <p className="px-3.5 pb-1 text-xs font-semibold uppercase tracking-[0.18em] text-gold/80">{g}</p>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">{ADMIN_AREAS.filter((a) => a.group === g).map((a) => <SideLink key={a.to} a={a} counts={counts} />)}</div>
              </div>
            ))}
            <Link to="/" className="mt-1 flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[15px] font-semibold text-mute hover:bg-shelf-2">View the shop</Link>
          </section>
        </div>
      )}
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

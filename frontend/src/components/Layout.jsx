import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Fish, Menu, Search, ShoppingCart, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import Footer from './Footer.jsx';
import { sendVisit } from '../lib/visit.js';
import CartToast from './CartToast.jsx';
import ChatWidget from './ChatWidget.jsx';

// The wide-screen bar, as in the owner's reference.
const TOP = [
  { to: '/shop?type=fish', label: 'Shop Bettas' },
  { to: '/shop?type=fish&sort=newest', label: 'New Spawns' },
  { to: '/policies/shipping', label: 'Shipping & Guarantee' },
  { to: '/appointments', label: 'Book a visit' },
];
// The phone menu keeps every page.
const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/shop', label: 'Shop' },
  { to: '/shop?type=fish&sort=newest', label: 'New Spawns' },
  { to: '/appointments', label: 'Book a visit' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

const navCls = ({ isActive }) =>
  `px-1 py-2 text-[15px] font-semibold transition-colors ${isActive ? 'text-tag underline decoration-tag decoration-2 underline-offset-[10px]' : 'text-mute hover:text-tag'}`;

export function Wordmark() {
  return (
    <Link to="/" className="inline-flex shrink-0 items-center gap-1.5 font-expanded text-lg font-black uppercase tracking-tight text-tag max-[380px]:text-base sm:text-xl" aria-label="BettaHub home">
      <Fish className="size-5 text-gold sm:size-6" aria-hidden="true" />Betta<span className="text-mute">Hub</span>
    </Link>
  );
}

/** The search box in the bar: sends the words to the shop's own search. */
function HeaderSearch() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  return (
    <form role="search" className="relative hidden xl:block" onSubmit={(e) => { e.preventDefault(); navigate(term.trim() ? `/shop?search=${encodeURIComponent(term.trim())}` : '/shop'); }}>
      <label htmlFor="header-search" className="sr-only">Search lots</label>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" aria-hidden="true" />
      <input id="header-search" type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search lots or strains…"
        className="w-56 rounded-lg border border-line bg-shelf/80 py-2 pl-9 pr-3 text-sm text-tag placeholder:text-mute focus:border-gold/60 focus:outline-none" />
    </form>
  );
}

export default function Layout() {
  const { user } = useAuth();
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  // Tell the shop someone is here (a page view, then a check-in each minute while the page is open). Not inside the admin.
  useEffect(() => {
    if (pathname.startsWith('/admin')) return undefined;
    sendVisit(pathname);
    const t = setInterval(() => document.visibilityState === 'visible' && sendVisit(pathname, true), 60_000);
    return () => clearInterval(t);
  }, [pathname]);

  const accountTo = user ? (user.role === 'admin' ? '/admin' : '/account') : '/login';
  const accountLabel = user ? (user.role === 'admin' ? 'Admin' : 'Account') : 'Log in';

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 bg-tag px-4 py-2 text-tag-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-line/70 bg-ink/92 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-7xl sm:h-16 items-center gap-3 px-4 max-[380px]:px-3 sm:gap-6 sm:px-6">
          <Wordmark />
          <nav aria-label="Main" className="mx-auto hidden items-center gap-5 whitespace-nowrap text-sm lg:flex xl:gap-7 [&>a]:!text-sm">
            {TOP.map((n) => <Link key={n.label} to={n.to} className={navCls({ isActive: false })}>{n.label}</Link>)}
          </nav>
          {/* Phones: three evenly spaced 32px controls; a bordered cart with its count from tablets up. */}
          <div className="ml-auto flex items-center gap-3 max-[380px]:gap-2.5 sm:gap-3 lg:ml-0">
            <HeaderSearch />
            <Link to="/cart" className="relative inline-flex size-8 items-center justify-center rounded-tag font-semibold text-gold hover:text-gold-2 sm:size-auto sm:gap-1.5 sm:px-1">
              <ShoppingCart className="size-5 sm:size-[18px]" aria-hidden="true" />
              <span className="tabular absolute -right-1 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold leading-none text-tag-ink sm:static sm:h-auto sm:min-w-0 sm:bg-transparent sm:p-0 sm:text-sm sm:font-semibold sm:text-gold">
                <span className="max-sm:hidden" aria-hidden="true">(</span>{count}<span className="max-sm:hidden" aria-hidden="true">)</span>
              </span>
              <span className="sr-only">{count === 1 ? 'item' : 'items'} in cart</span>
            </Link>
            {user ? (
              <Link to={accountTo} className="hidden items-center gap-2 rounded-tag px-2 py-2 text-[15px] font-semibold text-mute hover:text-tag whitespace-nowrap lg:inline-flex">
                <User className="size-4" aria-hidden="true" />{accountLabel}
              </Link>
            ) : (
              <Link to="/signup" className="inline-flex h-8 items-center whitespace-nowrap rounded-lg bg-tag px-3 text-[13px] font-semibold text-tag-ink hover:bg-tag-2 sm:h-9 sm:px-4 sm:text-sm">Sign up</Link>
            )}
            <button type="button" className="-mr-1 inline-flex size-8 items-center justify-center rounded-tag text-tag sm:mr-0 sm:size-10 lg:hidden" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)}>
              {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
              <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-nav" aria-label="Main" className="border-t border-line px-4 pb-4 lg:hidden">
            {[...NAV, { to: accountTo, label: accountLabel }].map((n) => (
              <NavLink key={n.to + n.label} to={n.to} end={n.end} className={({ isActive }) => `block border-b border-line/60 py-3.5 text-lg font-semibold ${isActive ? 'text-tag' : 'text-mute'}`}>{n.label}</NavLink>
            ))}
          </nav>
        )}
      </header>
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      {!pathname.startsWith('/admin') && <Footer />}
      <CartToast />
      <ChatWidget />
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, ShoppingBag, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import Footer from './Footer.jsx';
import { sendVisit } from '../lib/visit.js';
import CartToast from './CartToast.jsx';
import ChatWidget from './ChatWidget.jsx';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/shop', label: 'Shop' },
  { to: '/appointments', label: 'Book a visit' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

const navCls = ({ isActive }) =>
  `px-1 py-2 text-[15px] font-semibold transition-colors ${isActive ? 'text-tag underline decoration-tag decoration-2 underline-offset-[10px]' : 'text-mute hover:text-tag'}`;

export function Wordmark() {
  return (
    <Link to="/" className="shrink-0 font-expanded text-lg font-black uppercase tracking-tight text-tag max-[380px]:text-base sm:text-xl" aria-label="BettaHub home">
      Betta<span className="text-mute">Hub</span>
    </Link>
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
          <nav aria-label="Main" className="ml-6 hidden items-center gap-6 whitespace-nowrap lg:flex">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={navCls}>{n.label}</NavLink>)}
          </nav>
          {/* Phones: three evenly spaced 32px controls; a bordered cart with its count from tablets up. */}
          <div className="ml-auto flex items-center gap-3 max-[380px]:gap-2.5 sm:gap-2">
            <Link to={accountTo} className="hidden items-center gap-2 rounded-tag px-3 py-2 text-[15px] font-semibold text-mute hover:text-tag whitespace-nowrap lg:inline-flex">
              <User className="size-4" aria-hidden="true" />{accountLabel}
            </Link>
            {!user && (
              <Link to="/signup" className="inline-flex h-8 items-center whitespace-nowrap rounded-tag bg-tag px-3 text-[13px] font-semibold text-tag-ink hover:bg-tag-2 sm:h-auto sm:py-2 sm:text-base">
                <span className="sm:hidden">Sign up</span><span className="hidden sm:inline">Create account</span>
              </Link>
            )}
            <Link to="/cart" className="relative inline-flex size-8 items-center justify-center rounded-tag font-semibold text-tag hover:text-tag-2 sm:size-auto sm:gap-2 sm:border sm:border-line sm:px-3 sm:py-2 sm:hover:border-glass/50">
              <ShoppingBag className="size-5 sm:size-4" aria-hidden="true" />
              <span className="tabular absolute -right-1 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#d6b26e] px-1 text-[10px] font-bold leading-none text-tag-ink sm:static sm:h-auto sm:min-w-0 sm:bg-transparent sm:p-0 sm:text-base sm:font-semibold sm:text-tag">{count}</span>
              <span className="sr-only">{count === 1 ? 'item' : 'items'} in cart</span>
            </Link>
            <button type="button" className="-mr-1 inline-flex size-8 items-center justify-center rounded-tag text-tag sm:mr-0 sm:size-10 lg:hidden" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)}>
              {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
              <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-nav" aria-label="Main" className="border-t border-line px-4 pb-4 lg:hidden">
            {[...NAV, { to: accountTo, label: accountLabel }].map((n) => (
              <NavLink key={n.to + n.label} to={n.to} end={n.end} className={({ isActive }) => `block border-b border-line/60 py-2.5 text-[15px] font-semibold ${isActive ? 'text-tag' : 'text-mute'}`}>{n.label}</NavLink>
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

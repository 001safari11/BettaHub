import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, ShoppingBag, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import Footer from './Footer.jsx';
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
    <Link to="/" className="font-expanded text-xl font-black uppercase tracking-tight text-tag" aria-label="BettaHub home">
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

  const accountTo = user ? (user.role === 'admin' ? '/admin' : '/account') : '/login';
  const accountLabel = user ? (user.role === 'admin' ? 'Admin' : 'Account') : 'Log in';

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 bg-tag px-4 py-2 text-tag-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-line/70 bg-ink/92 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
          <Wordmark />
          <nav aria-label="Main" className="ml-6 hidden items-center gap-6 whitespace-nowrap lg:flex">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={navCls}>{n.label}</NavLink>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link to={accountTo} className="hidden items-center gap-2 rounded-tag px-3 py-2 text-[15px] font-semibold text-mute hover:text-tag whitespace-nowrap lg:inline-flex">
              <User className="size-4" aria-hidden="true" />{accountLabel}
            </Link>
            {!user && (
              <Link to="/signup" className="inline-flex items-center whitespace-nowrap rounded-tag bg-tag px-3 py-2 font-semibold text-tag-ink hover:bg-tag-2">
                <span className="sm:hidden">Sign up</span><span className="hidden sm:inline">Create account</span>
              </Link>
            )}
            <Link to="/cart"className="relative inline-flex items-center gap-2 rounded-tag border border-line px-3 py-2 font-semibold text-tag hover:border-glass/50">
              <ShoppingBag className="size-4" aria-hidden="true" />
              <span className="tabular">{count}</span>
              <span className="sr-only">{count === 1 ? 'item' : 'items'} in cart</span>
            </Link>
            <button type="button" className="inline-flex size-10 items-center justify-center rounded-tag text-tag lg:hidden" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)}>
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
      <Footer />
      <CartToast />
      <ChatWidget />
    </div>
  );
}

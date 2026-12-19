import { Link } from 'react-router-dom';
import { Mail, MapPin, Phone } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { RatingForm } from './ReviewForm.jsx';
import { Wordmark } from './Layout.jsx';
import SocialIcon from './art/SocialIcon.jsx';

const YEAR = new Date().getFullYear();

const COLUMNS = [
  { title: 'Shop', links: [['All lots', '/shop'], ['Live bettas', '/shop?category=live-bettas'], ['Supplies', '/shop?type=supply']] },
  { title: 'Help', links: [['Shipping information', '/policies/shipping'], ['Return & refund policy', '/policies/returns'], ['FAQ', '/contact#faq'], ['Contact us', '/contact']] },
  { title: 'BettaHub', links: [['About us', '/about'], ['Privacy policy', '/policies/privacy'], ['Terms & conditions', '/policies/terms']] },
];

export default function Footer() {
  const { data: info } = useApi('/store-info');
  return (
    <footer className="mt-16 border-t border-line bg-shelf sm:mt-24">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 text-sm sm:py-14 sm:px-6 sm:text-base md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Wordmark />
          <p className="mt-3 max-w-xs text-mute">{info?.tagline || 'Live bettas and the supplies to keep them, shipped across the Philippines.'}</p>
          {info && (
            <address className="mt-5 space-y-2 not-italic text-mute">
              <p className="flex items-center gap-2"><Mail className="size-4" aria-hidden="true" /><a className="hover:text-tag" href={`mailto:${info.email}`}>{info.email}</a></p>
              <p className="flex items-center gap-2"><Phone className="size-4" aria-hidden="true" /><a className="hover:text-tag" href={`tel:${(info.phone ?? "").replace(/[^\d+]/g, '')}`}>{info.phone}</a></p>
              <p className="flex items-center gap-2"><MapPin className="size-4" aria-hidden="true" />{info.address}</p>
              {info.placeholder && <p className="text-xs text-warn">Placeholder contact details until the real ones are set.</p>}
            </address>
          )}
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="font-condensed text-sm font-bold uppercase tracking-widest text-tag">{col.title}</h2>
            <ul className="mt-4 space-y-2.5">
              {col.links.map(([label, to]) => <li key={to}><Link to={to} className="text-mute hover:text-tag">{label}</Link></li>)}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 text-sm text-mute sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p>© {YEAR} BettaHub. All rights reserved.</p>
            <details className="mt-2">
              <summary className="cursor-pointer text-mute hover:text-tag">Rate this website</summary>
              <RatingForm className="mt-3 max-w-md text-base" label="What could be better? (optional)" maxLength={500} submitLabel="Send rating"
                hint="Only the shop sees this." doneText="Thanks! That helps us improve the site." send={(body) => api.post('/site-rating', body)} />
            </details>
          </div>
          <ul className="flex gap-2" aria-label="Social media">
            {info?.social.map((s) => (
              <li key={s.platform}>
                <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex size-10 items-center justify-center rounded-tag border border-line hover:border-glass/50 hover:text-tag">
                  <SocialIcon platform={s.platform} /><span className="sr-only">BettaHub on {s.label}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}

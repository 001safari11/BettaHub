import { Link } from 'react-router-dom';
import { ArrowRight, Droplets, Fish, Home as HomeIcon, ShieldCheck } from 'lucide-react';
import { useApi } from '../lib/useApi.js';
import { useDemo } from '../lib/useDemo.js';
import { useAuth } from '../context/AuthContext.jsx';
import { peso } from '../lib/format.js';
import JarLine from '../components/JarLine.jsx';
import ProductLot from '../components/ProductLot.jsx';
import BettaArt from '../components/art/BettaArt.jsx';
import { btn, ErrorBlock, LoadingBlock, SampleNote, Stars } from '../components/ui.jsx';

const TAILS = [
  { tail: 'halfmoon', label: 'Halfmoon', note: 'Fins open to a full half circle' },
  { tail: 'plakat', label: 'Plakat', note: 'Short fins, fast and hardy' },
  { tail: 'crowntail', label: 'Crowntail', note: 'Spiky rays past the webbing' },
  { tail: 'veiltail', label: 'Veiltail', note: 'Long draping tail, easy keeper' },
  { tail: 'doubletail', label: 'Double tail', note: 'Split caudal, wide dorsal' },
  { tail: 'delta', label: 'Delta', note: 'Fan-shaped, narrower than halfmoon' },
  { tail: 'spadetail', label: 'Spade tail', note: 'Rounded, ends in a point' },
];
const SILHOUETTE = { body: '#3a3d44', fin: '#5b606a', edge: '#2b2d33' };

function Section({ title, sub, action, children, id }) {
  return (
    <section id={id} className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-24 sm:px-6">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-condensed text-4xl font-extrabold uppercase leading-none text-tag sm:text-5xl">{title}</h2>
          {sub && <p className="mt-3 max-w-xl text-mute">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Hero() {
  const featured = useApi('/products', { featured: 'true', type: 'fish', limit: 8 });
  // No fish marked featured yet: the shelf shows the newest fish instead of standing empty.
  const newest = useApi(featured.data?.items.length === 0 ? '/products' : null, { type: 'fish', sort: 'newest', limit: 8 });
  const { data, loading, error, reload } = featured.data?.items.length === 0 ? newest : featured;
  return (
    <section className="relative overflow-hidden" aria-labelledby="hero-title">
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 sm:gap-y-5">
          <div className="max-w-3xl">
            <h1 id="hero-title" className="font-condensed text-6xl font-extrabold uppercase leading-[0.88] text-tag sm:text-7xl">
              Every betta, its own lot.
            </h1>
            <p className="mt-3 hidden max-w-xl text-mute sm:block sm:text-lg">
              Live bettas and the supplies to keep them. Each fish is listed alone with its tail, color, age and size, then shipped by Lalamove, J&T Express or LBC.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/shop" className={btn.tag}>Shop all lots <ArrowRight className="size-4" aria-hidden="true" /></Link>
            <a href="#shipping" className={btn.ghost}>How we ship</a>
          </div>
        </div>
        <div className="mt-2">
          {loading && <LoadingBlock label="Setting out the jars" />}
          {error && <div className="py-10"><ErrorBlock message={error} onRetry={reload} /></div>}
          {data?.items.length > 0 && <JarLine products={data.items} showcase />}
        </div>
      </div>
    </section>
  );
}

function BestSellers() {
  const { data, loading, error, reload } = useApi('/products', { bestSeller: 'true', sort: 'best-selling', limit: 4 });
  if (data?.items.length === 0) return null; // nothing marked best seller yet: no empty heading
  return (
    <Section title="Moving fastest" sub="The lots and supplies people reorder most." action={<Link to="/shop?sort=best-selling" className={btn.link}>See all best sellers</Link>}>
      {loading && <LoadingBlock />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && (
        <div className="grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
          {data.items.map((p) => <ProductLot key={p.id} product={p} showcase />)}
        </div>
      )}
    </Section>
  );
}

function ShopByTail() {
  // Only tails the shop has lots of: a tile that opens an empty shelf is a dead end.
  const stocked = useApi('/products', { limit: 1 }).data?.facets?.tails;
  const tails = TAILS.filter((t) => stocked?.includes(t.tail));
  if (!tails.length) return null;
  return (
    <Section title="Shop by tail" sub="Collectors know the shape they want. Start there.">
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-tag border border-line bg-line sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
        {tails.map((t) => (
          <li key={t.tail} className="bg-ink">
            <Link to={`/shop?tail=${t.tail}`} className="group flex h-full flex-col p-5 hover:bg-shelf">
              <BettaArt art={SILHOUETTE} tail={t.tail} className="mx-auto w-full max-w-48 transition-transform duration-500 group-hover:scale-105" />
              <span className="mt-3 font-condensed text-2xl font-extrabold uppercase text-tag">{t.label}</span>
              <span className="text-sm text-mute">{t.note}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Beginners() {
  const kit = useApi('/products/starter-tank-kit-5l');
  const demo = useDemo();
  const hasKit = Boolean(kit.data); // the kit is a demo lot; the shop may not sell one
  const needs = [
    { icon: HomeIcon, title: 'A 5-litre home', body: 'Bowls are for holding. A filtered tank of 5 L or more keeps water stable.' },
    { icon: Droplets, title: 'Treated water', body: 'One drop of conditioner per litre removes chlorine from tap water.' },
    { icon: Fish, title: 'Small meals', body: 'Two or three pellets, twice a day. Uneaten food fouls the water.' },
  ];
  return (
    <Section id="beginners" title="New to bettas?" sub={`A first betta needs three things.${hasKit ? ' The starter kit lot covers all of them.' : ''}`}>
      <div className={`grid items-start gap-12 ${hasKit ? 'lg:grid-cols-[1.4fr_1fr]' : 'max-w-3xl'}`}>
        <div>
          <ul className="divide-y divide-line border-y border-line">
            {needs.map((s) => (
              <li key={s.title} className="flex gap-4 py-6">
                <s.icon className="mt-0.5 size-5 shrink-0 text-mute" aria-hidden="true" />
                <div>
                  <h3 className="text-lg font-bold text-tag">{s.title}</h3>
                  <p className="mt-1 text-mute">{s.body}</p>
                </div>
              </li>
            ))}
          </ul>
          {demo && ( // WELCOME10 exists only in the demo data
            <p className="mt-6 text-mute">
              First order? Use code <strong className="font-condensed text-xl tracking-wide text-tag">WELCOME10</strong> in your cart for 10% off orders of {peso(500)} or more.{' '}
              <SampleNote>Sample promo</SampleNote>
            </p>
          )}
          <p className="mt-3 text-mute">Not sure what you need? <Link to="/contact" className={btn.link}>Ask for a care consultation</Link>.</p>
        </div>
        {hasKit && <div className="mx-auto w-full max-w-xs"><ProductLot product={kit.data.product} /></div>}
      </div>
    </Section>
  );
}

function Shipping() {
  const { data } = useApi('/shipping-methods');
  return (
    <Section id="shipping" title="How live fish travel" sub="Each betta ships in its own oxygenated bag inside an insulated box.">
      <div className="overflow-x-auto rounded-tag border border-line">
        <table className="w-full text-left">
          <caption className="sr-only">Courier options</caption>
          <thead className="bg-shelf text-sm text-mute">
            <tr><th scope="col" className="px-5 py-3 font-semibold">Courier</th><th scope="col" className="hidden px-5 py-3 font-semibold sm:table-cell">Arrives</th><th scope="col" className="hidden px-5 py-3 font-semibold sm:table-cell">Covers</th><th scope="col" className="px-5 py-3 text-right font-semibold">Fee</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data?.items.map((m) => (
              <tr key={m.id}>
                <th scope="row" className="px-5 py-4">
                  <span className="block font-condensed text-2xl font-extrabold uppercase text-tag">{m.provider}</span>
                  <span className="block text-sm font-normal text-mute">{m.name}</span>
                  <span className="mt-1 block text-sm font-normal text-glass sm:hidden">{m.etaText} · {m.coverage}</span>
                </th>
                <td className="hidden px-5 py-4 text-glass sm:table-cell">{m.etaText}</td>
                <td className="hidden px-5 py-4 text-glass sm:table-cell">{m.coverage}</td>
                <td className="px-5 py-4 text-right font-condensed text-2xl font-extrabold text-tag tabular">{peso(m.fee)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-6 flex items-start gap-3 text-mute">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-ok" aria-hidden="true" />
        <span>Live arrival guarantee: if a fish arrives dead, send an unboxing video with a refund request and we refund or replace it. <Link to="/policies/returns" className={btn.link}>Read the policy</Link></span>
      </p>
    </Section>
  );
}

const AWARDS = [
  {
    event: 'BEP Mindanao 5th Leg', titles: ['Best of Show', 'Crowntail Longfin Category Champion'], team: 'TNBH', owner: 'GB Betta', date: 'August 4, 2026',
    photo: '/awards/bep-mindanao-2026.jpg', alt: 'Best of Show and Crowntail Longfin Category Champion trophies beside the winning betta in its show tank',
  },
  {
    event: 'Apex (BEP Nationals)', titles: ['Best of Show', 'HMPK Division Champion'], team: 'TNBH', owner: 'GB Betta', groomer: "Jury's Bakeshop", date: 'July 13, 2026',
    photo: '/awards/apex-bep-nationals.jpg', alt: 'Blue halfmoon plakat betta in its show jar with Apex Betta Show Best of Show, Division Champion and First Placer labels',
  },
];

function WinningHistory() {
  return (
    <Section title="Winning history" sub="Our bettas compete in Philippine betta shows.">
      <div className="grid gap-10 md:grid-cols-2">
        {AWARDS.map((a) => (
          <figure key={a.event}>
            <img src={a.photo} alt={a.alt} loading="lazy" className="aspect-[4/3] w-full rounded-tag border border-line bg-black object-contain" />
            <figcaption className="mt-4">
              <span className="block font-condensed text-3xl font-extrabold uppercase leading-none text-tag">{a.event}</span>
              <span className="mt-2 block text-glass">{a.titles.join(' · ')}</span>
              <span className="mt-1 block text-sm text-mute">{[`Owner ${a.owner}`, `Team ${a.team}`, a.groomer && `Groomer ${a.groomer}`, a.date].filter(Boolean).join(' · ')}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}

function Testimonials() {
  const { data } = useApi('/testimonials');
  const { user } = useAuth();
  // Made-up quotes must never look like real buyers: until real reviews come in, only the owner sees them.
  if (!data || (data.sample && user?.role !== 'admin')) return null;
  return (
    <Section title="From the tank side" action={data.sample ? <SampleNote>Only you see these samples. Buyers see this once real reviews come in</SampleNote> : <span className="text-sm text-mute">From verified buyers' reviews</span>}>
      <div className="grid gap-10 md:grid-cols-3">
        {data.items.map((t) => (
          <figure key={t.id} className="border-t border-line pt-6">
            {t.rating && <p className="mb-3"><Stars value={t.rating} label={`${t.rating} out of 5`} /></p>}
            <blockquote className="text-xl leading-snug text-tag">“{t.quote}”</blockquote>
            <figcaption className="mt-4 text-sm text-mute">
              {t.productSlug ? <Link to={`/shop/${t.productSlug}`} className="font-semibold text-glass hover:underline">{t.role}</Link> : <span className="font-semibold text-glass">{t.role}</span>} · {t.name}
            </figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}

function SignupCta() {
  const { user } = useAuth();
  if (user) return null;
  return (
    <section className="mx-auto max-w-7xl px-4 pt-24 sm:px-6">
      <div className="flex flex-col items-start justify-between gap-6 border-y border-line py-12 md:flex-row md:items-center">
        <div>
          <h2 className="font-condensed text-4xl font-extrabold uppercase leading-none text-tag sm:text-5xl">Get first pick of new spawns.</h2>
          <p className="mt-3 max-w-xl text-mute">An account saves your addresses, tracks your orders and lets you book pickup or a care consultation.</p>
        </div>
        <Link to="/signup" className={btn.tag}>Create an account</Link>
      </div>
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <BestSellers />
      <ShopByTail />
      <Beginners />
      <Shipping />
      <WinningHistory />
      <Testimonials />
      <SignupCta />
    </>
  );
}

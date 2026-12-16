import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import { useApi } from '../lib/useApi.js';
import { useCart } from '../context/CartContext.jsx';
import { dateShort, lotNo, peso, TAIL_LABEL } from '../lib/format.js';
import Jar from '../components/art/Jar.jsx';
import ProductLot from '../components/ProductLot.jsx';
import { specRows, StockLine } from '../components/LotTag.jsx';
import { btn, EmptyBlock, ErrorBlock, LoadingBlock, QuantityStepper, SampleNote, Stars } from '../components/ui.jsx';
import ReviewForm from '../components/ReviewForm.jsx';
import NotifyForm from '../components/NotifyForm.jsx';

const DEFAULT_TITLE = 'BettaHub — Live bettas, lot by lot'; // as in index.html

export default function ProductPage() {
  const { slug } = useParams();
  const { data, loading, error, status, reload } = useApi(`/products/${slug}`);
  const { add } = useCart();
  const [qty, setQty] = useState(1);
  const buyCard = useRef(null);
  const [buyHidden, setBuyHidden] = useState(false); // the main Add to cart is off screen: show the bar on phones
  useEffect(() => {
    const el = buyCard.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => setBuyHidden(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [data]);
  const [shown, setShown] = useState(null); // the photo picked from the thumbnails; another lot's falls back to its main photo
  const name = data?.product?.name;
  const lot = data?.product?.lot;
  // The server sends this title for a direct visit (link previews); keep it right when browsing between pages.
  useEffect(() => {
    if (!name) return undefined;
    document.title = `${name} · Lot ${String(lot).padStart(3, '0')} · BettaHub`;
    return () => { document.title = DEFAULT_TITLE; };
  }, [name, lot]);

  if (loading && !data) return <LoadingBlock label="Lighting the jar" />;
  if (status === 404) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyBlock title="That lot isn't on the shelf">
          <p>It may have sold out or been removed.</p>
          <Link to="/shop" className={`${btn.tag} mt-5`}>Back to the shop</Link>
        </EmptyBlock>
      </div>
    );
  }
  if (error) return <div className="mx-auto max-w-3xl px-4 py-20"><ErrorBlock message={error} onRetry={reload} /></div>;

  const { product: p, reviews, related } = data;
  const tail = p.type === 'fish' ? (TAIL_LABEL[p.fish?.tail] ?? p.fish?.tail ?? 'Betta') : (p.category?.name ?? 'Supplies');
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <Link to="/shop" className="mt-8 inline-flex items-center gap-1 text-mute hover:text-tag"><ChevronLeft className="size-4" aria-hidden="true" />All lots</Link>

      <div className="mt-6 grid items-start gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
        {/* The stage, as on the home showcase: a warm light, the tail word in gold outline, the frame glowing on a gold ring. */}
        <div className="relative overflow-hidden rounded-3xl border border-glass/10 px-[12%] pb-14 pt-10"
          style={{ background: 'radial-gradient(ellipse 60% 55% at 50% 42%, rgb(214 178 110 / 0.2), rgb(214 178 110 / 0.05) 50%, transparent 75%)' }}>
          <p aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[12%] select-none text-center font-condensed text-[24vw] font-extrabold uppercase leading-none text-transparent [-webkit-text-stroke:1.5px_rgb(214_178_110_/_0.25)] lg:text-[9rem]">
            {tail}
          </p>
          <div className="relative mx-auto max-w-[10rem] sm:max-w-[12rem]">
            <div aria-hidden="true" className="showcase-glow absolute inset-[2%] rounded-[2.5rem] bg-[radial-gradient(closest-side,rgb(214_178_110_/_0.14),transparent)] blur-2xl" />
            <div className="relative z-10"><Jar product={{ ...p, photo: p.photos?.includes(shown) ? shown : p.photo }} lit /></div>
            <svg aria-hidden="true" viewBox="0 0 400 80" className="absolute -bottom-8 left-1/2 w-[140%] -translate-x-1/2">
              <ellipse cx="200" cy="40" rx="190" ry="26" fill="none" stroke="#d6b26e" strokeOpacity="0.35" strokeWidth="1" />
              <ellipse cx="200" cy="40" rx="150" ry="18" fill="none" stroke="#d6b26e" strokeOpacity="0.6" strokeWidth="1.2" strokeDasharray="60 340" className="showcase-orbit" />
            </svg>
          </div>
          {!p.photo && <div className="absolute left-4 top-4"><SampleNote>Illustration · real photos coming</SampleNote></div>}
          {p.photos?.length > 1 && (
            <ul className="relative mt-12 flex justify-center gap-2" aria-label="Photos of this lot">
              {p.photos.map((url, i) => {
                const active = (p.photos.includes(shown) ? shown : p.photo) === url;
                return (
                  <li key={url}>
                    <button type="button" onClick={() => setShown(url)} aria-pressed={active} aria-label={`Show photo ${i + 1} of ${p.photos.length}`}
                      className={`block size-16 overflow-hidden rounded-xl border-2 transition-colors ${active ? 'border-[#d6b26e]' : 'border-line hover:border-[#d6b26e]/50'}`}>
                      <img src={url} alt="" className="size-full object-cover" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div>
          <p className="font-condensed text-sm font-bold uppercase tracking-[0.2em] text-[#d6b26e]">( {tail} · {lotNo(p.lot)} · {p.sku} )</p>
          <h1 className="mt-2 font-condensed text-3xl font-extrabold uppercase leading-[0.92] text-tag sm:text-6xl">{p.name}</h1>
          <div className="mt-3 flex items-center gap-3 text-mute">
            {p.rating.count > 0
              ? <><Stars value={p.rating.average} label={`Rated ${p.rating.average} out of 5`} /><span className="tabular">{p.rating.average} · {p.rating.count} {p.rating.count === 1 ? 'review' : 'reviews'}</span></>
              : <span>No reviews yet</span>}
          </div>

          <dl className="mt-5 flex flex-wrap gap-2 text-sm">
            {specRows(p).filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex max-w-full gap-1.5 rounded-2xl border border-[#d6b26e]/30 bg-[#d6b26e]/5 px-3 py-1">
                <dt className="shrink-0 text-[#d6b26e]">{k}</dt><dd className="min-w-0 font-semibold text-tag">{v}</dd>
              </div>
            ))}
          </dl>

          {/* Price and buying, on a glass card in the showcase style. The red button stays the one buy action. */}
          <div ref={buyCard} className="mt-6 rounded-2xl border border-[#d6b26e]/30 bg-gradient-to-br from-[#d6b26e]/10 via-shelf-2/70 to-shelf-2/70 p-5 backdrop-blur sm:p-6">
            <div className="flex items-end justify-between gap-4">
              <span className="font-condensed text-3xl font-extrabold text-tag tabular sm:text-5xl">{peso(p.price)}</span>
              <StockLine stock={p.stock} />
            </div>
            {p.inStock && (
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <QuantityStepper value={qty} max={p.stock} onChange={setQty} label="Quantity" />
                <button type="button" onClick={() => add(p, qty)} className={`${btn.bid} flex-1 rounded-full py-3 text-base sm:py-3.5 sm:text-lg`}>
                  <ShoppingBag className="size-5" aria-hidden="true" />Add to cart
                </button>
              </div>
            )}
            {!p.inStock && <><p className="mt-5 font-semibold text-glass">Sold out. New spawns are listed as new lots in the shop.</p><NotifyForm className="mt-4" /></>}
          </div>

          <Description text={p.description} />
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            <li className="flex gap-3 rounded-2xl border border-glass/15 bg-shelf-2/60 p-4 text-sm text-mute"><Truck className="size-5 shrink-0 text-[#d6b26e]" aria-hidden="true" />Choose Lalamove, J&T Express or LBC at checkout. Fees are shown before you pay.</li>
            {p.type === 'fish' && <li className="flex gap-3 rounded-2xl border border-glass/15 bg-shelf-2/60 p-4 text-sm text-mute"><ShieldCheck className="size-5 shrink-0 text-[#d6b26e]" aria-hidden="true" /><span>Live arrival guarantee. <Link to="/policies/returns" className={btn.link}>How it works</Link></span></li>}
          </ul>
        </div>
      </div>

      <section className="mt-20" aria-labelledby="reviews-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="reviews-title" className="font-condensed text-2xl sm:text-4xl font-extrabold uppercase text-tag">Reviews</h2>
          {reviews.some((r) => r.sample) && <SampleNote>Reviews marked "Sample" are placeholders</SampleNote>}
        </div>
        <ReviewForm product={p} onPosted={reload} />
        {reviews.length === 0 ? (
          <p className="mt-4 text-mute">No reviews for this lot yet. Buyers can review after delivery.</p>
        ) : (
          <ul className="mt-6 divide-y divide-line border-y border-line">
            {reviews.map((r) => (
              <li key={r.id} className="grid gap-2 py-6 sm:grid-cols-[12rem_1fr]">
                <div className="text-sm text-mute"><p className="font-semibold text-glass">{r.authorName}</p><p>{dateShort(r.createdAt)}</p>{r.sample ? <p className="mt-1 text-xs text-warn">Sample</p> : <p className="mt-1 text-xs text-ok">Verified buyer</p>}</div>
                <div><Stars value={r.rating} label={`${r.rating} out of 5`} /><p className="mt-2 max-w-prose text-tag">{r.body}</p></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {related.length > 0 && (
        <section className="mt-20" aria-labelledby="related-title">
          <h2 id="related-title" className="mb-6 font-condensed text-2xl sm:mb-10 sm:text-4xl font-extrabold uppercase text-tag">Same shelf</h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
            {related.map((r) => <ProductLot key={r.id} product={r} />)}
          </div>
        </section>
      )}

      {/* Phones: once the main Add to cart scrolls away, a bar keeps price and button in reach. Right space is for the chat button. */}
      {p.inStock && <div className="h-16 sm:hidden" aria-hidden="true" /> /* room so the bar never covers the page's end */}
      {p.inStock && buyHidden && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-gold/25 bg-ink/95 py-2.5 pl-4 pr-28 backdrop-blur sm:hidden">
          <div className="min-w-0">
            <p className="truncate text-xs text-mute">{p.name}</p>
            <p className="font-condensed text-lg font-extrabold leading-none text-tag tabular">{peso(p.price)}</p>
          </div>
          <button type="button" onClick={() => add(p, qty)} className={`${btn.bid} ml-auto shrink-0 rounded-full px-4 py-2 text-sm`}>
            <ShoppingBag className="size-4" aria-hidden="true" />Add
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The product description: paragraphs split on blank lines, and lines written "Label: value"
 * (a fish profile such as "Tail shape: halfmoon") shown as a list of facts.
 */
function Description({ text }) {
  if (!text) return null;
  return (
    <div className="mt-6 max-w-prose space-y-4">
      {text.split(/\n\s*\n/).map((block, i) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        const facts = lines.map((l) => l.match(/^([^:]{2,30}):\s+(.+)$/));
        if (facts.every(Boolean)) {
          return (
            <dl key={i} className="divide-y divide-line rounded-tag border border-line">
              {facts.map(([, label, value]) => (
                <div key={label} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
                  <dt className="text-sm font-semibold uppercase tracking-wide text-mute">{label}</dt>
                  <dd className="text-glass">{value}</dd>
                </div>
              ))}
            </dl>
          );
        }
        return <p key={i} className="text-[15px] leading-relaxed sm:text-lg text-glass">{lines.join(' ')}</p>;
      })}
    </div>
  );
}

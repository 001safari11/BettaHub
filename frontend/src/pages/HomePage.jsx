import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Copy, Droplets, Fish, Home as HomeIcon, MessageCircle, ShieldCheck, ShoppingBag, Truck, Wallet } from 'lucide-react';
import { useCutout } from '../lib/cutout.js';
import Jar from '../components/art/Jar.jsx';
import { useApi } from '../lib/useApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { lotNo, peso, SEX_LABEL, TAIL_LABEL } from '../lib/format.js';
import FishShowcase from '../components/FishShowcase.jsx';
import { StockLine } from '../components/LotTag.jsx';
import { useCart } from '../context/CartContext.jsx';
import BettaArt from '../components/art/BettaArt.jsx';
import { btn, ErrorBlock, LoadingBlock, LotSkeletons, SampleNote, Stars } from '../components/ui.jsx';

const TAILS = [
  { tail: 'halfmoon', label: 'Halfmoon', note: 'Tail spreads a full 180°, like an open fan · 5–7 cm', photo: '/fish/halfmoon.jpg' },
  { tail: 'plakat', label: 'Plakat', note: 'Short fins, fast and hardy', photo: '/fish/plakat.jpg' },
  { tail: 'crowntail', label: 'Crowntail', note: 'Spiky rays fan out like a crown · 6–7.5 cm', photo: '/fish/crowntail.jpg' },
  { tail: 'veiltail', label: 'Veiltail', note: 'Long tail drapes down like a bridal veil · 6.5–7.5 cm', photo: '/fish/veiltail.jpg' },
  { tail: 'doubletail', label: 'Double tail', note: 'Tail split into two lobes, with a wide dorsal fin', photo: '/fish/doubletail.jpg' },
  { tail: 'delta', label: 'Delta', note: 'Triangular tail opening 60–120°', photo: '/fish/delta.jpg' },
  { tail: 'spadetail', label: 'Spade tail', note: 'Rounded tail tapering to a point · 5–6.5 cm', photo: '/fish/spadetail.webp' },
];
const SILHOUETTE = { body: '#3a3d44', fin: '#5b606a', edge: '#2b2d33' };

function Section({ title, sub, action, children, id, center = false }) {
  return (
    <section id={id} className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-14 sm:px-6 sm:pt-20">
      <div className={`mb-6 flex flex-wrap items-end gap-3 sm:mb-10 sm:gap-4 ${center ? 'justify-center text-center' : 'justify-between'}`}>
        <div>
          <h2 className="font-condensed text-[1.35rem] font-extrabold uppercase leading-none text-tag sm:text-4xl">{title}</h2>
          {sub && <p className={`mt-1.5 max-w-xl text-xs text-mute sm:mt-3 sm:text-base ${center ? 'mx-auto' : ''}`}>{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Hero() {
  // Every fish in the shop (48 is the most one page returns), featured first; fish with a photo only, unless none has one.
  const { data: all, loading, error, reload } = useApi('/products', { type: 'fish', sort: 'newest', limit: 48 });
  const withPhoto = all?.items.filter((p) => p.photo) ?? [];
  const fish = [...(withPhoto.length ? withPhoto : all?.items ?? [])].sort((a, b) => Number(b.featured) - Number(a.featured));
  const data = all && { items: fish };
  return (
    <>
    <section className="relative overflow-hidden border-b border-line/60" aria-labelledby="hero-title">
      <WaterStage />
      <div className="pointer-events-none relative mx-auto max-w-7xl px-4 pb-8 pt-[9.5rem] sm:px-6 sm:pt-64 lg:py-24">
          <div className="max-w-xl lg:max-w-[38rem] [&_a]:pointer-events-auto">
            <p className="font-condensed text-[10px] font-bold uppercase tracking-[0.18em] text-gold sm:text-sm sm:tracking-[0.2em]">Curated champion bloodlines · Nationwide shipping</p>
            <h1 id="hero-title" className="mt-2 font-condensed text-[2rem] font-extrabold uppercase leading-[0.92] text-tag [text-shadow:0_2px_14px_rgb(0_0_0/0.7)] sm:mt-3 sm:text-6xl lg:text-[4rem]">
              Masterpiece bettas:<span className="block text-gold">The exact fish you see is the one you own</span>
            </h1>
            <p className="mt-3 max-w-[32rem] text-[13px] leading-relaxed text-mute sm:mt-5 sm:text-base">Hand-picked show-grade bettas. Choose your exact fish by tail type, color and size: each one individually photographed, packed in its own oxygen bag and shipped to your door with our live arrival guarantee.</p>
          <div className="mt-5 flex flex-wrap gap-2 sm:mt-6 sm:gap-3">
            <Link to="/shop?type=fish" className="inline-flex items-center gap-2 rounded-full bg-gold px-4 py-2 text-xs font-bold uppercase tracking-wider text-tag-ink transition-colors hover:bg-gold-2 sm:px-6 sm:py-3 sm:text-sm">Shop bettas <ArrowRight className="size-4" aria-hidden="true" /></Link>
            <a href="#shipping" className="inline-flex items-center rounded-full border border-line px-4 py-2 text-xs font-semibold text-glass transition-colors hover:border-glass/50 sm:px-6 sm:py-3 sm:text-sm">How shipping works</a>
          </div>
          </div>
      </div>
    </section>
    <section className="relative overflow-hidden" aria-label="Fish for sale">
      <div className="mx-auto max-w-7xl px-4 pb-4 pt-8 sm:px-6 lg:pt-10">
        {loading && <LoadingBlock label="Setting out the jars" />}
        {error && <div className="py-10"><ErrorBlock message={error} onRetry={reload} /></div>}
        {data?.items.length > 0 && <FishShowcase products={data.items} />}
      </div>
    </section>
    </>
  );
}

// Bubbles rising through the hero's water: left %, size px, seconds to rise, delay.
const BUBBLES = [[12, 6, 9, 0], [22, 4, 7, 3], [31, 8, 11, 1], [44, 5, 8, 5], [52, 3, 6, 2], [61, 7, 10, 6], [70, 4, 7.5, 1.5], [78, 9, 12, 4], [86, 5, 8.5, 0.5], [93, 3, 6.5, 3.5], [38, 3, 7, 7], [66, 6, 9.5, 8]];

const HERO_VIDEO = '/hero/betta.mp4';
// Measured on the clip (1280×720, 24 fps, 10 s). The fish swims the whole width and turns both ways; it barely
// moves in the first second, so each pass runs from frame 23 to the end. Every second pass is mirrored (and moved
// 2.5% across): the clip's end then matches the next pass's start, and the two blend over their last and first
// 8 frames, so the swim carries on round and round with no stop and no jump. The band shown (10%–88% across)
// keeps the whole fish on both passes and leaves out the tank glass and the generator's mark.
const FPS = 24;
const CROP = { left: 0.10, width: 0.78 };
const SHIFT = 0.025;
const PASS = { from: 23 / FPS + 0.001, blend: 8 / FPS };

/**
 * The owner's betta clip, drawn frame by frame onto a canvas from two copies of the video that take turns, the
 * second mirrored. Near the end of one pass the other starts, and both are drawn, one fading into the other.
 * Muted and inline, as phones require to play on their own; it pauses while off screen; under reduced motion it
 * holds still.
 */
function HeroClip({ src }) {
  const refs = [useRef(null), useRef(null)];
  const canvasRef = useRef(null);
  useEffect(() => {
    const vids = refs.map((r) => r.current), c = canvasRef.current, ctx = c.getContext('2d');
    let active = 0, incoming = false, stop = false;
    const mirrored = [false, true];
    const paint = (v, mirror, alpha) => {
      const w = v.videoWidth, h = v.videoHeight;
      ctx.globalAlpha = alpha;
      if (!mirror) { ctx.drawImage(v, w * CROP.left, 0, c.width, h, 0, 0, c.width, h); return; }
      ctx.save(); ctx.translate(c.width, 0); ctx.scale(-1, 1);
      ctx.drawImage(v, w * (1 - CROP.left - CROP.width - SHIFT), 0, c.width, h, 0, 0, c.width, h);
      ctx.restore();
    };
    const draw = () => {
      const cur = vids[active], nxt = vids[1 - active];
      const w = cur.videoWidth, h = cur.videoHeight;
      if (!w) return;
      if (c.width !== Math.round(w * CROP.width)) { c.width = Math.round(w * CROP.width); c.height = h; ctx.imageSmoothingQuality = 'high'; }
      ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height);
      const k = incoming ? Math.min(1, Math.max(0, (cur.currentTime - (cur.duration - PASS.blend)) / PASS.blend)) : 0;
      paint(cur, mirrored[active], 1);
      if (k > 0) paint(nxt, mirrored[1 - active], k);
      ctx.globalAlpha = 1;
    };
    const onFrame = (i) => {
      const cur = vids[active];
      if (!incoming && i === active && cur.currentTime >= cur.duration - PASS.blend) {
        incoming = true; vids[1 - active].play().catch(() => {});
      }
      if (incoming && cur.ended) {
        // The pass is over: the other copy carries on alone; this one rewinds to wait, mirrored the other way.
        const old = cur;
        active = 1 - active; incoming = false;
        mirrored[1 - active] = !mirrored[active];
        old.currentTime = PASS.from;
      }
      draw();
    };
    const frames = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
    const handles = [];
    if (frames) {
      vids.forEach((v, i) => {
        const cb = () => { if (stop) return; onFrame(i); handles[i] = v.requestVideoFrameCallback(cb); };
        handles[i] = v.requestVideoFrameCallback(cb);
      });
    } else {
      // shortcut: browsers without frame callbacks (Safari before 15.4) draw on every screen refresh instead.
      const raf = () => { if (stop) return; onFrame(active); handles[0] = requestAnimationFrame(raf); };
      handles[0] = requestAnimationFrame(raf);
    }
    // An ended video gives no more frames: finish the hand-over then too.
    const onEnded = (e) => { if (vids[active] === e.target) onFrame(active); };
    vids.forEach((v) => {
      v.addEventListener('loadedmetadata', () => { v.muted = true; v.currentTime = PASS.from; }, { once: true });
      v.addEventListener('ended', onEnded);
    });
    vids[0].addEventListener('seeked', draw, { once: true });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => { stop = true; };
    // Play only while the hero is on screen.
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { vids[active].play().catch(() => {}); if (incoming) vids[1 - active].play().catch(() => {}); }
      else vids.forEach((v) => v.pause());
    });
    io.observe(c);
    return () => {
      stop = true; io.disconnect();
      vids.forEach((v) => v.removeEventListener('ended', onEnded));
      if (frames) vids.forEach((v, i) => v.cancelVideoFrameCallback(handles[i])); else cancelAnimationFrame(handles[0]);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {/* The sources sit under the canvas, full size: browsers pause a muted video they think is hidden. */}
      {refs.map((r, i) => (
        <video key={i} ref={r} src={src} muted playsInline preload="auto" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full object-cover" />
      ))}
      <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 size-full [filter:brightness(1.05)_contrast(1.2)]" />
    </>
  );
}

/**
 * The hero's water: deep blue lit from above, light rays swaying, bubbles rising, and the owner's betta clip
 * swimming in it. The clip is shot on black, so it is blended in with "screen": the black drops away and the
 * whole fish, every fin, stays as filmed. Its edges (the tank glass) fade out. On wide screens it fills the
 * right of the hero and fades into the page; on phones a band above the words.
 */
function WaterStage() {
  return (
    <Link to="/shop?type=fish" aria-label="Shop bettas"
      className="absolute right-0 top-0 block h-[13.5rem] w-[82%] overflow-hidden [container-type:size] sm:h-80 sm:w-[70%] lg:bottom-0 lg:h-full lg:w-[58%] lg:[mask-image:linear-gradient(to_right,transparent,#000_28%)] max-lg:[mask-image:radial-gradient(ellipse_70%_75%_at_62%_45%,#000_55%,transparent)]">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_80%_70%_at_60%_20%,#16415a,#0a2433_45%,#03090d_85%)]" />
      <div aria-hidden="true" className="water-rays absolute -inset-x-1/4 -top-1/4 h-[130%] bg-[repeating-linear-gradient(100deg,transparent_0_7%,rgb(160_215_235/0.07)_9%,transparent_12%_19%)]" />
      <div aria-hidden="true" className="water-caustics absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgb(140_210_235/0.10),transparent_35%),radial-gradient(circle_at_75%_15%,rgb(140_210_235/0.08),transparent_30%)]" />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden mix-blend-screen [mask-image:linear-gradient(to_right,transparent,#000_2%,#000_98%,transparent)]"
        style={{ width: `min(100cqw, ${CROP.width * (16 / 9) * 100}cqh)`, aspectRatio: `${CROP.width * (16 / 9)}` }}>
        <HeroClip src={HERO_VIDEO} />
      </div>
      {BUBBLES.map(([left, size, dur, delay]) => (
        <span key={`${left}-${delay}`} aria-hidden="true" className="water-bubble absolute bottom-0 rounded-full border border-white/40 bg-white/10"
          style={{ left: `${left}%`, width: size, height: size, animationDuration: `${dur}s`, animationDelay: `-${delay}s` }} />
      ))}
    </Link>
  );
}

/** Four plain reasons to buy here, right under the stage. */
function TrustBar() {
  const couriers = useApi('/shipping-methods').data?.items.map((m) => m.provider) ?? [];
  const cod = useApi('/store-info').data?.payment?.cod;
  const items = [
    { icon: Truck, title: 'Nationwide shipping', body: couriers.length ? [...new Set(couriers)].join(', ') : 'Insulated box, oxygen bag', to: '#shipping' },
    { icon: ShieldCheck, title: 'Live arrival guarantee', body: 'Refund or replacement if a fish arrives dead', to: '/policies/returns' },
    { icon: Wallet, title: 'Easy payment', body: `GCash, bank transfer or QR${cod ? ', or cash on delivery' : ''}` },
    { icon: MessageCircle, title: 'Talk to a real person', body: 'Chat with photos and videos, or call us', to: '/account/messages' },
  ];
  return (
    <section aria-label="Why buy from us" className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:pt-10">
      <ul className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {items.map((t) => {
          const inner = (
            <>
              <span className="grid size-7 shrink-0 place-items-center rounded-full border border-gold/40 bg-gold/10 text-gold sm:size-11"><t.icon className="size-3.5 sm:size-5" aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block text-xs font-bold leading-tight text-tag sm:text-[15px]">{t.title}</span>
                <span className="mt-0.5 block text-[10.5px] leading-snug text-mute sm:text-[13px]">{t.body}</span>
              </span>
            </>
          );
          const cls = 'flex h-full items-start gap-2 rounded-xl border border-line bg-shelf/70 p-2.5 sm:items-center sm:gap-3 sm:rounded-2xl sm:p-4';
          return (
            <li key={t.title}>
              {!t.to ? <div className={cls}>{inner}</div>
                : t.to.startsWith('#') ? <a href={t.to} className={`${cls} transition-colors hover:border-gold/40`}>{inner}</a>
                : <Link to={t.to} className={`${cls} transition-colors hover:border-gold/40`}>{inner}</Link>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One promo code as a chip; tapping it copies the code for the cart. */
function CodeChip({ code }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  return (
    <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-lg border border-dashed border-[#d6b26e]/70 bg-[#d6b26e]/10 px-2.5 py-1 font-condensed text-sm font-extrabold sm:px-3 sm:py-1.5 sm:text-base tracking-widest text-[#e3c68c] transition-colors hover:bg-[#d6b26e]/20">
      {code}
      {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5 opacity-70" aria-hidden="true" />}
      <span className="sr-only">{copied ? 'copied' : 'copy code'}</span>
    </button>
  );
}

/** A small strip under the stage: the codes the shop chose to advertise, beside a fish. Hidden when there are none. */
function PromoBanner() {
  const { data } = useApi('/promo-codes');
  const { data: fish } = useApi('/products', { type: 'fish', sort: 'best-selling', limit: 10 });
  const photo = useCutout(fish?.items.find((p) => p.photo)?.photo ?? null);
  const codes = data?.items ?? [];
  if (!codes.length) return null;
  const off = (c) => (c.type === 'percent' ? `${c.value}% off` : `${peso(c.value)} off`);
  return (
    <section aria-label="Promo codes" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-[#d6b26e]/30 bg-[linear-gradient(100deg,rgb(214_178_110/0.14),rgb(214_178_110/0.03)_55%,transparent)] p-3 sm:gap-5 sm:p-4">
        <div aria-hidden="true" className="relative size-16 shrink-0 rounded-xl bg-[radial-gradient(closest-side,rgb(0_0_0/0.85),rgb(0_0_0/0.4))] sm:size-20">
          {photo && <img src={photo} alt="" className="fin-beat size-full object-contain p-1" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-[#d6b26e]">Promo</p>
          <ul className="mt-1 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            {codes.map((c) => (
              <li key={c.code} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-condensed text-lg font-extrabold uppercase leading-none text-tag sm:text-xl">{off(c)}</span>
                <CodeChip code={c.code} />
                <span className="w-full text-xs text-mute sm:w-auto">{c.minSubtotal ? `On orders of ${peso(c.minSubtotal)} or more` : c.description}</span>
              </li>
            ))}
          </ul>
        </div>
        <Link to="/shop" className="hidden shrink-0 items-center gap-1.5 rounded-full bg-[#d6b26e] px-4 py-2 text-xs font-bold uppercase tracking-wider text-tag-ink transition-colors hover:bg-[#e3c68c] md:inline-flex">
          Shop now <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

/** A lot as a glass card in the showcase's style: lit frame, gold lot label, name, one line of detail. */
function ShowcaseCard({ product: p, delay = 0 }) {
  const detail = p.type === 'fish' ? [TAIL_LABEL[p.fish?.tail] ?? p.fish?.tail, p.fish?.color].filter(Boolean).join(' · ') : p.category?.name;
  return (
    // Every card the same size: a small frame, then one line each for lot, name and detail.
    // On phones three to a row, the frame filling the card, so a screen shows a dozen fish.
    <article className="showcase-rise group relative flex h-full flex-col overflow-hidden rounded-lg border border-glass/10 bg-shelf-2/60 px-1.5 pb-2 pt-1 text-center transition-[border-color,transform] duration-500 ease-[var(--ease-out-expo)] hover:-translate-y-1 hover:border-[#d6b26e]/50 sm:rounded-xl sm:p-3" style={{ animationDelay: `${delay}ms` }}>
      <Link to={`/shop/${p.slug}`} tabIndex={-1} aria-hidden="true" className="relative mx-auto block w-full max-w-[5.5rem] sm:max-w-[6rem]"><Jar product={p} /></Link>
      <p className="mt-1.5 font-condensed text-[10px] font-bold uppercase tracking-[0.16em] text-[#d6b26e] sm:mt-2 sm:text-[11px] sm:tracking-[0.18em]">{lotNo(p.lot)}</p>
      <h3 className="truncate font-condensed text-sm font-extrabold uppercase leading-tight text-tag sm:mt-0.5 sm:text-base" title={p.name}>
        <Link to={`/shop/${p.slug}`} className="after:absolute after:inset-0">{p.name}</Link>
      </h3>
      {detail && <p className="mt-0.5 truncate text-[11px] text-mute sm:text-xs">{detail}</p>}
      <p className="mt-auto pt-1.5 font-condensed text-base font-extrabold text-tag tabular sm:text-lg">{peso(p.price)}</p>
    </article>
  );
}

/** A lot for sale as a big card: the fish, lot and tail, sex · size · age chips, the price and a View betta button. */
function FeaturedCard({ product: p, delay = 0 }) {
  const f = p.fish ?? {};
  const chips = [SEX_LABEL[f.sex], f.sizeCm && `${f.sizeCm} cm`, f.ageMonths && `${f.ageMonths} mo`].filter(Boolean);
  const to = `/shop/${p.slug}`;
  return (
    <article className="showcase-rise group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-shelf transition-[border-color,transform] duration-500 ease-[var(--ease-out-expo)] hover:-translate-y-1 hover:border-gold/50" style={{ animationDelay: `${delay}ms` }}>
      {/* A wide picture across the top: the lot's photo (shot on black) filling it, or its drawing on dark water. */}
      <Link to={to} className="relative block aspect-[4/3] overflow-hidden bg-[radial-gradient(ellipse_70%_70%_at_50%_45%,#0f2a3a,#05090c_75%)]">
        {p.photo
          ? <img src={p.photo} alt={p.name} loading="lazy" className="size-full object-cover transition-transform duration-700 group-hover:scale-105" />
          : <span className="grid size-full place-items-center"><BettaArt art={p.art} tail={f.tail} sex={f.sex} className="fin-beat w-[72%] brightness-110 transition-transform duration-700 group-hover:scale-105" /><span className="sr-only">{p.name}</span></span>}
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 p-2.5 sm:gap-2 sm:p-3">
        <h3 className="truncate font-condensed text-[11px] font-bold uppercase tracking-[0.12em] text-gold sm:text-[13px]" title={p.name}>
          {lotNo(p.lot)} · {TAIL_LABEL[f.tail] ?? f.tail}<span className="sr-only">: {p.name}</span>
        </h3>
        {chips.length > 0 && (
          <ul className="flex flex-wrap gap-1">
            {chips.map((c) => <li key={c} className="rounded border border-line bg-ink/60 px-1.5 py-0.5 text-[10px] text-glass sm:text-[11px]">{c}</li>)}
          </ul>
        )}
        <div className="mt-auto flex items-center justify-between gap-1.5 pt-1">
          <span className="font-condensed text-base font-extrabold text-tag tabular sm:text-lg">{peso(p.price)}</span>
          <Link to={to} className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-gold px-2 py-1 text-[11px] font-bold text-tag-ink transition-colors hover:bg-gold-2 sm:px-2.5 sm:text-xs">
            View<span className="max-sm:sr-only"> Betta</span><span className="sr-only">: {p.name}</span><ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}

function FeaturedLots() {
  // Fish still for sale, the ones buyers pick most first.
  const { data, loading, error, reload } = useApi('/products', { type: 'fish', inStock: 'true', sort: 'best-selling', limit: 8 });
  if (data?.items.length === 0) return null; // nothing for sale: no empty heading
  return (
    <Section center title="Featured bettas — available lots" sub="The exact fish you see is the exact fish you get.">
      {loading && <LotSkeletons count={4} className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:gap-4" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && (
        <>
        <div className="grid grid-cols-2 gap-3 max-sm:[&>*:nth-child(n+5)]:hidden md:grid-cols-4 lg:gap-4">
          {data.items.map((p, k) => <FeaturedCard key={p.id} product={p} delay={k * 90} />)}
        </div>
        <p className="mt-6 text-center sm:mt-8">
          <Link to="/shop?type=fish" className="inline-flex items-center gap-1.5 rounded-full border border-gold/50 px-4 py-2 text-xs font-semibold text-gold transition-colors hover:bg-gold hover:text-tag-ink sm:px-5 sm:py-2.5 sm:text-sm">See all bettas <ArrowRight className="size-4" aria-hidden="true" /></Link>
        </p>
        </>
      )}
    </Section>
  );
}

function RecentlySold() {
  // Sold-out fish still listed: proof that real buyers take them home. Hidden until one sells out.
  const { data } = useApi('/products', { type: 'fish', inStock: 'false', sort: 'best-selling', limit: 10 });
  if (!data?.items.length) return null;
  return (
    <Section title="Gone to new homes" sub="Lots that already sold. New spawns are listed as new lots.">
      <div className="grid grid-cols-3 gap-2 max-sm:[&>*:nth-child(n+7)]:hidden sm:grid-cols-4 sm:gap-3 lg:grid-cols-5 lg:gap-4">
        {data.items.map((p, k) => (
          <div key={p.id} className="relative">
            <ShowcaseCard product={p} delay={k * 90} />
            <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-full bg-gradient-to-r from-gold to-gold-2/80 px-2 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-wider text-tag-ink">Sold</span>
          </div>
        ))}
      </div>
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
      {/* A list, picture on the left: one column on phones, two from tablets up. */}
      <ul className="grid grid-cols-2 gap-x-3 border-t border-line sm:gap-x-8">
        {tails.map((t) => (
          <li key={t.tail} className="border-b border-line">
            <Link to={`/shop?tail=${t.tail}`} className="group flex h-full items-center gap-2 py-2 hover:bg-shelf sm:gap-4 sm:px-2 sm:py-3">
              {t.photo ? (
                <img src={t.photo} alt={`${t.label} betta`} loading="lazy" className="aspect-square w-11 shrink-0 rounded-tag object-cover transition-transform duration-500 group-hover:scale-105 sm:w-24" />
              ) : (
                <BettaArt art={SILHOUETTE} tail={t.tail} className="w-11 shrink-0 transition-transform duration-500 group-hover:scale-105 sm:w-24" />
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-condensed text-[13px] font-extrabold uppercase text-tag sm:text-lg">{t.label}</span>
                <span className="line-clamp-1 text-[10.5px] text-mute sm:text-sm">{t.note}</span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-mute transition-transform max-sm:hidden group-hover:translate-x-0.5 group-hover:text-tag" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The starter kit as a small side card: the jar on the left, name, price and a compact Add to cart on the right. */
function KitCard({ product: p }) {
  const { add } = useCart();
  return (
    <article className="relative mx-auto flex w-full max-w-sm items-center gap-4 rounded-2xl border border-[#d6b26e]/25 bg-shelf-2/60 p-3 transition-colors hover:border-[#d6b26e]/50">
      <Link to={`/shop/${p.slug}`} tabIndex={-1} aria-hidden="true" className="block w-16 shrink-0"><Jar product={p} /></Link>
      <div className="min-w-0 flex-1">
        <p className="font-condensed text-[11px] font-bold uppercase tracking-[0.18em] text-[#d6b26e]">Starter kit · {lotNo(p.lot)}</p>
        <h3 className="mt-0.5 truncate font-condensed text-base font-extrabold uppercase leading-tight text-tag">
          <Link to={`/shop/${p.slug}`} className="hover:underline">{p.name}</Link>
        </h3>
        <p className="mt-0.5 text-xs"><StockLine stock={p.stock} /></p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="font-condensed text-lg font-extrabold text-tag tabular">{peso(p.price)}</span>
          <button type="button" onClick={() => add(p)} disabled={!p.inStock}
            className="inline-flex items-center gap-1.5 rounded-full bg-bid px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-bid-hover disabled:cursor-not-allowed disabled:bg-line disabled:text-mute">
            <ShoppingBag className="size-3.5" aria-hidden="true" />{p.inStock ? 'Add' : 'Sold out'}<span className="sr-only">: {p.name}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

function Beginners() {
  const kit = useApi('/products/starter-tank-kit-5l');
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
              <li key={s.title}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 py-3 hover:text-tag-2 sm:gap-4 sm:py-4 [&::-webkit-details-marker]:hidden">
                    <s.icon className="size-5 shrink-0 text-mute" aria-hidden="true" />
                    <h3 className="flex-1 text-[15px] font-bold text-tag sm:text-lg">{s.title}</h3>
                    <ChevronDown className="size-4 shrink-0 text-mute transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p className="-mt-1 pb-3 pl-8 text-[13px] leading-relaxed text-mute sm:pb-4 sm:pl-9 sm:text-base">{s.body}</p>
                </details>
              </li>
            ))}
          </ul>
          <p className="mt-5 text-[13px] text-mute sm:mt-6 sm:text-base">Not sure what you need? <Link to="/contact" className={btn.link}>Ask for a care consultation</Link>.</p>
        </div>
        {hasKit && <KitCard product={kit.data.product} />}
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
                <th scope="row" className="px-4 py-3 sm:px-5 sm:py-4">
                  <span className="block font-condensed text-base sm:text-2xl font-extrabold uppercase text-tag">{m.provider}</span>
                  <span className="block text-xs font-normal sm:text-sm text-mute">{m.name}</span>
                  <span className="mt-1 block text-xs font-normal text-glass sm:hidden">{m.etaText} · {m.coverage}</span>
                </th>
                <td className="hidden px-5 py-4 text-glass sm:table-cell">{m.etaText}</td>
                <td className="hidden px-5 py-4 text-glass sm:table-cell">{m.coverage}</td>
                <td className="px-4 py-3 text-right font-condensed text-base sm:px-5 sm:py-4 sm:text-2xl font-extrabold text-tag tabular">{peso(m.fee)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-5 flex items-start gap-3 text-[13px] text-mute sm:mt-6 sm:text-base">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-ok" aria-hidden="true" />
        <span>Live arrival guarantee: if a fish arrives dead, send an unboxing video with a refund request and we refund or replace it. <Link to="/policies/returns" className={btn.link}>Read the policy</Link></span>
      </p>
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
      <div className="grid gap-6 sm:gap-10 md:grid-cols-3">
        {data.items.map((t) => (
          <figure key={t.id} className="border-t border-line pt-6">
            {t.rating && <p className="mb-3"><Stars value={t.rating} label={`${t.rating} out of 5`} /></p>}
            <blockquote className="text-sm leading-snug sm:text-xl text-tag">“{t.quote}”</blockquote>
            <figcaption className="mt-4 text-sm text-mute">
              {t.productSlug ? <Link to={`/shop/${t.productSlug}`} className="font-semibold text-glass hover:underline">{t.role}</Link> : <span className="font-semibold text-glass">{t.role}</span>} · {t.name}
            </figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <TrustBar />
      <PromoBanner />
      <FeaturedLots />
      <ShopByTail />
      <RecentlySold />
      {/* "New to bettas?" is hidden for now; put <Beginners /> back here to show it. */}
      <Shipping />
      <Testimonials />
    </>
  );
}

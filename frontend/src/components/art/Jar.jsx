import BettaArt from './BettaArt.jsx';
import SupplyArt from './SupplyArt.jsx';
import { useCutout } from '../../lib/cutout.js';

// Up to 8 degrees of tilt, written straight to CSS variables so moving the pointer never re-renders.
function tilt(e) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`);
  e.currentTarget.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 16}deg`);
}
function untilt(e) {
  e.currentTarget.style.removeProperty('--rx');
  e.currentTarget.style.removeProperty('--ry');
}

const GLASS ='M30,22 H130 V34 C142,40 146,52 146,66 V176 C146,186 138,192 128,192 H32 C22,192 14,186 14,176 V66 C14,52 18,40 30,34 Z';

/**
 * One lot on black. `lit` turns on the photographer's light.
 * Fish sit in a rounded frame: the product photo when there is one, otherwise a drawing.
 * Supplies without a photo stand in a glass jar as line art.
 */
/**
 * A GIF fish shown as a 3D hologram: projected up from a light at the bottom of the frame, glowing cyan at
 * its edges, with scan lines, a passing light band, a red and cyan fringe and a projector's flicker. The GIF
 * is on black, so screen blending leaves only the fish, floating in the beam; its true colours stay, since
 * buyers judge the fish by them.
 */
function Hologram({ src }) {
  const layer = 'absolute inset-0 size-full object-cover object-center mix-blend-screen';
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#03070a]">
      {/* The beam: a cone of cyan light from the projector up through the frame. */}
      <div aria-hidden="true" className="absolute inset-x-[-10%] bottom-[4%] top-[-5%] bg-[linear-gradient(to_top,rgb(80_220_255/0.5),rgb(80_220_255/0.14)_50%,transparent_90%)] [clip-path:polygon(38%_100%,62%_100%,100%_0,0_0)]" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-[4%] top-[20%] bg-[linear-gradient(to_top,rgb(190_248_255/0.35),transparent_70%)] blur-sm [clip-path:polygon(46%_100%,54%_100%,75%_0,25%_0)]" />
      <div className="holo-flicker absolute inset-0">
        {/* Fringes first, then the fish: red drifts one way, cyan the other. */}
        <img src={src} alt="" aria-hidden="true" className={`holo-split ${layer} opacity-60 [filter:url(#holo-r)]`} />
        <img src={src} alt="" aria-hidden="true" className={`holo-split ${layer} opacity-60 [animation-direction:reverse] [filter:url(#holo-gb)]`} />
        {/* A cyan glow round the fish: a blurred, brightened cyan copy behind the sharp one. */}
        <img src={src} alt="" aria-hidden="true" className={`${layer} opacity-90 [filter:url(#holo-gb)_blur(7px)_brightness(1.9)]`} />
        <img src={src} alt="" className={`${layer} [filter:saturate(1.1)_brightness(1.1)]`} />
      </div>
      {/* A light cyan cast over everything: the fish keeps its colours but reads as projected light. */}
      <div aria-hidden="true" className="absolute inset-0 bg-[rgb(70_215_255/0.3)] mix-blend-color" />
      {/* Scan lines rolling up, and a brighter band passing now and then. */}
      <div aria-hidden="true" className="holo-scan absolute inset-0 mix-blend-multiply bg-[repeating-linear-gradient(to_bottom,rgb(255_255_255)_0_2px,rgb(70_100_110/0.65)_2px_4px)] [background-size:100%_8px]" />
      <div aria-hidden="true" className="holo-sweep absolute inset-x-0 top-0 h-1/4 mix-blend-screen bg-[linear-gradient(to_bottom,transparent,rgb(120_235_255/0.22),transparent)]" />
      {/* The projector: a glowing ring at the bottom of the frame. */}
      <div aria-hidden="true" className="absolute bottom-[3%] left-1/2 h-[5%] w-[46%] -translate-x-1/2 rounded-[50%] border border-[rgb(120_235_255/0.7)] bg-[radial-gradient(closest-side,rgb(170_245_255/0.9),rgb(60_200_255/0.35)_60%,transparent)] shadow-[0_0_18px_4px_rgb(60_200_255/0.45)]" />
    </div>
  );
}

export default function Jar({ product, lit = false, className = '' }) {
  const framed = Boolean(product.photo) || (product.type === 'fish' && product.art);
  // An animated GIF (&gif in its URL) already swims round the frame, so it shows as it is: no cut-out, no CSS motion.
  const gif = /[?&]gif\b/.test(product.photo ?? '');
  const fishPhoto = useCutout(product.type === 'fish' && !gif ? product.photo : null); // cut out from its black background
  // A negative delay starts each lot's loop part-way through, so a shelf of fish never moves in step.
  const delay = (step, period) => `-${(((product.lot ?? 0) * step) % period).toFixed(2)}s`;
  const dim = `transition-[filter,opacity] duration-700 ${lit ? 'opacity-100 brightness-110' : 'opacity-70 brightness-[0.6]'}`;
  return (
    <div className={`relative aspect-[4/5] ${className}`}>
      {/* The photographer's light: a cone from above and a pool on the shelf. */}
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ease-[var(--ease-out-expo)] ${lit ? 'opacity-100' : 'opacity-0'}`}>
        <div className="absolute inset-x-[-18%] top-[-14%] bottom-[4%]"
          style={{ background: 'radial-gradient(ellipse 55% 60% at 50% 42%, rgb(232 240 243 / 0.1), rgb(221 231 234 / 0.03) 55%, transparent 75%)' }} />
        <div className="absolute inset-x-[-12%] bottom-[-6%] h-[14%]"
          style={{ background: 'radial-gradient(ellipse 50% 50% at 50% 50%, rgb(240 245 247 / 0.14), transparent 70%)' }} />
      </div>
      {framed ? (
        // Fish sit in a frosted-glass frame that tilts toward the pointer (3D); the whole photo shows, centred and never
        // cropped. Fish photos are cut out from their black background, so the fish stands on the glass.
        <div onPointerMove={tilt} onPointerLeave={untilt}
          className={`absolute inset-[5%] flex items-center justify-center overflow-hidden rounded-2xl border backdrop-blur-2xl shadow-[0_18px_32px_-18px_rgb(0_0_0/0.8),inset_0_1px_0_rgb(255_255_255/0.08)] transition-[transform,border-color,background-color] duration-300 ease-out [transform:perspective(900px)_rotateX(var(--rx,0deg))_rotateY(var(--ry,0deg))] motion-reduce:[transform:none] ${lit ? 'border-[#d6b26e]/40 bg-[rgb(26_25_24/0.75)]' : 'border-white/10 bg-[rgb(20_20_20/0.6)]'}`}>
          {gif ? (
            <Hologram src={product.photo} />
          ) : product.type !== 'fish' ? (
            // Supplies hold still: the whole photo, centred.
            <img src={product.photo} alt="" className="size-full object-contain object-center" />
          ) : (
          /* The fish swims round the frame with a full turn (fish-swim, 18 s), rises and sinks in depth (fish-bob,
             14.6 s there and back) and breathes (fin-beat); each lot starts at a different point so a shelf never
             moves in step. */
          <>
          {/* A dark stage behind a photographed fish: the photos were shot on black, so their colours stay true,
              while the glass still shows round the edges. */}
          {product.photo && <div aria-hidden="true" className="pointer-events-none absolute inset-[3%] bg-[radial-gradient(closest-side,rgb(0_0_0/0.92),rgb(0_0_0/0.7)_55%,transparent)]" />}
          <div className="fish-swim flex size-full items-center justify-center" style={{ animationDelay: delay(3.1, 18) }}>
            <div className="fish-bob flex size-full items-center justify-center [perspective:600px]" style={{ animationDelay: delay(1.7, 14.6) }}>
              <div className="fin-beat relative flex size-full items-center justify-center" style={{ animationDelay: delay(0.53, 4.2) }}>
                {product.photo ? (
                  fishPhoto && <div className="absolute inset-[7%] isolate">
                    {/* The fish in two halves blended at the body joint: the tail half sways, the head leads. */}
                    <img src={fishPhoto} alt="" aria-hidden="true" className="tail-wag alive-photo absolute inset-0 size-full object-contain object-center"
                      style={{ animationDelay: delay(0.61, 3.4) }} />
                    <img src={fishPhoto} alt="" className="fish-front alive-photo relative size-full object-contain object-center" />
                  </div>
                ) : (
                  <BettaArt art={product.art} tail={product.fish?.tail} sex={product.fish?.sex} className="w-[92%] brightness-110" />
                )}
              </div>
            </div>
          </div>
          </>
          )}
          {/* Glass glare across the frame. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgb(255_255_255/0.14),transparent_38%,transparent_70%,rgb(255_255_255/0.05))]" />
        </div>
      ) : (
        <>
        <svg viewBox="0 0 160 200" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <path d={GLASS} fill="rgb(221 231 234 / 0.035)" stroke="rgb(221 231 234 / 0.32)" strokeWidth="1.5" />
          <path d="M18,70 H142" stroke="rgb(221 231 234 / 0.22)" strokeWidth="1" />
          <path d="M24,62 V178" stroke="rgb(255 255 255 / 0.28)" strokeWidth="3" strokeLinecap="round" />
          <path d="M134,80 V120" stroke="rgb(255 255 255 / 0.12)" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="80" cy="22" rx="50" ry="5" fill="none" stroke="rgb(221 231 234 / 0.4)" strokeWidth="1.5" />
          <path d="M22,188 C60,194 100,194 138,188" stroke="rgb(221 231 234 / 0.18)" strokeWidth="1" fill="none" />
        </svg>
          <div className={`absolute inset-x-[3%] top-[30%] bottom-[7%] flex items-center justify-center ${dim}`}>
            <SupplyArt icon={product.supply?.icon} className="w-[85%] text-glass/80" />
          </div>
        </>
      )}
    </div>
  );
}

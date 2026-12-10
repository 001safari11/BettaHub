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
 * The fish's body in depth: copies of the cut-out photo stacked behind it, each a little further back, smaller
 * (toward the body, so fins thin out before the body does) and darker, like the flank turning away from the
 * light. Seen face-on they hide behind the photo; as the fish angles away they show as a solid body.
 */
const DEPTH = Array.from({ length: 12 }, (_, i) => i + 1);
function FishDepth({ src }) {
  return DEPTH.map((i) => (
    <img key={i} src={src} alt="" aria-hidden="true"
      className="absolute inset-0 size-full origin-[56%_50%] object-contain object-center"
      style={{ transform: `translateZ(calc(${-0.85 * i}cqw)) scale(${(1 - i * 0.022).toFixed(3)})`, filter: `brightness(${(0.78 - i * 0.04).toFixed(2)}) saturate(1.15)` }} />
  ));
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
          {product.type !== 'fish' || gif ? (
            // Supplies hold still and GIF fish move on their own: the whole photo, centred.
            <img src={product.photo} alt="" className={`size-full object-center ${gif ? 'object-cover' : 'object-contain'}`} />
          ) : (
          /* The fish swims through the frame, out at the right and back in from the left (fish-swim, 13 s), drifts
             nearer and back (fish-bob), angles toward and away from the glass to show its depth (fish-yaw) and
             breathes (fin-beat), with specks drifting in the water; each lot starts at a different point so a
             shelf never moves in step. */
          <>
          {/* A dark stage behind a photographed fish: the photos were shot on black, so their colours stay true,
              while the glass still shows round the edges. */}
          {product.photo && <div aria-hidden="true" className="pointer-events-none absolute inset-[3%] bg-[radial-gradient(closest-side,rgb(0_0_0/0.92),rgb(0_0_0/0.7)_55%,transparent)]" />}
          {product.photo && <div aria-hidden="true" className="water-specks pointer-events-none absolute inset-0 opacity-70" style={{ animationDelay: delay(2.3, 24) }} />}
          <div className="fish-swim flex size-full items-center justify-center" style={{ animationDelay: delay(3.1, 13) }}>
            <div className="fish-bob flex size-full items-center justify-center [perspective:900px]" style={{ animationDelay: delay(1.7, 19.4) }}>
              <div className="fish-yaw relative flex size-full items-center justify-center" style={{ animationDelay: delay(1.3, 7.9) }}>
              <div className="fin-beat relative flex size-full items-center justify-center [transform-style:preserve-3d]" style={{ animationDelay: delay(0.53, 4.2) }}>
                {product.photo ? (
                  fishPhoto && <div className="absolute inset-[7%] [container-type:size] [transform-style:preserve-3d]">
                    <FishDepth src={fishPhoto} />
                    <div className="absolute inset-0 isolate">
                    {/* The fish in two halves blended at the body joint: the tail half sways, the head leads. */}
                    <img src={fishPhoto} alt="" aria-hidden="true" className="tail-wag alive-photo absolute inset-0 size-full object-contain object-center"
                      style={{ animationDelay: delay(0.61, 3.4) }} />
                    <img src={fishPhoto} alt="" className="fish-front alive-photo relative size-full object-contain object-center" />
                    </div>
                  </div>
                ) : (
                  <BettaArt art={product.art} tail={product.fish?.tail} sex={product.fish?.sex} className="w-[92%] brightness-110" />
                )}
              </div>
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

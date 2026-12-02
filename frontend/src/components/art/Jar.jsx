import BettaArt from './BettaArt.jsx';
import SupplyArt from './SupplyArt.jsx';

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
export default function Jar({ product, lit = false, className = '' }) {
  const framed = Boolean(product.photo) || (product.type === 'fish' && product.art);
  const fishMask = product.photo && { maskImage: `url("${product.photo}")`, maskSize: 'contain', maskPosition: 'center', maskRepeat: 'no-repeat' };
  const swimDelay =`-${((product.lot ?? 0) * 7.7) % 40}s`; // each lot starts at a different point so a shelf never moves in step
  const dim = `transition-[filter,opacity] duration-700 ${lit ? 'opacity-100 brightness-110' : 'opacity-70 brightness-[0.6]'}`;
  return (
    <div className={`relative aspect-[4/5] ${className}`}>
      {/* The photographer's light: a cone from above and a pool on the shelf. */}
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ease-[var(--ease-out-expo)] ${lit ? 'opacity-100' : 'opacity-0'}`}>
        <div className="absolute inset-x-[-18%] top-[-14%] bottom-[4%]"
          style={{ background: 'radial-gradient(ellipse 55% 60% at 50% 42%, rgb(232 240 243 / 0.34), rgb(221 231 234 / 0.1) 55%, transparent 75%)' }} />
        <div className="absolute inset-x-[-12%] bottom-[-6%] h-[14%]"
          style={{ background: 'radial-gradient(ellipse 50% 50% at 50% 50%, rgb(240 245 247 / 0.45), transparent 70%)' }} />
      </div>
      {framed ? (
        // Fish sit in a rounded frame that tilts toward the pointer (3D); the whole photo shows, centred and never cropped.
        <div onPointerMove={tilt} onPointerLeave={untilt}
          className={`absolute inset-[5%] flex items-center justify-center overflow-hidden rounded-2xl border-2 bg-black shadow-[0_28px_40px_-14px_rgb(0_0_0/0.9),0_0_0_1px_rgb(255_255_255/0.04)] transition-[transform,border-color] duration-300 ease-out [transform:perspective(900px)_rotateX(var(--rx,0deg))_rotateY(var(--ry,0deg))] motion-reduce:[transform:none] ${lit ? 'border-glass/70' : 'border-glass/40'}`}>
          {product.type !== 'fish' ? (
            // Supplies hold still: the whole photo, centred.
            <img src={product.photo} alt="" className="size-full object-contain object-center" />
          ) : (
          /* The fish swims (swim), swings round at the walls (fish-turn) and beats its tail (fin-beat); each lot starts at a different point so a shelf never moves in step. */
          <div className="swim flex size-full items-center justify-center [perspective:1400px]" style={{ animationDelay: swimDelay }}>
            <div className="fish-turn flex size-full items-center justify-center [perspective:600px]" style={{ animationDelay: swimDelay }}>
              <div className="fin-beat relative flex size-full items-center justify-center" style={{ animationDelay: `-${((product.lot ?? 0) * 0.53) % 2.4}s` }}>
                {product.photo ? (
                  <>
                    {/* The photo faces right; its mirror image takes over mid-turn while the fish swims left. Photos are
                        cut-outs: behind the fish a soft, glowing copy billows (silky, full fins), and the
                        shading is masked to the fish's own outline. */}
                    {['face-r', 'face-l -scale-x-100'].map((side) => (
                      <div key={side} className={`${side} absolute inset-0 isolate`} style={{ animationDelay: swimDelay }}>
                        <img src={product.photo} alt="" aria-hidden="true" className="fin-billow absolute inset-0 size-full object-contain object-center"
                          style={{ animationDelay: `-${((product.lot ?? 0) * 1.7) % 4.6}s` }} />
                        {/* The fish in two halves blended at the body joint: the tail half swings, the head leads. */}
                        <img src={product.photo} alt="" aria-hidden="true" className="tail-wag alive-photo absolute inset-0 size-full object-contain object-center"
                          style={{ animationDelay: `-${((product.lot ?? 0) * 0.61) % 1.8}s` }} />
                        <img src={product.photo} alt="" className="fish-front alive-photo relative size-full object-contain object-center" />
                        <div aria-hidden="true" className="fish-shade absolute inset-0" style={fishMask} />
                      </div>
                    ))}
                  </>
                ) : (
                  <BettaArt art={product.art} tail={product.fish?.tail} sex={product.fish?.sex} className={`w-[92%] ${dim}`} />
                )}
              </div>
            </div>
          </div>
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

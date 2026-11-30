import { useId } from 'react';
import BettaArt from './BettaArt.jsx';
import SupplyArt from './SupplyArt.jsx';

const GLASS = 'M30,22 H130 V34 C142,40 146,52 146,66 V176 C146,186 138,192 128,192 H32 C22,192 14,186 14,176 V66 C14,52 18,40 30,34 Z';

/**
 * One lot in its glass jar on black. `lit` turns on the photographer's light.
 * A product photo, when there is one, fills the jar; otherwise fish are drawn
 * and supplies sit on the same shelf as line art.
 */
export default function Jar({ product, lit = false, className = '' }) {
  const clipId = `jar-${useId().replace(/[^\w-]/g, '')}`;
  const isFish = product.type === 'fish' && product.art;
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
      <svg viewBox="0 0 160 200" className="absolute inset-0 h-full w-full" aria-hidden="true">
        {product.photo && (
          <>
            <clipPath id={clipId}><path d={GLASS} /></clipPath>
            <image href={product.photo} x="14" y="22" width="132" height="170" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clipId})`} className={dim} />
          </>
        )}
        <path d={GLASS} fill="rgb(221 231 234 / 0.035)" stroke="rgb(221 231 234 / 0.32)" strokeWidth="1.5" />
        <path d="M18,70 H142" stroke="rgb(221 231 234 / 0.22)" strokeWidth="1" />
        <path d="M24,62 V178" stroke="rgb(255 255 255 / 0.28)" strokeWidth="3" strokeLinecap="round" />
        <path d="M134,80 V120" stroke="rgb(255 255 255 / 0.12)" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="80" cy="22" rx="50" ry="5" fill="none" stroke="rgb(221 231 234 / 0.4)" strokeWidth="1.5" />
        <path d="M22,188 C60,194 100,194 138,188" stroke="rgb(221 231 234 / 0.18)" strokeWidth="1" fill="none" />
      </svg>
      {!product.photo && (
        <div className={`absolute inset-x-[3%] top-[30%] bottom-[7%] flex items-center justify-center ${dim}`}>
          {isFish ? (
            <BettaArt art={product.art} tail={product.fish?.tail} sex={product.fish?.sex} className="w-full" />
          ) : (
            <SupplyArt icon={product.supply?.icon} className="w-[85%] text-glass/80" />
          )}
        </div>
      )}
    </div>
  );
}

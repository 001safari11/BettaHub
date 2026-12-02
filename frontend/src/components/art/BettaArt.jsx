import { useId } from 'react';

// A betta drawn facing left in a 200 x 140 box. Fin shapes follow the tail type.
const BODY = 'M30,70 C30,58 45,50 62,49 C85,47 105,55 122,62 L122,78 C105,85 85,93 62,91 C45,90 30,82 30,70 Z';

const LONG = {
  dorsal: 'M76,52 C82,24 108,10 142,16 C137,34 129,50 122,61 Z',
  anal: 'M60,89 C72,120 104,134 142,125 C133,106 127,90 122,78 Z',
};
const SHORT = {
  dorsal: 'M84,51 C94,37 112,34 125,43 L122,61 Z',
  anal: 'M64,89 C78,104 106,107 125,97 L122,78 Z',
};

function crownCaudal() {
  const pts = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const a = (-82 + (164 * i) / steps) * (Math.PI / 180);
    const r = i % 2 === 0 ? 76 : 54;
    pts.push(`${(122 + Math.cos(a) * r).toFixed(1)},${(70 + Math.sin(a) * r).toFixed(1)}`);
  }
  return `M120,61 L${pts.join(' L')} L120,79 Z`;
}

const CAUDAL = {
  halfmoon: 'M120,60 C148,-2 197,8 197,70 C197,132 148,142 120,80 Z',
  plakat: 'M120,62 C134,44 158,41 166,55 C171,64 171,76 166,85 C158,99 134,96 120,78 Z',
  veiltail: 'M120,62 C142,50 170,56 182,78 C194,102 186,130 160,134 C140,130 128,102 120,78 Z',
  crowntail: crownCaudal(),
  doubletail: 'M120,62 C140,18 176,12 192,28 C178,48 162,60 151,70 C162,80 178,92 192,112 C176,128 140,122 120,78 Z',
  delta: 'M120,62 L186,26 C194,54 194,86 186,114 L120,78 Z',
  spadetail: 'M120,62 C146,38 170,44 182,58 L198,70 L182,82 C170,96 146,102 120,78 Z',
};

const SHORT_FINNED = new Set(['plakat', 'spadetail']);
const RAYS = [-70, -50, -30, -10, 10, 30, 50, 70];

function Fish({ art, tail = 'halfmoon', transform, uid }) {
  const fins = SHORT_FINNED.has(tail) ? SHORT : LONG;
  const finGrad = `fin-${uid}`;
  const bodyGrad = `body-${uid}`;
  const sheen = `sheen-${uid}`;
  const belly = `belly-${uid}`;
  const reach = SHORT_FINNED.has(tail) ? 40 : 70;
  return (
    <g transform={transform}>
      <defs>
        <linearGradient id={finGrad} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={art.fin} />
          <stop offset="0.75" stopColor={art.fin} />
          <stop offset="1" stopColor={art.edge} />
        </linearGradient>
        <radialGradient id={bodyGrad} cx="0.38" cy="0.3" r="0.85">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="0.18" stopColor={art.body} stopOpacity="0.95" />
          <stop offset="0.6" stopColor={art.body} />
          <stop offset="1" stopColor={art.edge} />
        </radialGradient>
        {/* Iridescent streaks across the fins, like light through thin membrane. */}
        <linearGradient id={sheen} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="0.55" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.8" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        {/* Shadow under the belly so the body reads as round. */}
        <linearGradient id={belly} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.55" stopColor="#000000" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.45" />
        </linearGradient>
      </defs>
      {/* Fins move on their own (index.css: betta-*): the tail sways from the body joint, the fins above and below follow it. */}
      <g className="betta-caudal">
        <path d={CAUDAL[tail] ?? CAUDAL.halfmoon} fill={`url(#${finGrad})`} opacity="0.92" />
        <path d={CAUDAL[tail] ?? CAUDAL.halfmoon} fill={`url(#${sheen})`} />
        <g stroke={art.edge} strokeOpacity="0.45" strokeWidth="0.8">
          {RAYS.map((deg) => {
            const a = (deg * Math.PI) / 180;
            return <line key={deg} x1="122" y1="70" x2={122 + Math.cos(a) * reach} y2={70 + Math.sin(a) * reach * 0.95} />;
          })}
        </g>
      </g>
      <g className="betta-dorsal">
        <path d={fins.dorsal} fill={`url(#${finGrad})`} opacity="0.9" />
        <path d={fins.dorsal} fill={`url(#${sheen})`} />
      </g>
      <g className="betta-anal">
        <path d={fins.anal} fill={`url(#${finGrad})`} opacity="0.9" />
        <path d={fins.anal} fill={`url(#${sheen})`} />
      </g>
      <path d="M58,88 C55,104 51,116 47,124" stroke={art.fin} strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.85" />
      <path d={BODY} fill={`url(#${bodyGrad})`} />
      <path d={BODY} fill={`url(#${belly})`} />
      <path d="M48,60 C62,56 80,57 96,60" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="2" fill="none" />
      <g className="betta-pec"><ellipse cx="62" cy="76" rx="9" ry="5" transform="rotate(25 62 76)" fill={art.fin} opacity="0.45" /></g>
      <circle cx="40" cy="66" r="4" fill="#0b0b0c" />
      <circle cx="38.8" cy="64.8" r="1.2" fill="#ffffff" opacity="0.85" />
      <path d="M30,71 L34,72" stroke="#0b0b0c" strokeOpacity="0.5" strokeWidth="1.2" />
    </g>
  );
}

/** Decorative fish drawing. Pass `label` to make it an image with a name. */
export default function BettaArt({ art, tail, sex, label, className = '' }) {
  const uid = useId().replace(/:/g, '');
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  return (
    <svg viewBox="0 0 200 140" className={className} {...a11y}>
      {sex === 'pair' ? (
        <>
          <Fish art={art} tail={tail} uid={`${uid}a`} transform="translate(-6,-18) scale(0.82)" />
          <Fish art={{ ...art, fin: art.fin, edge: art.edge }} tail="plakat" uid={`${uid}b`} transform="translate(58,62) scale(0.55)" />
        </>
      ) : (
        <Fish art={art} tail={tail} uid={uid} transform={sex === 'female' ? 'translate(18,12) scale(0.82)' : undefined} />
      )}
    </svg>
  );
}

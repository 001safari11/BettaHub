// Supplies drawn as glass-tone line art in a 200 x 140 box, one consistent stroke.
const DRAW = {
  tank: (
    <>
      <rect x="45" y="36" width="110" height="78" rx="4" />
      <path d="M45,52 H155" />
      <path d="M52,104 C70,96 86,108 104,100 C122,92 136,104 148,98" opacity="0.6" />
      <path d="M70,114 V88 M66,96 C70,92 74,92 78,96" />
      <rect x="128" y="62" width="12" height="34" rx="3" />
      <path d="M40,30 H160" />
    </>
  ),
  bowl: (
    <>
      <path d="M62,40 H138 C160,60 160,104 128,116 H72 C40,104 40,60 62,40 Z" />
      <path d="M54,62 C78,56 122,68 146,60" opacity="0.6" />
      <ellipse cx="100" cy="40" rx="38" ry="5" />
    </>
  ),
  food: (
    <>
      <path d="M68,28 H132 L138,118 H62 Z" />
      <path d="M68,28 C80,22 120,22 132,28" />
      <rect x="78" y="56" width="44" height="30" rx="2" />
      <circle cx="90" cy="100" r="3" /><circle cx="102" cy="104" r="3" /><circle cx="112" cy="99" r="3" />
    </>
  ),
  bottle: (
    <>
      <path d="M88,20 H112 V36 C126,42 130,52 130,64 V116 C130,120 126,122 122,122 H78 C74,122 70,120 70,116 V64 C70,52 74,42 88,36 Z" />
      <rect x="80" y="70" width="40" height="30" rx="2" />
      <path d="M100,78 C94,86 94,92 100,94 C106,92 106,86 100,78 Z" />
    </>
  ),
  leaf: (
    <>
      <path d="M40,96 C60,40 130,26 166,40 C150,92 90,116 40,96 Z" />
      <path d="M40,96 C80,80 120,62 166,40" />
      <path d="M80,82 L74,62 M104,72 L102,48 M128,60 L132,40 M92,77 L112,92 M118,66 L140,74" opacity="0.7" />
    </>
  ),
  box: (
    <>
      <path d="M50,48 L100,32 L150,48 V104 L100,120 L50,104 Z" />
      <path d="M50,48 L100,64 L150,48 M100,64 V120" />
      <path d="M75,40 V112" opacity="0.6" />
    </>
  ),
  heater: (
    <>
      <rect x="84" y="20" width="32" height="100" rx="14" />
      <path d="M92,44 V96 M100,44 V96 M108,44 V96" opacity="0.6" />
      <circle cx="100" cy="30" r="4" />
    </>
  ),
};

export default function SupplyArt({ icon, className = '' }) {
  return (
    <svg viewBox="0 0 200 140" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {DRAW[icon] ?? DRAW.box}
    </svg>
  );
}

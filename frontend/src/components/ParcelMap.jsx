import { useEffect, useState } from 'react';
import { MapPin, Store, Truck } from 'lucide-react';

// The map is drawn in a 600×320 box and scaled to fit, so markers sit at percentages of it.
const W = 600, H = 320, TILE = 256;
const MANILA = [14.5995, 120.9842];

/** Lat/lon to world pixels at zoom z (Web Mercator, as OpenStreetMap tiles use). */
function project([lat, lon], z) {
  const size = TILE * 2 ** z, r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * size, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * size];
}

/** The closest zoom that fits both places with room for their markers, centred between them. */
function fit(a, b) {
  for (let z = 14; z > 4; z--) {
    const [p, q] = [project(a, z), project(b, z)];
    if (Math.abs(p[0] - q[0]) < W - 140 && Math.abs(p[1] - q[1]) < H - 110) return { z, left: (p[0] + q[0]) / 2 - W / 2, top: (p[1] + q[1]) / 2 - H / 2 };
  }
  const p = project(a, 5);
  return { z: 5, left: p[0] - W / 2, top: p[1] - H / 2 };
}

// Only the city and province leave the browser, never the street address.
async function geocode(q) {
  const key = `geo:${q}`;
  const hit = sessionStorage.getItem(key);
  if (hit) return JSON.parse(hit);
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ph&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000) });
  const [first] = res.ok ? await res.json() : [];
  const at = first ? [Number(first.lat), Number(first.lon)] : null;
  if (at) sessionStorage.setItem(key, JSON.stringify(at));
  return at;
}

/** How far along the route to draw the truck: from the time since it shipped against the latest arrival date. */
function progress(order) {
  if (order.status === 'delivered') return 1;
  if (order.status === 'out_for_delivery') return 0.9;
  const shipped = Date.parse(order.statusHistory?.findLast((h) => h.status === 'shipped')?.at ?? '');
  const by = Date.parse(order.estimatedArrival?.to ?? '');
  if (!shipped || !by || by <= shipped) return 0.5;
  return Math.min(0.8, Math.max(0.1, (Date.now() - shipped) / (by - shipped)));
}

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const pct = ([x, y]) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` });

/** A map from the shop to the buyer's city, with the parcel's approximate place on the way. */
export default function ParcelMap({ order, shopAddress }) {
  const [places, setPlaces] = useState(null);
  const a = order.shippingAddress;

  useEffect(() => {
    let live = true;
    Promise.all([
      shopAddress ? geocode(shopAddress).catch(() => null) : null,
      geocode(`${a.city}, ${a.province}`).catch(() => null),
    ]).then(([from, to]) => live && setPlaces(to ? { from: from ?? MANILA, to } : 'none'));
    return () => { live = false; };
  }, [shopAddress, a.city, a.province]);

  if (places === 'none') return null; // the buyer's city wasn't found, or the map service is down
  if (!places) return <div className="aspect-[15/8] w-full animate-pulse bg-shelf-2" aria-hidden="true" />;

  const { z, left, top } = fit(places.from, places.to);
  const at = (p) => { const [x, y] = project(p, z); return [x - left, y - top]; };
  const p0 = at(places.from), p1 = at(places.to);
  // A gentle bend so the route reads as a journey, not a ruler line; it is not the road taken.
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const c = [(p0[0] + p1[0]) / 2 + ((p1[1] - p0[1]) / (len || 1)) * len * 0.25, (p0[1] + p1[1]) / 2 - ((p1[0] - p0[0]) / (len || 1)) * len * 0.25];
  const t = progress(order);
  const c0 = lerp(p0, c, t), c1 = lerp(c, p1, t), truck = lerp(c0, c1, t);

  const tiles = [];
  for (let x = Math.floor(left / TILE); x <= Math.floor((left + W) / TILE); x++) {
    for (let y = Math.floor(top / TILE); y <= Math.floor((top + H) / TILE); y++) {
      tiles.push(<image key={`${x}-${y}`} href={`https://tile.openstreetmap.org/${z}/${x}/${y}.png`} x={x * TILE - left} y={y * TILE - top} width={TILE} height={TILE} />);
    }
  }

  return (
    <div className="relative aspect-[15/8] w-full overflow-hidden bg-shelf-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" role="img"
        aria-label={`Map from the shop to ${a.city}. The parcel's place on it is an estimate.`}>
        <g style={{ filter: 'invert(1) hue-rotate(180deg) brightness(0.85) contrast(0.9)' }}>{tiles}</g>
        <path d={`M${p0} Q${c0} ${truck}`} fill="none" stroke="var(--color-bid)" strokeWidth="5" strokeLinecap="round" />
        <path d={`M${truck} Q${c1} ${p1}`} fill="none" stroke="var(--color-bid-text)" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" opacity="0.8" />
      </svg>
      <span className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bid bg-ink p-1.5 text-bid-text" style={pct(p0)}>
        <Store className="size-4" aria-hidden="true" />
      </span>
      <MapPin className="absolute size-8 -translate-x-1/2 -translate-y-full fill-bid text-ink" style={pct(p1)} aria-hidden="true" />
      {t < 1 && (
        <span className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={pct(truck)}>
          <span className="mb-1 whitespace-nowrap rounded-tag bg-tag px-2 py-0.5 text-xs font-semibold text-tag-ink shadow-tag">
            {order.status === 'out_for_delivery' ? 'Out for delivery' : 'On the way'}
          </span>
          <span className="rounded-full bg-bid p-1.5 text-white shadow-tag"><Truck className="size-4" aria-hidden="true" /></span>
        </span>
      )}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
        className="absolute bottom-0 right-0 bg-ink/80 px-1.5 text-[10px] text-mute">© OpenStreetMap</a>
    </div>
  );
}

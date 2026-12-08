import { useEffect, useState } from 'react';
import { LocateFixed, MapPin, Minus, Plus, Store, Truck } from 'lucide-react';

// The map is drawn in a 600×320 box and scaled to fit, so markers sit at percentages of it.
const W = 600, H = 320, TILE = 256;
// Places are kept in world pixels at this zoom; other zooms scale them by a power of two.
const BASE = 16, MIN_Z = 5, MAX_Z = 18;
const MANILA = [14.5995, 120.9842];

/** Lat/lon to world pixels at the base zoom (Web Mercator, as OpenStreetMap tiles use). */
function project([lat, lon]) {
  const size = TILE * 2 ** BASE, r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * size, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * size];
}

/** The closest zoom that fits both points with room for their markers. */
function fitZoom(a, b) {
  for (let z = 15; z > MIN_Z; z--) {
    const s = 2 ** (z - BASE);
    if (Math.abs(a[0] - b[0]) * s < W - 140 && Math.abs(a[1] - b[1]) * s < H - 110) return z;
  }
  return MIN_Z;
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

/** How far along the route the parcel is: from the time since it shipped against the latest arrival date. */
function progress(order) {
  const shipped = Date.parse(order.statusHistory?.find((h) => h.status === 'shipped')?.at ?? '');
  const by = Date.parse(order.estimatedArrival?.to ?? '');
  if (!shipped || !by || by <= shipped) return 0.5;
  return Math.min(0.85, Math.max(0.1, (Date.now() - shipped) / (by - shipped)));
}

/** Where the parcel has been, newest first: the courier's scans plus places the shop typed in. */
export function sightings(order) {
  const typed = (order.statusHistory ?? []).filter((h) => h.reason === 'location').map((h) => ({ at: h.at, place: h.note, detail: null }));
  const scanned = (order.courierScans ?? []).map((s) => ({ at: s.at, place: s.place, detail: s.detail }));
  return [...typed, ...scanned].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const pct = ([x, y]) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` });

// A gentle bend so the route reads as a journey, not a ruler line; it is not the road taken.
const bend = (a, b) => [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.25, (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.25];

/**
 * Route, parcel and the view to open on, all in base-zoom world pixels. `here` is the place the
 * shop last set from the courier's tracking; without it the parcel's place is estimated.
 * Each segment is [start, control, end] of a curve: `done` drawn solid, `ahead` dotted.
 */
function layout(order, from, to, here, live) {
  const p0 = project(from), p1 = project(to), c = bend(p0, p1);
  if (order.status === 'delivered') return { p0, p1, truck: null, done: [p0, c, p1], ahead: null, z: fitZoom(p0, p1), center: lerp(p0, p1, 0.5) };
  if (live) {
    // The rider's phone GPS: follow it closely, with the buyer's area in view.
    const truck = project([live.lat, live.lon]);
    return { p0, p1, truck, done: [p0, bend(p0, truck), truck], ahead: [truck, lerp(truck, p1, 0.5), p1], z: Math.max(13, fitZoom(truck, p1)), center: truck };
  }
  if (here) {
    const truck = project(here);
    return { p0, p1, truck, done: [p0, bend(p0, truck), truck], ahead: [truck, bend(truck, p1), p1], z: Math.min(15, fitZoom(truck, p1)), center: lerp(truck, p1, 0.5) };
  }
  if (order.status === 'out_for_delivery') {
    // With the rider in the buyer's area: about a kilometre out, at street level.
    const back = [c[0] - p1[0], c[1] - p1[1]], n = Math.hypot(...back) || 1;
    const truck = [p1[0] + (back[0] / n) * 420, p1[1] + (back[1] / n) * 420];
    return { p0, p1, truck, done: [p0, c, truck], ahead: [truck, lerp(truck, p1, 0.5), p1], z: 15, center: lerp(truck, p1, 0.5) };
  }
  const t = progress(order);
  const c0 = lerp(p0, c, t), c1 = lerp(c, p1, t), truck = lerp(c0, c1, t);
  return { p0, p1, truck, done: [p0, c0, truck], ahead: [truck, c1, p1], z: fitZoom(p0, p1), center: lerp(p0, p1, 0.5) };
}

/**
 * A map from the shop to the buyer's city with the parcel on its way: live from the rider's
 * phone when `live` is set, else where the shop last said it was, else an estimate.
 */
export default function ParcelMap({ order, shopAddress, live }) {
  const [places, setPlaces] = useState(null);
  const [view, setView] = useState(null); // { z, center } once the buyer zooms or recentres
  const a = order.shippingAddress;
  const lastSeen = order.status === 'delivered' ? null : sightings(order).find((s) => s.place)?.place;

  useEffect(() => {
    let live = true;
    Promise.all([
      shopAddress ? geocode(shopAddress).catch(() => null) : null,
      geocode(`${a.city}, ${a.province}`).catch(() => null),
      lastSeen ? geocode(lastSeen).catch(() => null) : null,
    ]).then(([from, to, here]) => live && setPlaces(to ? { from: from ?? MANILA, to, here } : 'none'));
    return () => { live = false; };
  }, [shopAddress, a.city, a.province, lastSeen]);

  if (places === 'none') return null; // the buyer's city wasn't found, or the map service is down
  if (!places) return <div className="aspect-[15/8] w-full animate-pulse bg-shelf-2" aria-hidden="true" />;

  const route = layout(order, places.from, places.to, places.here, live);
  const { z, center } = view ?? route;
  const s = 2 ** (z - BASE);
  const left = center[0] * s - W / 2, top = center[1] * s - H / 2;
  const at = (p) => [p[0] * s - left, p[1] * s - top];
  const [p0, p1] = [at(route.p0), at(route.p1)];
  const truck = route.truck && at(route.truck);
  const curve = ([from, c, to]) => `M${at(from)} Q${at(c)} ${at(to)}`;
  // How far the GPS fix may be off, drawn as a circle: metres per map pixel at this zoom and latitude.
  const fuzz = live?.accuracy ? live.accuracy / ((156543.03 * Math.cos((live.lat * Math.PI) / 180)) / 2 ** z) : 0;

  const tiles = [];
  for (let x = Math.floor(left / TILE); x <= Math.floor((left + W) / TILE); x++) {
    for (let y = Math.floor(top / TILE); y <= Math.floor((top + H) / TILE); y++) {
      tiles.push(<image key={`${z}-${x}-${y}`} href={`https://tile.openstreetmap.org/${z}/${x}/${y}.png`} x={x * TILE - left} y={y * TILE - top} width={TILE} height={TILE} />);
    }
  }

  const zoom = (by) => setView({ center, z: Math.min(MAX_Z, Math.max(MIN_Z, z + by)) });
  const control = 'grid size-9 place-items-center bg-white text-tag-ink shadow-tag hover:bg-tag-2 disabled:opacity-40';

  return (
    <div className="relative aspect-[15/8] w-full overflow-hidden bg-[#f2efe9]">
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" role="img"
        aria-label={`Map from the shop to ${a.city}.${live ? " It shows the rider's live location." : places.here ? ` The parcel was last at ${lastSeen}.` : " The parcel's place on it is an estimate."}`}>
        {tiles}
        {truck && fuzz > 8 && <circle cx={truck[0]} cy={truck[1]} r={Math.min(fuzz, W)} fill="#e0342a" fillOpacity="0.12" stroke="#e0342a" strokeOpacity="0.4" />}
        <path d={curve(route.done)} fill="none" stroke="#e0342a" strokeWidth="5" strokeLinecap="round" />
        {route.ahead && <path d={curve(route.ahead)} fill="none" stroke="#e0342a" strokeWidth="4" strokeDasharray="1 9" strokeLinecap="round" opacity="0.7" />}
      </svg>
      <span className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bid bg-white p-1.5 text-bid" style={pct(p0)}>
        <Store className="size-4" aria-hidden="true" />
      </span>
      <MapPin className="absolute size-9 -translate-x-1/2 -translate-y-full fill-bid text-white drop-shadow" style={pct(p1)} aria-hidden="true" />
      {truck && (
        <span className="absolute flex -translate-x-1/2 -translate-y-[calc(100%-1rem)] flex-col items-center" style={pct(truck)}>
          <span className="mb-1 flex items-center gap-1.5 whitespace-nowrap rounded-tag bg-white px-2 py-0.5 text-xs font-bold text-bid shadow-tag">
            {live && <span className="size-2 animate-pulse rounded-full bg-bid" aria-hidden="true" />}
            {live ? 'Live' : order.status === 'out_for_delivery' ? 'Out for delivery' : 'On the way'}{!live && places.here && ` · ${lastSeen.split(',')[0]}`}
          </span>
          <span className="rounded-full bg-bid p-1.5 text-white shadow-tag ring-2 ring-white"><Truck className="size-4" aria-hidden="true" /></span>
        </span>
      )}
      <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-tag">
        <button type="button" className={control} onClick={() => zoom(1)} disabled={z >= MAX_Z} aria-label="Zoom in"><Plus className="size-4" aria-hidden="true" /></button>
        <button type="button" className={`${control} border-t border-line/20`} onClick={() => zoom(-1)} disabled={z <= MIN_Z} aria-label="Zoom out"><Minus className="size-4" aria-hidden="true" /></button>
      </div>
      <button type="button" className={`${control} absolute bottom-6 right-2 rounded-full`} aria-label={route.truck ? 'Show the parcel' : 'Show the delivery address'}
        onClick={() => setView(live ? null : { z: Math.max(14, z), center: route.truck ?? route.p1 })}>
        <LocateFixed className="size-4" aria-hidden="true" />
      </button>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
        className="absolute bottom-0 right-0 bg-white/80 px-1.5 text-[10px] text-tag-mute">© OpenStreetMap</a>
    </div>
  );
}

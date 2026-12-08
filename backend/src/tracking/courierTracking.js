/**
 * Automatic courier tracking through TrackingMore (trackingmore.com, API v4): every J&T and LBC
 * parcel on its way is registered there, and its scans ("Arrived at Mandaue hub") are fetched on
 * a timer and shown on the buyer's map. Off until TRACKINGMORE_API_KEY is set.
 *
 * Scans are kept in memory only: TrackingMore keeps the history, so after a restart the next
 * sync fetches it all again.
 */
const API = 'https://api.trackingmore.com/v4';
const BATCH = 40; // the most tracking numbers TrackingMore takes per call
const ON_THE_WAY = ['shipped', 'out_for_delivery'];

// TrackingMore's courier codes, from its courier pages (trackingmore.com/<code>-tracking).
export const COURIER_CODES = { 'J&T Express': 'jtexpress-ph', LBC: 'lbcexpress' };

const ALREADY_EXISTS = 4101;

export function createCourierTracking({ apiKey, fetch = globalThis.fetch }) {
  if (!apiKey) return null;
  const call = async (path, init = {}) => {
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: { 'Tracking-Api-Key': apiKey, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.json().catch(() => ({}));
    return { code: body.meta?.code ?? res.status, message: body.meta?.message, data: body.data };
  };

  return {
    async register(trackingNumber, courierCode) {
      const r = await call('/trackings/create', { method: 'POST', body: JSON.stringify({ tracking_number: trackingNumber, courier_code: courierCode }) });
      if (r.code !== 200 && r.code !== ALREADY_EXISTS) throw new Error(`register ${trackingNumber}: ${r.code} ${r.message ?? ''}`.trim());
    },

    /** Scans per tracking number, newest first; numbers TrackingMore doesn't have yet are left out. */
    async scans(numbers) {
      const r = await call(`/trackings/get?tracking_numbers=${numbers.map(encodeURIComponent).join(',')}`);
      if (r.code !== 200) throw new Error(`get: ${r.code} ${r.message ?? ''}`.trim());
      return new Map((r.data ?? []).map((t) => [t.tracking_number, (t.origin_info?.trackinfo ?? [])
        .map((c) => ({ at: c.checkpoint_date, place: c.location || null, detail: c.tracking_detail ?? '', status: c.checkpoint_delivery_status ?? null }))
        .sort((a, b) => String(b.at).localeCompare(String(a.at)))]));
    },
  };
}

/** Fetches the latest scans for every J&T/LBC parcel on its way, registering any TrackingMore hasn't seen. */
export async function syncCourierScans(store, tracking) {
  const providerOf = (o) => store.shippingMethods.find((m) => m.id === o.shippingMethodId)?.provider;
  const due = store.orders.filter((o) => ON_THE_WAY.includes(o.status) && o.trackingNumber
    && !/^https:\/\//i.test(o.trackingNumber) && COURIER_CODES[providerOf(o)]);
  let updated = 0;
  for (let i = 0; i < due.length; i += BATCH) {
    const batch = due.slice(i, i + BATCH);
    const found = await tracking.scans(batch.map((o) => o.trackingNumber));
    for (const o of batch) {
      const scans = found.get(o.trackingNumber);
      if (scans) { o.courierScans = scans; updated++; continue; }
      // One bad tracking number (a typo) must not stop the rest from syncing.
      await tracking.register(o.trackingNumber, COURIER_CODES[providerOf(o)])
        .catch((err) => console.warn(`[tracking] ${o.number}: ${err.message}`));
    }
  }
  return updated;
}

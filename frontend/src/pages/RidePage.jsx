import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MapPin, Navigation, Square } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { btn, ErrorBlock, LoadingBlock } from '../components/ui.jsx';

const SEND_EVERY_MS = 10_000;

/**
 * Opened on the phone of whoever delivers the parcel, from the private link the shop sends them.
 * While sharing, the phone's GPS position goes to the shop every 10 seconds and the buyer's map follows it.
 */
export default function RidePage() {
  const { token } = useParams();
  const { data, loading, error } = useApi(`/ride/${token}`);
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState({ sentAt: null, accuracy: null, error: null });
  const last = useRef(0);

  useEffect(() => {
    if (!sharing) return undefined;
    let lock = null;
    // Phones stop GPS when the screen locks, so ask it to stay on while sharing.
    navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
    const watch = navigator.geolocation.watchPosition(
      async ({ coords }) => {
        if (Date.now() - last.current < SEND_EVERY_MS) return;
        last.current = Date.now();
        try {
          await api.post(`/ride/${token}/position`, { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy });
          setStatus({ sentAt: new Date(), accuracy: Math.round(coords.accuracy), error: null });
        } catch (err) {
          setStatus((s) => ({ ...s, error: errorMessage(err) }));
          if (err.response?.status === 409 || err.response?.status === 401) setSharing(false);
        }
      },
      (err) => {
        setStatus((s) => ({ ...s, error: err.code === 1 ? 'Location is blocked. Allow location for this site in your browser settings, then press Start again.' : 'Cannot get your location. Move to an open area and try again.' }));
        setSharing(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 },
    );
    return () => { navigator.geolocation.clearWatch(watch); lock?.release().catch(() => {}); last.current = 0; };
  }, [sharing, token]);

  if (loading) return <LoadingBlock label="Loading delivery" />;
  if (error) return <div className="mx-auto max-w-md px-4 py-20"><ErrorBlock message={error} /></div>;

  const o = data.order;
  const a = o.shippingAddress;
  const done = !['shipped', 'out_for_delivery'].includes(o.status);
  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <p className="font-condensed text-sm font-bold uppercase tracking-widest text-mute">Delivery</p>
      <h1 className="font-condensed text-4xl font-extrabold uppercase text-tag tabular">{o.number}</h1>
      {a && (
        <address className="mt-4 flex gap-2 not-italic text-glass">
          <MapPin className="mt-1 size-5 shrink-0 text-bid-text" aria-hidden="true" />
          <span>{a.fullName}<br /><a href={`tel:${a.phone}`} className={btn.link}>{a.phone}</a><br />{a.line1}<br />{a.city}, {a.province} {a.postalCode}</span>
        </address>
      )}

      {done ? (
        <p className="mt-8 rounded-tag border border-line p-4 text-mute">This order is no longer on its way, so there is nothing to share.</p>
      ) : (
        <section className="mt-8 rounded-tag border border-line p-5" aria-live="polite">
          {sharing ? (
            <>
              <p className="flex items-center gap-2 font-bold text-ok"><span className="size-2.5 animate-pulse rounded-full bg-ok" aria-hidden="true" />Sharing your location with the buyer</p>
              <p className="mt-1 text-sm text-mute">{status.sentAt ? `Last sent ${status.sentAt.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}, accurate to about ${status.accuracy} m.` : 'Finding your location…'}</p>
              <p className="mt-3 text-sm text-mute">Keep this page open with the screen on until you hand over the parcel.</p>
              <button type="button" className={`${btn.ghost} mt-4 w-full`} onClick={() => setSharing(false)}><Square className="size-4" aria-hidden="true" />Stop sharing</button>
            </>
          ) : (
            <>
              <p className="text-glass">Share your phone's location so the buyer can watch the parcel arrive on their map. Only this buyer sees it, and only while this page is sharing.</p>
              <button type="button" className={`${btn.tag} mt-4 w-full`} disabled={!navigator.geolocation}
                onClick={() => { setStatus({ sentAt: null, accuracy: null, error: null }); setSharing(true); }}>
                <Navigation className="size-4" aria-hidden="true" />Start sharing location
              </button>
            </>
          )}
          {status.error && <div className="mt-4"><ErrorBlock message={status.error} /></div>}
        </section>
      )}
    </div>
  );
}

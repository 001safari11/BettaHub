const pesoFmt = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });

export const peso = (n) => pesoFmt.format(n);
export const lotNo = (n) => `LOT ${String(n).padStart(3, '0')}`;
export const dateShort = (iso) => new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
export const dateTime = (iso) => new Date(iso).toLocaleString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const dayShort = (iso) => new Date(iso).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
/** Lalamove gives a rider's live-map link instead of a tracking number. */
export const isMapLink = (s) => /^https:\/\//i.test(s ?? '');

export const TAIL_LABEL = {
  halfmoon: 'Halfmoon',
  plakat: 'Plakat',
  crowntail: 'Crowntail',
  veiltail: 'Veiltail',
  doubletail: 'Double tail',
  delta: 'Delta',
  spadetail: 'Spade tail',
};

export const SEX_LABEL = { male: 'Male', female: 'Female', pair: 'Pair (M + F)' };

export const ORDER_STATUS = {
  pending: 'Pending',
  processing: 'Processing',
  shipped: 'Shipped',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

// Appointments are always shown in shop time (Manila), whatever the visitor's device says.
const SHOP_TZ = 'Asia/Manila';
export const shopDateLong = (iso) => new Date(iso).toLocaleDateString('en-PH', { timeZone: SHOP_TZ, weekday: 'long', month: 'long', day: 'numeric' });
export const shopTime = (iso) => new Date(iso).toLocaleTimeString('en-PH', { timeZone: SHOP_TZ, hour: 'numeric', minute: '2-digit' });
export const shopDay = (ymd) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return {
    weekday: d.toLocaleDateString('en-PH', { timeZone: 'UTC', weekday: 'short' }),
    day: d.toLocaleDateString('en-PH', { timeZone: 'UTC', day: 'numeric' }),
    month: d.toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'short' }),
  };
};

export const APPOINTMENT_STATUS = {
  pending: 'Awaiting confirmation',
  approved: 'Confirmed',
  rejected: 'Declined',
  cancelled: 'Cancelled',
  completed: 'Completed',
};

export const REFUND_REASON = {
  dead_on_arrival: 'Fish arrived dead',
  damaged: 'Item arrived damaged',
  wrong_item: 'Wrong item sent',
  not_as_described: 'Not as described',
  order_cancelled: 'Shop cancelled my paid order',
  other: 'Something else',
};

export const REFUND_STATUS = {
  pending: 'Under review',
  approved: 'Approved, refund being sent',
  rejected: 'Not approved',
  refunded: 'Refunded',
};

const pesoFmt = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });

export const peso = (n) => pesoFmt.format(n);
export const lotNo = (n) => `LOT ${String(n).padStart(3, '0')}`;
export const dateShort = (iso) => new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

export const TAIL_LABEL = {
  halfmoon: 'Halfmoon',
  plakat: 'Plakat',
  crowntail: 'Crowntail',
  veiltail: 'Veiltail',
  doubletail: 'Double tail',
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

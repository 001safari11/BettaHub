import { AlertTriangle, CheckCircle2, Clock, PackageCheck, Truck, XCircle } from 'lucide-react';
import { ORDER_STATUS } from '../lib/format.js';

const ICON = { pending: Clock, processing: Clock, shipped: Truck, out_for_delivery: Truck, delivered: PackageCheck, cancelled: XCircle, paid: CheckCircle2, expired: XCircle, needs_review: AlertTriangle };
const TONE = { delivered: 'text-ok border-ok/40', paid: 'text-ok border-ok/40', cancelled: 'text-bid-text border-bid/40', expired: 'text-mute border-line', shipped: 'text-glass border-glass/40', out_for_delivery: 'text-glass border-glass/40' };
const LABEL = { ...ORDER_STATUS, paid: 'Paid', unpaid: 'Unpaid', failed: 'Failed', expired: 'Expired', needs_review: 'Needs review' };

/** Status as icon plus text, never color alone. */
export default function StatusBadge({ status }) {
  const Icon = ICON[status] ?? Clock;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold ${TONE[status] ?? 'text-warn border-warn/40'}`}>
      <Icon className="size-3.5" aria-hidden="true" />{LABEL[status] ?? status}
    </span>
  );
}

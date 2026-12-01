import { Banknote, CreditCard, Landmark, QrCode, Smartphone } from 'lucide-react';

/** The ways a buyer can pay, from the shop's settings: [key, label, short description, icon]. */
export function paymentChoices(storeInfo, paymentsMode) {
  const pm = storeInfo?.payment ?? {};
  return [
    pm.qrphUrl && ['qrph', 'QR Ph', 'Scan our QR with GCash, Maya or any bank app.', QrCode],
    pm.gcashNumber && ['gcash', 'GCash', 'Send to our GCash number, then send us the reference number.', Smartphone],
    pm.bankAccountNumber && ['bank', 'Bank transfer', 'Transfer to our bank account, then send us the reference number.', Landmark],
    pm.cod && ['cod', 'Cash on delivery', 'Pay the courier in cash when your order arrives.', Banknote],
    paymentsMode && paymentsMode !== 'unavailable' && ['online', 'Pay online', 'Card, e-wallet or bank on a secure checkout page.', CreditCard],
  ].filter(Boolean);
}

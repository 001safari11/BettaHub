import { Banknote, CreditCard } from 'lucide-react';

/** The shop's bank accounts. Older settings held a single account in bank* fields. */
export function bankList(pm = {}) {
  if (pm.banks?.length) return pm.banks;
  return pm.bankAccountNumber ? [{ bankName: pm.bankName, accountName: pm.bankAccountName, accountNumber: pm.bankAccountNumber }] : [];
}

/** The shop's GCash "Receive money" QR, if one was uploaded with GCash in its name. */
export const gcashQr = (pm = {}) => pm.qrs?.find((q) => /gcash/i.test(q.label));

/**
 * The ways a buyer can pay, from the shop's settings: [key, label, short description, icon].
 * The icon is a logo image path for GCash, bank transfer and QR Ph, or a lucide icon otherwise.
 */
export function paymentChoices(storeInfo, paymentsMode) {
  const pm = storeInfo?.payment ?? {};
  const banks = bankList(pm);
  return [
    pm.qrs?.length > 0 && ['qrph', 'Scan QR', `${pm.qrs.map((q) => q.label).join(', ')}. Scan with GCash, Maya or any bank app.`, '/payments/qrph.png'],
    (pm.gcashNumber || gcashQr(pm)) && ['gcash', 'GCash', `${gcashQr(pm) ? 'Scan our GCash QR' : 'Send to our GCash number'}, then send us the reference number.`, '/payments/gcash.png'],
    banks.length > 0 && ['bank', 'Bank transfer', `${banks.map((b) => b.bankName).join(', ')}. Send us the reference number after.`, '/payments/bank-transfer.png'],
    pm.cod && ['cod', 'Cash on delivery', 'Pay the courier in cash when your order arrives.', Banknote],
    paymentsMode && paymentsMode !== 'unavailable' && ['online', 'Pay online', 'Card, e-wallet or bank on a secure checkout page.', CreditCard],
  ].filter(Boolean);
}

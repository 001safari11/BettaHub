/** The ways a buyer can pay, from the shop's settings: [key, label, short description]. */
export function paymentChoices(storeInfo, paymentsMode) {
  const pm = storeInfo?.payment ?? {};
  return [
    pm.gcashNumber && ['gcash', 'GCash', 'Send to our GCash, then send us the reference number.'],
    pm.bankAccountNumber && ['bank', 'Bank transfer', 'Transfer to our bank account, then send us the reference number.'],
    pm.cod && ['cod', 'Cash on delivery', 'Pay the courier in cash when your order arrives.'],
    paymentsMode && paymentsMode !== 'unavailable' && ['online', 'Pay online', 'Card, e-wallet or bank on a secure checkout page.'],
  ].filter(Boolean);
}

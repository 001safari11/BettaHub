// Xendit Payment Sessions (hosted payment link). Docs: https://docs.xendit.co/apidocs/create-session
// The secret key never leaves the backend.

const BASE = 'https://api.xendit.co';

const toSession = (s) => ({
  id: s.payment_session_id,
  referenceId: s.reference_id,
  amount: s.amount,
  status: s.status, // ACTIVE | COMPLETED | EXPIRED | CANCELED
  checkoutUrl: s.payment_link_url,
  expiresAt: s.expires_at,
});

export function createXenditProvider({ secretKey, fetchImpl = fetch }) {
  const headers = {
    Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
    'Content-Type': 'application/json',
  };

  async function call(path, init = {}) {
    const res = await fetchImpl(`${BASE}${path}`, { ...init, headers });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Xendit ${res.status} ${body.error_code ?? ''} ${body.message ?? ''}`.trim());
    return body;
  }

  return {
    mode: 'xendit',
    live: secretKey.startsWith('xnd_production_'), // false: test mode, no real money moves

    async createSession({ referenceId, amount, currency, description, customer, expiresAt, successUrl, cancelUrl }) {
      const body = {
        reference_id: referenceId,
        session_type: 'PAY',
        mode: 'PAYMENT_LINK',
        amount,
        currency,
        country: 'PH',
        description,
        expires_at: expiresAt,
        customer: {
          reference_id: customer.id,
          type: 'INDIVIDUAL',
          ...(customer.email && { email: customer.email }),
          individual_detail: { given_names: customer.name },
        },
      };
      // Xendit only accepts HTTPS return URLs; on http://localhost the buyer
      // returns manually and the order page checks the status instead.
      if (successUrl?.startsWith('https://')) body.success_return_url = successUrl;
      if (cancelUrl?.startsWith('https://')) body.cancel_return_url = cancelUrl;
      return toSession(await call('/sessions', { method: 'POST', body: JSON.stringify(body) }));
    },

    async getSession(id) {
      return toSession(await call(`/sessions/${encodeURIComponent(id)}`));
    },
  };
}

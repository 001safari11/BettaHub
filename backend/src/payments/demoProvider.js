import { randomBytes } from 'node:crypto';

/**
 * Stand-in for Xendit while no test keys are configured. Sessions live in
 * memory and the "checkout" is BettaHub's own /pay/demo page, which can only
 * simulate an outcome. Settlement goes through exactly the same code as Xendit.
 */
export function createDemoProvider({ appUrl }) {
  const sessions = new Map();
  return {
    mode: 'demo',

    async createSession({ referenceId, amount, expiresAt }) {
      const id = `ps-demo-${randomBytes(10).toString('hex')}`;
      const session = { id, referenceId, amount, status: 'ACTIVE', checkoutUrl: `${appUrl}/pay/demo/${id}`, expiresAt };
      sessions.set(id, session);
      return { ...session };
    },

    async getSession(id) {
      const s = sessions.get(id);
      if (!s) throw new Error('Demo session not found');
      return { ...s };
    },

    simulate(id, outcome) {
      const s = sessions.get(id);
      if (s && s.status === 'ACTIVE') s.status = outcome === 'paid' ? 'COMPLETED' : 'EXPIRED';
    },
  };
}

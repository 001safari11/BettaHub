/**
 * Brevo when BREVO_API_KEY is set. Without it: demo mode outside production, which sends nothing and hands
 * the code back so the page can show it. Neither mode ever logs the code.
 */
export function createMailer({ brevoApiKey, mailFrom = 'BettaHub <no-reply@bettahub.test>', production = false } = {}) {
  if (!brevoApiKey && production) {
    // Showing the code on the page would let anyone reset anyone's password on a live site.
    return {
      mode: 'off',
      async sendPasswordResetOtp() {
        throw new Error('email is not configured (set BREVO_API_KEY): no reset code was sent');
      },
    };
  }
  if (!brevoApiKey) {
    return {
      mode: 'demo',
      async sendPasswordResetOtp({ userId, code }) {
        console.info(`[mail:demo] password reset code generated for user ${userId}`);
        return { demoCode: code };
      },
    };
  }

  const [, name = 'BettaHub', email = mailFrom] = mailFrom.match(/^\s*(.*?)\s*<(.+)>\s*$/) ?? [];
  return {
    mode: 'brevo',
    async sendPasswordResetOtp({ to, name: toName, code }) {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { name, email },
          to: [{ email: to, name: toName }],
          subject: 'Your BettaHub password reset code',
          textContent: `Hi ${toName},\n\nYour BettaHub password reset code is ${code}. It expires in 10 minutes.\n\nIf you did not ask to reset your password, you can ignore this email.`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Brevo answered ${res.status}`);
      return {};
    },
  };
}

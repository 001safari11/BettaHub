/**
 * Brevo when BREVO_API_KEY is set. Without it: demo mode outside production, which sends nothing and hands
 * the code back so the page can show it. Neither mode ever logs the code.
 * sendEmail is for notices (order updates): demo mode logs the subject only, and with email off it throws.
 */
export function createMailer({ brevoApiKey, mailFrom = 'BettaHub <no-reply@bettahub.test>', production = false } = {}) {
  if (!brevoApiKey && production) {
    // Showing the code on the page would let anyone reset anyone's password on a live site.
    return {
      mode: 'off',
      async sendPasswordResetOtp() {
        throw new Error('email is not configured (set BREVO_API_KEY): no reset code was sent');
      },
      async sendLoginCode() {
        throw new Error('email is not configured (set BREVO_API_KEY): no login code was sent');
      },
      async sendEmail() {
        throw new Error('email is not configured (set BREVO_API_KEY)');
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
      async sendLoginCode({ code }) {
        console.info('[mail:demo] login code generated');
        return { demoCode: code };
      },
      async sendEmail({ subject }) {
        console.info(`[mail:demo] not sent (no BREVO_API_KEY): "${subject}"`);
        return {};
      },
    };
  }

  const [, name = 'BettaHub', email = mailFrom] = mailFrom.match(/^\s*(.*?)\s*<(.+)>\s*$/) ?? [];
  const sendEmail = async ({ to, name: toName, subject, text }) => {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name, email }, to: [{ email: to, name: toName }], subject, textContent: text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Brevo answered ${res.status}`);
    return {};
  };
  return {
    mode: 'brevo',
    sendEmail,
    sendLoginCode: ({ to, code }) => sendEmail({
      to,
      subject: `${code} is your BettaHub login code`,
      text: `Your BettaHub login code is ${code}. It expires in 10 minutes.\n\nIf you did not try to log in to BettaHub, you can ignore this email: no one can log in without this code.`,
    }),
    sendPasswordResetOtp: ({ to, name: toName, code }) => sendEmail({
      to,
      name: toName,
      subject: 'Your BettaHub password reset code',
      text: `Hi ${toName},\n\nYour BettaHub password reset code is ${code}. It expires in 10 minutes.\n\nIf you did not ask to reset your password, you can ignore this email.`,
    }),
  };
}

import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../validate.js';

const alertBody = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(200) });

/** "Notify me": a visitor leaves an email and gets one email when the next fish is listed; then the email is deleted. */
export function fishAlertsRouter(store, writes) {
  const router = Router();
  router.post('/new-fish-alerts', async (req, res) => {
    const { email } = parse(alertBody, req.body);
    if (!store.fishAlerts.includes(email)) {
      await writes.addFishAlert(email);
      store.fishAlerts.push(email);
    }
    res.status(204).end();
  });
  return router;
}

/** Returns announce(product): emails everyone waiting about a newly listed fish, once. Best effort, never awaited. */
export function createFishAnnouncer(store, writes, mailer, appUrl) {
  return (product) => {
    if (product.type !== 'fish' || product.status !== 'active' || !store.fishAlerts.length) return;
    const emails = store.fishAlerts.splice(0);
    const link = `${appUrl}/shop/${product.slug}`;
    (async () => {
      await writes.dropFishAlerts(emails);
      for (const to of emails) {
        await mailer.sendEmail({
          to, name: to, subject: `New betta at BettaHub: ${product.name}`,
          text: `A new fish was just listed: ${product.name}.\n\nSee it: ${link}\nAll new fish: ${appUrl}/shop?sort=newest\n\nYou asked us to tell you about new fish. This is the only email we send; your address is now deleted from our list.`,
        }).catch((err) => console.error(`[mail] new fish alert not sent: ${err.message}`));
      }
    })().catch((err) => console.error(`[fish alerts] ${err.message}`));
  };
}

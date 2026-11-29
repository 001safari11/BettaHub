import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';
import { publicUser, requireAuth } from './auth.js';
import { addressSchema, phPhone } from './orders.js';
import { addressLimit, MAX_ADDRESSES } from '../db/writes.js';

const profileBody = z.object({
  fullName: z.string().trim().min(1, 'Enter your full name.').max(100).optional(),
  // An empty value clears the phone.
  phone: z.union([z.literal('').transform(() => null), phPhone]).optional(),
});

const addressBody = addressSchema.extend({ label: z.string().trim().min(1, 'Name this address, like Home.').max(30) });
const addressPatch = addressBody.partial().extend({ isDefault: z.boolean().optional() });

const publicAddress = ({ userId: _u, ...a }) => a;

/** The customer's own profile and saved delivery addresses. */
export function profileRouter(store, config, writes) {
  const router = Router();
  const auth = requireAuth(config);

  const me = (req) => {
    const user = store.users.find((u) => u.id === req.user.id);
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');
    return user;
  };
  const mine = (req) => store.addresses
    .filter((a) => a.userId === req.user.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const ownAddress = (req) => {
    const address = store.addresses.find((a) => a.id === req.params.id && a.userId === req.user.id);
    if (!address) throw new AppError(404, 'NOT_FOUND', 'We could not find that address in your account.');
    return address;
  };

  router.get('/account/profile', auth, (req, res) => res.json({ user: publicUser(me(req)) }));

  router.patch('/account/profile', auth, async (req, res) => {
    const user = me(req);
    const body = parse(profileBody, req.body);
    const next = { ...user, ...body };
    await writes.updateProfile(next);
    Object.assign(user, body);
    res.json({ user: publicUser(user) });
  });

  router.get('/account/addresses', auth, (req, res) => res.json({ items: mine(req).map(publicAddress) }));

  router.post('/account/addresses', auth, async (req, res) => {
    const body = parse(addressBody, req.body);
    const existing = mine(req);
    if (existing.length >= MAX_ADDRESSES) throw addressLimit();
    const address = { id: `adr-${randomUUID()}`, userId: req.user.id, ...body, isDefault: false, createdAt: new Date().toISOString() };
    const saved = await writes.insertAddress(address);
    address.isDefault = saved.isDefault ?? existing.length === 0; // the database decides when there is one
    store.addresses.push(address);
    res.status(201).json({ address: publicAddress(address) });
  });

  router.patch('/account/addresses/:id', auth, async (req, res) => {
    const address = ownAddress(req);
    const { isDefault, ...fields } = parse(addressPatch, req.body);
    const makeDefault = isDefault === true && !address.isDefault; // a default is moved, never just removed
    await writes.updateAddress({ ...address, ...fields }, makeDefault);
    Object.assign(address, fields);
    if (makeDefault) {
      for (const a of mine(req)) a.isDefault = a.id === address.id;
    }
    res.json({ address: publicAddress(address) });
  });

  router.delete('/account/addresses/:id', auth, async (req, res) => {
    const address = ownAddress(req);
    const { promotedId } = await writes.deleteAddress(address);
    store.addresses.splice(store.addresses.indexOf(address), 1);
    if (address.isDefault) {
      const next = promotedId === undefined ? mine(req)[0] : mine(req).find((a) => a.id === promotedId);
      if (next) next.isDefault = true;
    }
    res.status(204).end();
  });

  return router;
}

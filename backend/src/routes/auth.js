import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';

const REDIRECT_BY_ROLE = { customer: '/account', admin: '/admin' };

const signupBody = z.object({
  fullName: z.string().trim().min(1, 'Enter your full name.').max(100),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/, 'Use 3–30 letters, numbers or underscores.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(8, 'Use at least 8 characters.').max(128),
});

const loginBody = z.object({
  identifier: z.string().trim().toLowerCase().min(1, 'Enter your username or email.'),
  password: z.string().min(1, 'Enter your password.'),
});

const publicUser = ({ id, username, email, fullName, role }) => ({ id, username, email, fullName, role });

export function requireAuth(config) {
  return (req, _res, next) => {
    const token = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');
    try {
      const claims = jwt.verify(token, config.jwtSecret);
      req.user = { id: claims.sub, role: claims.role };
    } catch {
      throw new AppError(401, 'UNAUTHENTICATED', 'Your session has expired. Please log in again.');
    }
    next();
  };
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user?.role)) throw new AppError(403, 'FORBIDDEN', 'You do not have access to this page.');
    next();
  };
}

export function authRouter(store, config) {
  const router = Router();
  const sign = (u) => jwt.sign({ sub: u.id, role: u.role }, config.jwtSecret, { expiresIn: '1h' });

  router.post('/auth/signup', async (req, res) => {
    const body = parse(signupBody, req.body);
    if (store.users.some((u) => u.email === body.email)) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.', { email: 'Already registered. Try logging in.' });
    if (store.users.some((u) => u.username === body.username)) throw new AppError(409, 'USERNAME_TAKEN', 'That username is taken.', { username: 'Already taken.' });
    const user = {
      id: `usr-${randomUUID()}`,
      username: body.username,
      email: body.email,
      fullName: body.fullName,
      role: 'customer',
      passwordHash: await bcrypt.hash(body.password, 10),
      createdAt: new Date().toISOString(),
    };
    store.users.push(user);
    res.status(201).json({ user: publicUser(user), token: sign(user), redirectTo: REDIRECT_BY_ROLE.customer });
  });

  router.post('/auth/login', async (req, res) => {
    const { identifier, password } = parse(loginBody, req.body);
    const user = store.users.find((u) => u.email === identifier || u.username === identifier);
    const ok = user && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect username/email or password.');
    res.json({ user: publicUser(user), token: sign(user), redirectTo: REDIRECT_BY_ROLE[user.role] });
  });

  router.get('/auth/me', requireAuth(config), (req, res) => {
    const user = store.users.find((u) => u.id === req.user.id);
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');
    res.json({ user: publicUser(user) });
  });

  return router;
}

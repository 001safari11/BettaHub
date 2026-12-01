import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';
import { changePassword, emailTaken, insertUser, usernameTaken } from '../db/users.js';
import { createSession, hashToken, revokeSession, rotateSession, SESSION_TTL_MS } from '../db/sessions.js';
import { createResetCode, invalidCode, resetPassword } from '../db/passwordResets.js';

const REDIRECT_BY_ROLE = { customer: '/account', admin: '/admin' };

export const signupBody = z.object({
  fullName: z.string().trim().min(1, 'Enter your full name.').max(100),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/, 'Use 3–30 letters, numbers or underscores.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(8, 'Use at least 8 characters.').max(128),
});

const loginBody = z.object({
  identifier: z.string().trim().toLowerCase().min(1, 'Enter your username or email.'),
  password: z.string().min(1, 'Enter your password.'),
});

const email = z.string().trim().toLowerCase().email('Enter a valid email address.');
const forgotBody = z.object({ email });
const resetBody = z.object({
  email,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
  newPassword: z.string().min(8, 'Use at least 8 characters.').max(128),
});

const changeBody = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: z.string().min(8, 'Use at least 8 characters.').max(128),
});

export const publicUser = ({ id, username, email, fullName, phone, role }) => ({ id, username, email, fullName, phone: phone ?? null, role });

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

export function authRouter(store, config, db, mailer) {
  const router = Router();
  // With a database, access tokens are short and renewed through the refresh cookie;
  // without one (tests on mock data) there are no sessions, so tokens last an hour.
  const sign = (u) => jwt.sign({ sub: u.id, role: u.role }, config.jwtSecret, { expiresIn: db ? '15m' : '1h' });
  const COOKIE = { httpOnly: true, sameSite: 'lax', secure: Boolean(config.cookieSecure), path: '/api/auth' };
  // Browsers send "a=1; bh_refresh=…": the cookie may come after others, separated by "; ".
  const refreshCookie = (req) => req.get('cookie')?.match(/(?:^|;\s*)bh_refresh=([^;]+)/)?.[1];
  const startSession = async (res, user) => {
    if (db) res.cookie('bh_refresh', await createSession(db, user.id), { ...COOKIE, maxAge: SESSION_TTL_MS });
  };

  router.post('/auth/signup', async (req, res) => {
    const body = parse(signupBody, req.body);
    if (store.users.some((u) => u.email === body.email)) throw emailTaken();
    if (store.users.some((u) => u.username === body.username)) throw usernameTaken();
    // Field by field, so nothing from the request (such as a role) reaches the insert.
    const fields = { username: body.username, email: body.email, fullName: body.fullName, passwordHash: await bcrypt.hash(body.password, 10) };
    const user = db
      ? await insertUser(db, fields)
      : { id: randomUUID(), ...fields, role: 'customer', createdAt: new Date().toISOString() };
    store.users.push(user);
    await startSession(res, user);
    res.status(201).json({ user: publicUser(user), token: sign(user), redirectTo: REDIRECT_BY_ROLE.customer });
  });

  router.post('/auth/login', async (req, res) => {
    const { identifier, password } = parse(loginBody, req.body);
    const user = store.users.find((u) => u.email === identifier || u.username === identifier);
    const ok = user && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect username/email or password.');
    await startSession(res, user);
    res.json({ user: publicUser(user), token: sign(user), redirectTo: REDIRECT_BY_ROLE[user.role] });
  });

  const RESET_SENT = 'If an account exists for that email, we sent a 6-digit code. It expires in 10 minutes.';
  const needsDb = () => {
    if (!db) throw new AppError(503, 'NO_DATABASE', 'Password reset needs the database. Set DATABASE_URL and restart the server.');
  };

  router.post('/auth/password/forgot', async (req, res) => {
    needsDb();
    const { email } = parse(forgotBody, req.body);
    const user = store.users.find((u) => u.email === email);
    const code = user && (await createResetCode(db, config.otpSecret, user.id));
    // Same answer whether or not the account exists, so the form cannot be used to find accounts.
    if (!code) return res.json({ message: RESET_SENT });
    try {
      const { demoCode } = await mailer.sendPasswordResetOtp({ to: user.email, name: user.fullName, userId: user.id, code });
      res.json({ message: RESET_SENT, ...(demoCode && { demo: { code: demoCode } }) });
    } catch (err) {
      console.error(`[mail] password reset email for user ${user.id} failed: ${err.message}`);
      res.json({ message: RESET_SENT });
    }
  });

  router.post('/auth/password/reset', async (req, res) => {
    needsDb();
    const body = parse(resetBody, req.body);
    const user = store.users.find((u) => u.email === body.email);
    if (!user) throw invalidCode();
    const passwordHash = await bcrypt.hash(body.newPassword, 10);
    await resetPassword(db, config.otpSecret, { userId: user.id, code: body.code, passwordHash });
    user.passwordHash = passwordHash; // keep the account cache in step with the database
    res.json({ message: 'Password updated. You can now log in.' });
  });

  router.post('/auth/refresh', async (req, res) => {
    const token = refreshCookie(req);
    const rotated = db && token && (await rotateSession(db, token));
    const user = rotated && store.users.find((u) => u.id === rotated.userId);
    if (!user) {
      res.clearCookie('bh_refresh', COOKIE);
      throw new AppError(401, 'UNAUTHENTICATED', 'Your session has ended. Please log in again.');
    }
    res.cookie('bh_refresh', rotated.token, { ...COOKIE, maxAge: SESSION_TTL_MS });
    res.json({ user: publicUser(user), token: sign(user) });
  });

  router.post('/auth/logout', async (req, res) => {
    const token = refreshCookie(req);
    if (db && token) await revokeSession(db, token);
    res.clearCookie('bh_refresh', COOKIE);
    res.status(204).end();
  });

  // Under /api/auth so the browser sends the refresh cookie: this session stays, all others end.
  router.post('/auth/password/change', requireAuth(config), async (req, res) => {
    const body = parse(changeBody, req.body);
    const user = store.users.find((u) => u.id === req.user.id);
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');
    if (!(await bcrypt.compare(body.currentPassword, user.passwordHash))) {
      throw new AppError(400, 'VALIDATION', 'Your current password is not right.', { currentPassword: 'That is not your current password.' });
    }
    const passwordHash = await bcrypt.hash(body.newPassword, 10);
    const keep = refreshCookie(req);
    if (db) await changePassword(db, { id: user.id, passwordHash, keepTokenHash: keep && hashToken(keep) });
    user.passwordHash = passwordHash;
    res.status(204).end();
  });

  router.get('/auth/me',requireAuth(config), (req, res) => {
    const user = store.users.find((u) => u.id === req.user.id);
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');
    res.json({ user: publicUser(user) });
  });

  // Facebook login (server-side OAuth). Off until FACEBOOK_APP_ID and FACEBOOK_APP_SECRET are set;
  // it needs the database, because the login ends in a session cookie the browser picks up.
  const fb = config.facebook ?? {};
  const fbReady = Boolean(fb.appId && fb.appSecret && db);
  const FB_COOKIE = 'bh_fb';
  const callbackUrl = `${config.appUrl}/api/auth/facebook/callback`;
  // Only a path on this site (never another host), and never the admin area.
  const safeNext = (n) => (typeof n === 'string' && /^\/(?![/\\])[\w\-/?=&.%]*$/.test(n) && !n.startsWith('/admin') ? n : '/account');

  router.get('/auth/providers', (_req, res) => res.json({ facebook: fbReady }));

  router.get('/auth/facebook', (req, res) => {
    if (!fbReady) throw new AppError(404, 'NOT_FOUND', 'Facebook login is not set up.');
    const state = randomBytes(16).toString('hex');
    res.cookie(FB_COOKIE, JSON.stringify({ state, next: safeNext(req.query.next) }), { ...COOKIE, maxAge: 10 * 60_000 });
    const q = new URLSearchParams({ client_id: fb.appId, redirect_uri: callbackUrl, state, scope: 'email,public_profile', response_type: 'code' });
    res.redirect(`https://www.facebook.com/v21.0/dialog/oauth?${q}`);
  });

  router.get('/auth/facebook/callback', async (req, res) => {
    const back = (reason) => res.redirect(`${config.appUrl}/login?facebook=${reason}`);
    let saved = null;
    try { saved = JSON.parse(decodeURIComponent(req.get('cookie')?.match(/(?:^|;\s*)bh_fb=([^;]+)/)?.[1] ?? '')); } catch { /* no or broken cookie */ }
    res.clearCookie(FB_COOKIE, COOKIE);
    // The state ties this answer to the browser that started the login (stops forged logins).
    if (!fbReady || !saved?.state || req.query.state !== saved.state) return back('expired');
    if (req.query.error || typeof req.query.code !== 'string') return back('cancelled');
    try {
      const get = async (url) => (await (fb.fetchImpl ?? fetch)(url)).json();
      const graph = 'https://graph.facebook.com/v21.0';
      const tok = await get(`${graph}/oauth/access_token?${new URLSearchParams({ client_id: fb.appId, client_secret: fb.appSecret, redirect_uri: callbackUrl, code: req.query.code })}`);
      if (!tok.access_token) return back('failed');
      const proof = createHmac('sha256', fb.appSecret).update(tok.access_token).digest('hex');
      const me = await get(`${graph}/me?${new URLSearchParams({ fields: 'id,name,email', access_token: tok.access_token, appsecret_proof: proof })}`);
      // Facebook only shares an email its owner has confirmed, so it is safe to match accounts by it.
      const email = typeof me.email === 'string' ? me.email.trim().toLowerCase() : '';
      if (!email) return back('no-email');
      let user = store.users.find((u) => u.email === email);
      if (user && user.role !== 'customer') return back('staff'); // shop staff log in with their password
      if (!user) {
        const fullName = String(me.name ?? '').trim().slice(0, 100) || email.split('@')[0];
        const base = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20) || 'buyer';
        let username;
        do username = `${base}_${randomInt(1000, 10000)}`; while (store.users.some((u) => u.username === username));
        // No password: this account logs in with Facebook (or sets one later through Forgot password).
        const fields = { username, email, fullName, passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 10) };
        user = await insertUser(db, fields);
        store.users.push(user);
      }
      await startSession(res, user);
      res.redirect(`${config.appUrl}/login/facebook?next=${encodeURIComponent(saved.next)}`);
    } catch (err) {
      console.error(`[facebook] login failed: ${err.message}`);
      back('failed');
    }
  });

  return router;
}

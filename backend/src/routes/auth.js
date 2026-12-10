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

const REDIRECT_BY_ROLE = { customer: '/', admin: '/admin' };

export const signupBody = z.object({
  fullName: z.string().trim().min(1, 'Enter your full name.').max(100),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/, 'Use 3–30 letters, numbers or underscores.'),
  // .invalid addresses stand for Facebook accounts with no email; signing up with one would take that account.
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').refine((e) => !e.endsWith('.invalid'), 'Enter a valid email address.'),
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

// A Facebook account with no email (signed up by phone) still gets an account, keyed by its Facebook ID under
// an address that can never receive mail (.invalid is reserved); the buyer sees no email at all.
export const noEmailAddress = (facebookId) => `fb-${facebookId}@no-email.invalid`;
export const realEmail = (email) => (email && !email.endsWith('.invalid') ? email : null);
export const publicUser = ({ id, username, email, fullName, phone, role }) => ({ id, username, email: realEmail(email), fullName, phone: phone ?? null, role });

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

  // Social login (server-side OAuth): Facebook and Google. Each is off until its keys are set;
  // it needs the database, because the login ends in a session cookie the browser picks up.
  const fb = config.facebook ?? {};
  const gg = config.google ?? {};
  const callbackUrl = (name) => `${config.appUrl}/api/auth/${name}/callback`;
  // Only a path on this site (never another host), and never the admin area.
  const safeNext = (n) => (typeof n === 'string' && /^\/(?![/\\])[\w\-/?=&.%]*$/.test(n) && !n.startsWith('/admin') ? n : '/');
  const fetchJson = async (impl, url, init) => (await (impl ?? fetch)(url, init)).json();

  const graph = 'https://graph.facebook.com/v21.0';
  // Facebook's "who is this?" for a user access token; appsecret_proof proves the call comes from this server.
  const facebookMe = async (accessToken) => {
    const proof = createHmac('sha256', fb.appSecret).update(accessToken).digest('hex');
    const me = await fetchJson(fb.fetchImpl, `${graph}/me?${new URLSearchParams({ fields: 'id,name,email', access_token: accessToken, appsecret_proof: proof })}`);
    return { name: me.name, email: me.email, facebookId: me.id }; // Facebook only shares an email its owner has confirmed
  };

  // Each provider: its keys, where to send the buyer, and how to turn the code it returns into { name, email }.
  // `email` is set only when the provider says its owner confirmed it, so accounts can be matched by it.
  const PROVIDERS = {
    facebook: {
      cookie: 'bh_fb',
      ready: Boolean(fb.appId && fb.appSecret && db),
      authorizeUrl: (state) => `https://www.facebook.com/v21.0/dialog/oauth?${new URLSearchParams({ client_id: fb.appId, redirect_uri: callbackUrl('facebook'), state, scope: 'email,public_profile', response_type: 'code' })}`,
      async profile(code) {
        const tok = await fetchJson(fb.fetchImpl, `${graph}/oauth/access_token?${new URLSearchParams({ client_id: fb.appId, client_secret: fb.appSecret, redirect_uri: callbackUrl('facebook'), code })}`);
        return tok.access_token ? facebookMe(tok.access_token) : null;
      },
    },
    google: {
      cookie: 'bh_google',
      ready: Boolean(gg.clientId && gg.clientSecret && db),
      authorizeUrl: (state) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: gg.clientId, redirect_uri: callbackUrl('google'), state, scope: 'openid email profile', response_type: 'code', prompt: 'select_account' })}`,
      async profile(code) {
        const tok = await fetchJson(gg.fetchImpl, 'https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: gg.clientId, client_secret: gg.clientSecret, redirect_uri: callbackUrl('google'), code, grant_type: 'authorization_code' }).toString(),
        });
        if (!tok.access_token) return null;
        const me = await fetchJson(gg.fetchImpl, 'https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } });
        return { name: me.name, email: me.email_verified === true ? me.email : '' };
      },
    },
  };

  router.get('/auth/providers', (_req, res) => res.json({
    ...Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, p.ready])),
    // Public by design: the browser's Facebook SDK needs it to check "already approved this app?".
    ...(PROVIDERS.facebook.ready && { facebookAppId: fb.appId }),
  }));

  // The customer for a provider's { name, email }: matched by email, or a new customer account.
  // Returns a reason string instead when there is no email or the email belongs to shop staff.
  const socialUser = async (me) => {
    let email = typeof me.email === 'string' ? me.email.trim().toLowerCase() : '';
    if (!email && /^\d{1,30}$/.test(String(me.facebookId ?? ''))) email = noEmailAddress(me.facebookId);
    if (!email) return 'no-email';
    let user = store.users.find((u) => u.email === email);
    if (user && user.role !== 'customer') return 'staff'; // shop staff log in with their password
    if (!user) {
      const fullName = String(me.name ?? '').trim().slice(0, 100) || (realEmail(email) ? email.split('@')[0] : 'Facebook buyer');
      const base = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20) || 'buyer';
      let username;
      do username = `${base}_${randomInt(1000, 10000)}`; while (store.users.some((u) => u.username === username));
      // No password: this account logs in with Facebook or Google (or sets one later through Forgot password).
      const fields = { username, email, fullName, passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 10) };
      user = await insertUser(db, fields);
      store.users.push(user);
    }
    return user;
  };

  // Automatic sign-in for returning customers: the site's Facebook SDK found this browser's Facebook
  // user has already approved the app and hands over its access token. The token is only trusted after
  // Facebook confirms (debug_token) that it is valid and was issued to this app, not to some other one.
  router.post('/auth/facebook/token', async (req, res) => {
    if (!PROVIDERS.facebook.ready) throw new AppError(404, 'NOT_FOUND', 'This login is not set up.');
    const accessToken = req.body?.accessToken;
    if (typeof accessToken !== 'string' || !/^[\w-]{20,1024}$/.test(accessToken)) throw new AppError(400, 'VALIDATION_ERROR', 'Facebook did not send a login.');
    let user;
    try {
      const check = await fetchJson(fb.fetchImpl, `${graph}/debug_token?${new URLSearchParams({ input_token: accessToken, access_token: `${fb.appId}|${fb.appSecret}` })}`);
      if (check.data?.is_valid !== true || String(check.data.app_id) !== String(fb.appId)) throw new AppError(401, 'INVALID_TOKEN', 'That Facebook login is not valid.');
      user = await socialUser(await facebookMe(accessToken));
    } catch (err) {
      if (err instanceof AppError) throw err;
      console.error(`[facebook] automatic login failed: ${err.message}`);
      throw new AppError(502, 'FACEBOOK_UNAVAILABLE', 'Facebook did not answer. Please try again.');
    }
    if (user === 'no-email') throw new AppError(401, 'NO_EMAIL', 'Your Facebook account has no confirmed email address.');
    if (user === 'staff') throw new AppError(403, 'STAFF', 'Shop staff log in with their username and password.');
    await startSession(res, user);
    res.json({ user: publicUser(user), token: sign(user), redirectTo: REDIRECT_BY_ROLE.customer });
  });

  for (const [name, p] of Object.entries(PROVIDERS)) {
    router.get(`/auth/${name}`, (req, res) => {
      if (!p.ready) throw new AppError(404, 'NOT_FOUND', 'This login is not set up.');
      const state = randomBytes(16).toString('hex');
      res.cookie(p.cookie, JSON.stringify({ state, next: safeNext(req.query.next) }), { ...COOKIE, maxAge: 10 * 60_000 });
      res.redirect(p.authorizeUrl(state));
    });

    router.get(`/auth/${name}/callback`, async (req, res) => {
      const back = (reason) => res.redirect(`${config.appUrl}/login?${name}=${reason}`);
      let saved = null;
      try { saved = JSON.parse(decodeURIComponent(req.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${p.cookie}=([^;]+)`))?.[1] ?? '')); } catch { /* no or broken cookie */ }
      res.clearCookie(p.cookie, COOKIE);
      // The state ties this answer to the browser that started the login (stops forged logins).
      if (!p.ready || !saved?.state || req.query.state !== saved.state) return back('expired');
      if (req.query.error || typeof req.query.code !== 'string') return back('cancelled');
      try {
        const me = await p.profile(req.query.code);
        if (!me) return back('failed');
        const user = await socialUser(me);
        if (typeof user === 'string') return back(user);
        await startSession(res, user);
        res.redirect(`${config.appUrl}/login/${name}?next=${encodeURIComponent(saved.next)}`);
      } catch (err) {
        console.error(`[${name}] login failed: ${err.message}`);
        back('failed');
      }
    });
  }

  return router;
}

import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asCustomer, asAdmin, createTestDb, makeApp, makePgApp, login } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const HOME = { label: 'Home', fullName: 'Demo Customer', phone: '0917 123 4567', line1: '12 Sampaguita St, Brgy. Uno', city: 'Quezon City', province: 'Metro Manila', postalCode: '1100' };

async function setup() {
  const ctx = await makeApp();
  return { ...ctx, token: await asCustomer(ctx.app) };
}
const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('bh_refresh='))?.split(';')[0];

describe('profile', () => {
  it('shows the profile, with no phone yet', async () => {
    const { app, token } = await setup();
    const res = await request(app).get('/api/account/profile').set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ username: 'demo_customer', email: 'customer@bettahub.test', fullName: 'Demo Customer', phone: null });
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('updates name and phone, normalising the phone; email and role are not editable', async () => {
    const { app, token } = await setup();
    const res = await request(app).patch('/api/account/profile').set(auth(token))
      .send({ fullName: '  Demo C. Customer ', phone: '0917 123-4567', email: 'x@x.ph', role: 'admin' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ fullName: 'Demo C. Customer', phone: '09171234567', email: 'customer@bettahub.test', role: 'customer' });
    const me = await request(app).get('/api/auth/me').set(auth(token));
    expect(me.body.user).toMatchObject({ fullName: 'Demo C. Customer', phone: '09171234567' });
  });

  it('clears the phone with an empty value and rejects a bad one', async () => {
    const { app, token } = await setup();
    await request(app).patch('/api/account/profile').set(auth(token)).send({ phone: '09171234567' });
    expect((await request(app).patch('/api/account/profile').set(auth(token)).send({ phone: '' })).body.user.phone).toBeNull();
    const bad = await request(app).patch('/api/account/profile').set(auth(token)).send({ fullName: '', phone: '12345' });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(['fullName', 'phone']);
  });

  it('needs a login', async () => {
    const { app } = await setup();
    expect((await request(app).get('/api/account/profile')).status).toBe(401);
  });
});

describe('change password', () => {
  const change = (app, token, body) => request(app).post('/api/auth/password/change').set(auth(token)).send(body);

  it('needs the current password', async () => {
    const { app, token } = await setup();
    const res = await change(app, token, { currentPassword: 'wrong-one', newPassword: 'brand-new-pass' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('currentPassword');
  });

  it('changes it: the new password logs in, the old one does not', async () => {
    const { app, token } = await setup();
    expect((await change(app, token, { currentPassword: 'Customer123!', newPassword: 'brand-new-pass' })).status).toBe(204);
    expect(await login(app, 'demo_customer', 'brand-new-pass')).toEqual(expect.any(String));
    expect((await request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'Customer123!' })).status).toBe(401);
  });

  it('rejects a short new password', async () => {
    const { app, token } = await setup();
    const res = await change(app, token, { currentPassword: 'Customer123!', newPassword: 'short' });
    expect(res.body.error.fields).toHaveProperty('newPassword');
  });
});

describe('saved addresses', () => {
  const add = (app, token, body = HOME) => request(app).post('/api/account/addresses').set(auth(token)).send(body);
  const list = async (app, token) => (await request(app).get('/api/account/addresses').set(auth(token))).body.items;

  it('starts empty; the first address becomes the default', async () => {
    const { app, token } = await setup();
    expect(await list(app, token)).toEqual([]);
    const res = await add(app, token);
    expect(res.status).toBe(201);
    expect(res.body.address).toMatchObject({ label: 'Home', phone: '09171234567', isDefault: true });
    expect((await add(app, token, { ...HOME, label: 'Office' })).body.address.isDefault).toBe(false);
  });

  it('moves the default and promotes another when the default is deleted', async () => {
    const { app, token } = await setup();
    const home = (await add(app, token)).body.address;
    const office = (await add(app, token, { ...HOME, label: 'Office' })).body.address;
    const res = await request(app).patch(`/api/account/addresses/${office.id}`).set(auth(token)).send({ isDefault: true });
    expect(res.body.address.isDefault).toBe(true);
    expect((await list(app, token)).map((a) => [a.label, a.isDefault])).toEqual([['Home', false], ['Office', true]]);
    expect((await request(app).delete(`/api/account/addresses/${office.id}`).set(auth(token))).status).toBe(204);
    expect(await list(app, token)).toEqual([expect.objectContaining({ id: home.id, isDefault: true })]);
  });

  it('edits an address and validates it', async () => {
    const { app, token } = await setup();
    const home = (await add(app, token)).body.address;
    const ok = await request(app).patch(`/api/account/addresses/${home.id}`).set(auth(token)).send({ city: 'Pasig' });
    expect(ok.body.address).toMatchObject({ city: 'Pasig', label: 'Home' });
    const bad = await add(app, token, { ...HOME, postalCode: '11', label: '' });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(['label', 'postalCode']);
  });

  it('keeps at most 5', async () => {
    const { app, token } = await setup();
    for (let i = 0; i < 5; i++) expect((await add(app, token, { ...HOME, label: `A${i}` })).status).toBe(201);
    const sixth = await add(app, token, { ...HOME, label: 'A5' });
    expect(sixth.status).toBe(409);
    expect(sixth.body.error.code).toBe('ADDRESS_LIMIT');
  });

  it('hides one customer’s addresses from another account', async () => {
    const { app, token } = await setup();
    const home = (await add(app, token)).body.address;
    const admin = await asAdmin(app);
    expect(await list(app, admin)).toEqual([]);
    expect((await request(app).patch(`/api/account/addresses/${home.id}`).set(auth(admin)).send({ city: 'X' })).status).toBe(404);
    expect((await request(app).delete(`/api/account/addresses/${home.id}`).set(auth(admin))).status).toBe(404);
  });
});

describe('profile and addresses on Postgres', () => {
  it('keeps profile changes and addresses after a restart', async () => {
    const db = await createTestDb();
    const first = await makePgApp(db);
    const token = await asCustomer(first.app);
    await request(first.app).patch('/api/account/profile').set(auth(token)).send({ phone: '09171234567' });
    await request(first.app).post('/api/account/addresses').set(auth(token)).send(HOME);

    const second = await makePgApp(db);
    const t2 = await asCustomer(second.app);
    expect((await request(second.app).get('/api/account/profile').set(auth(t2))).body.user.phone).toBe('09171234567');
    expect((await request(second.app).get('/api/account/addresses').set(auth(t2))).body.items).toEqual([expect.objectContaining({ label: 'Home', isDefault: true })]);
  });

  it('ends other sessions on a password change but keeps this one', async () => {
    const db = await createTestDb();
    const { app } = await makePgApp(db);
    const login1 = await request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'Customer123!' });
    const login2 = await request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'Customer123!' });
    const res = await request(app).post('/api/auth/password/change').set(auth(login1.body.token)).set('Cookie', cookieOf(login1))
      .send({ currentPassword: 'Customer123!', newPassword: 'brand-new-pass' });
    expect(res.status).toBe(204);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', cookieOf(login1))).status).toBe(200);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', cookieOf(login2))).status).toBe(401);
    // and the new hash is saved
    const again = await makePgApp(db);
    expect((await request(again.app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'brand-new-pass' })).status).toBe(200);
  });
});

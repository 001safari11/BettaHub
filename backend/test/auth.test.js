import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp } from './helpers.js';

const signupBody = { fullName: 'Ana Reyes', username: 'Ana_R', email: 'Ana@Mail.com', password: 'longenough1' };

describe('auth', () => {
  it('logs a customer in by username and points to the customer dashboard', async () => {
    const { app } = await makeApp();
    const res = await request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'Customer123!' });
    expect(res.status).toBe(200);
    expect(res.body.redirectTo).toBe('/account');
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('logs an admin in by email in any case and points to the admin dashboard', async () => {
    const { app } = await makeApp();
    const res = await request(app).post('/api/auth/login').send({ identifier: 'ADMIN@bettahub.test', password: 'Admin123!' });
    expect(res.body.redirectTo).toBe('/admin');
  });

  it('gives the same error for a wrong password and an unknown user', async () => {
    const { app } = await makeApp();
    const a = await request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'wrong-password' });
    const b = await request(app).post('/api/auth/login').send({ identifier: 'nobody', password: 'wrong-password' });
    expect(a.status).toBe(401);
    expect(b.body).toEqual(a.body);
  });

  it('signs up a customer, lowercases identifiers and ignores a sent role', async () => {
    const { app } = await makeApp();
    const res = await request(app).post('/api/auth/signup').send({ ...signupBody, role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: 'ana@mail.com', username: 'ana_r', role: 'customer' });
    const login = await request(app).post('/api/auth/login').send({ identifier: 'ana@mail.com', password: 'longenough1' });
    expect(login.status).toBe(200);
  });

  it('rejects duplicate email or username in another case', async () => {
    const { app } = await makeApp();
    await request(app).post('/api/auth/signup').send(signupBody);
    const dupEmail = await request(app).post('/api/auth/signup').send({ ...signupBody, username: 'other', email: 'ANA@mail.com' });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.code).toBe('EMAIL_TAKEN');
    const dupUser = await request(app).post('/api/auth/signup').send({ ...signupBody, email: 'x@mail.com', username: 'ANA_r' });
    expect(dupUser.body.error.code).toBe('USERNAME_TAKEN');
  });

  it('returns field errors for bad signup input', async () => {
    const { app } = await makeApp();
    const res = await request(app).post('/api/auth/signup').send({ fullName: '', username: 'a b', email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['email', 'fullName', 'password', 'username']);
  });

  it('returns the current user for a valid token and 401 without one', async () => {
    const { app } = await makeApp();
    const { body } = await request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'Customer123!' });
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${body.token}`);
    expect(me.body.user.username).toBe('demo_customer');
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  it('lets only the owner read their orders', async () => {
    const { app } = await makeApp();
    const { body } = await request(app).post('/api/auth/login').send({ identifier: 'demo_admin', password: 'Admin123!' });
    const res = await request(app).get('/api/account/orders').set('Authorization', `Bearer ${body.token}`);
    expect(res.body.items).toHaveLength(0);
    const cust = await request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'Customer123!' });
    const mine = await request(app).get('/api/account/orders').set('Authorization', `Bearer ${cust.body.token}`);
    expect(mine.body.items.map((o) => o.number)).toEqual(['BH-1002', 'BH-1001']);
  });

  it('blocks customers from admin routes', async () => {
    const { app } = await makeApp();
    const { body } = await request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'Customer123!' });
    const res = await request(app).get('/api/admin/summary').set('Authorization', `Bearer ${body.token}`);
    expect(res.status).toBe(403);
  });

  it('gives admins a dashboard summary', async () => {
    const { app } = await makeApp();
    const { body } = await request(app).post('/api/auth/login').send({ identifier: 'demo_admin', password: 'Admin123!' });
    const res = await request(app).get('/api/admin/summary').set('Authorization', `Bearer ${body.token}`);
    expect(res.body).toMatchObject({ totalCustomers: 1, totalProducts: 17, totalOrders: 2, totalSales: 2240 });
    expect(res.body.lowStock.map((p) => p.sku)).toEqual(['BH-F-008', 'BH-F-007', 'BH-P-002', 'BH-F-002', 'BH-P-001', 'BH-F-005']);
  });
});

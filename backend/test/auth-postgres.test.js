import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createTestDb, makePgApp } from './helpers.js';
import { insertUser } from '../src/db/users.js';

const signupBody = { fullName: 'Ana Reyes', username: 'ana_r', email: 'ana@mail.com', password: 'longenough1' };

describe('auth on Postgres', () => {
  let db;
  beforeEach(async () => { db = await createTestDb(); });

  it('seeds the demo users into an empty database so they can log in', async () => {
    const { app } = await makePgApp(db);
    const res = await request(app).post('/api/auth/login').send({ identifier: 'demo_admin', password: 'Admin123!' });
    expect(res.status).toBe(200);
    expect((await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n).toBe(2);
  });

  it('keeps a signed-up account after a restart', async () => {
    const first = await makePgApp(db);
    const res = await request(first.app).post('/api/auth/signup').send({ ...signupBody, role: 'admin' });
    expect(res.status).toBe(201);
    const { rows: [row] } = await db.query('SELECT id, role FROM users WHERE username = $1', ['ana_r']);
    expect(row).toEqual({ id: res.body.user.id, role: 'customer' });

    const second = await makePgApp(db); // fresh in-memory store, same database
    const login = await request(second.app).post('/api/auth/login').send({ identifier: 'ana@mail.com', password: 'longenough1' });
    expect(login.status).toBe(200);
    expect(login.body.user.id).toBe(res.body.user.id);
  });

  it('gives one 201 and one 409 when two apps sign up the same email at once', async () => {
    // Two server instances: each one's cache misses the other's insert, so the unique constraint decides.
    const [a, b] = await Promise.all([makePgApp(db), makePgApp(db)]);
    const results = await Promise.all([
      request(a.app).post('/api/auth/signup').send(signupBody),
      request(b.app).post('/api/auth/signup').send({ ...signupBody, username: 'ana_other' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe('EMAIL_TAKEN');
  });

  it('creates an admin only through insertUser with an explicit role (the create-admin path)', async () => {
    const admin = await insertUser(db, { username: 'shop_admin', email: 'boss@shop.ph', fullName: 'Boss', passwordHash: await bcrypt.hash('longenough1', 4), role: 'admin' });
    expect(admin.role).toBe('admin');
    await expect(insertUser(db, { username: 'other', email: 'boss@shop.ph', fullName: 'X', passwordHash: 'h', role: 'admin' }))
      .rejects.toMatchObject({ status: 409, code: 'EMAIL_TAKEN' });
    const { app } = await makePgApp(db);
    const res = await request(app).post('/api/auth/login').send({ identifier: 'shop_admin', password: 'longenough1' });
    expect(res.body.redirectTo).toBe('/admin');
  });

  it('maps a duplicate username from the database to USERNAME_TAKEN', async () => {
    const [a, b] = await Promise.all([makePgApp(db), makePgApp(db)]);
    await request(a.app).post('/api/auth/signup').send(signupBody);
    const res = await request(b.app).post('/api/auth/signup').send({ ...signupBody, email: 'other@mail.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('USERNAME_TAKEN');
  });
});

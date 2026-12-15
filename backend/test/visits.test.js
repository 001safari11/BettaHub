import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, makeApp } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const visit = (app, body, token) => {
  const r = request(app).post('/api/visit').send(body);
  return token ? r.set(auth(token)) : r;
};

describe('visitors', () => {
  it('counts guests and customers, shows who is online, and when each customer was last seen', async () => {
    const { app } = await makeApp();
    const customer = await asCustomer(app), admin = await asAdmin(app);
    expect((await visit(app, { visitorId: 'guest-0001', path: '/' })).status).toBe(204);
    await visit(app, { visitorId: 'guest-0001', path: '/shop' });
    await visit(app, { visitorId: 'guest-0001', path: '/shop', beat: true }); // a check-in, not a new page view
    await visit(app, { visitorId: 'cust-00001', path: '/shop/mascot-betta' }, customer);
    await visit(app, { visitorId: 'owner-0001', path: '/' }, admin); // the shop itself is not counted

    const v = (await request(app).get('/api/admin/visitors').set(auth(admin))).body;
    expect(v.today).toMatchObject({ visitors: 2, views: 3, customers: 1 });
    expect(v.days).toHaveLength(14);
    expect(v.online.map((o) => [o.name, o.path])).toEqual(expect.arrayContaining([[null, '/shop'], ['Demo Customer', '/shop/mascot-betta']]));
    expect(v.online).toHaveLength(2);

    const [first] = (await request(app).get('/api/admin/customers').set(auth(admin))).body.items;
    expect(first).toMatchObject({ fullName: 'Demo Customer', online: true });
    expect(Date.now() - Date.parse(first.lastSeenAt)).toBeLessThan(5000);

    expect((await request(app).get('/api/admin/visitors').set(auth(customer))).status).toBe(403);
    expect((await visit(app, { visitorId: 'x', path: '/' })).status).toBe(400);
  });
});

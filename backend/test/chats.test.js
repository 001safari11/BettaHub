import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, makeApp } from './helpers.js';
import { open, seal, sealBytes, openBytes } from '../src/crypto/sealed.js';
import { dropOldChatFiles } from '../src/routes/chats.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const tick = () => new Promise((r) => setTimeout(r, 0));
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(40)]);

async function setup() {
  const sent = [];
  const ctx = await makeApp({ mailer: { mode: 'test', sendEmail: async (m) => { sent.push(m); } } });
  return { ...ctx, sent, customer: await asCustomer(ctx.app), admin: await asAdmin(ctx.app) };
}

describe('sealing', () => {
  it('round-trips text and bytes, and leaves old plain text alone', () => {
    const s = seal('GCash 1234567890123');
    expect(s).toMatch(/^enc1:/);
    expect(s).not.toContain('1234567890123');
    expect(open(s)).toBe('GCash 1234567890123');
    expect(open('plain old reference')).toBe('plain old reference');
    expect(open(null)).toBe(null);
    expect(openBytes(sealBytes(PNG)).equals(PNG)).toBe(true);
  });
});

describe('customer and shop chat', () => {
  it('lets a customer and the shop talk, with read marks and one email each way', async () => {
    const { app, sent, customer, admin, store, db } = await setup();
    expect((await request(app).post('/api/account/chat').set(auth(customer)).send({ text: 'Is the blue halfmoon still there?' })).status).toBe(201);
    await request(app).post('/api/account/chat').set(auth(customer)).send({ text: 'I can pay today.' });
    await tick();
    const shopMails = sent.filter((m) => m.subject.includes('New chat message'));
    expect(shopMails).toHaveLength(1); // the second message waits behind the first unread one
    expect(shopMails[0].text).not.toContain('halfmoon'); // never the words

    const list = (await request(app).get('/api/admin/chats').set(auth(admin))).body.items;
    expect(list[0]).toMatchObject({ name: 'Demo Customer', unread: 2, last: { text: 'I can pay today.' } });
    const userId = list[0].userId;
    expect((await request(app).get(`/api/admin/chats/${userId}`).set(auth(admin))).body.items).toHaveLength(2);
    expect((await request(app).get('/api/admin/chats').set(auth(admin))).body.items[0].unread).toBe(0);

    await request(app).post(`/api/admin/chats/${userId}`).set(auth(admin)).send({ text: 'Yes, still here!' });
    await tick();
    const reply = sent.find((m) => m.subject === 'BettaHub replied to your message');
    expect(reply.to).toBe('customer@bettahub.test');
    expect(reply.text).not.toContain('still here');

    const mine = (await request(app).get('/api/account/chat').set(auth(customer))).body;
    expect(mine.items.map((m) => [m.sender, m.text])).toEqual([['customer', 'Is the blue halfmoon still there?'], ['customer', 'I can pay today.'], ['shop', 'Yes, still here!']]);
    expect(mine.items.slice(0, 2).every((m) => m.read)).toBe(true);
    expect(store.chats.at(-1).readAt).toBeTruthy(); // opening the chat marked the shop's reply read
    if (db) { // TEST_DB=pglite: what is on disk is ciphertext
      const { rows } = await db.query('SELECT body FROM chat_messages');
      expect(rows.every((r) => r.body.startsWith('enc1:') && !r.body.includes('halfmoon'))).toBe(true);
    }
  });

  it('sends photos and videos that only the two sides can open', async () => {
    const { app, customer, admin } = await setup();
    const photo = (await request(app).post('/api/account/chat/files').set(auth(customer)).set('Content-Type', 'image/png').send(PNG)).body.message;
    expect(photo.file.type).toBe('image/png');
    const video = (await request(app).post('/api/account/chat/files').set(auth(customer)).set('Content-Type', 'video/mp4').send(MP4)).body.message;
    expect(video.file.type).toBe('video/mp4');

    const got = await request(app).get(photo.file.url).set(auth(customer)).buffer(true);
    expect(got.status).toBe(200);
    expect(Buffer.from(got.body).equals(PNG)).toBe(true);
    expect((await request(app).get(video.file.url).set(auth(admin))).status).toBe(200);
    expect((await request(app).get(photo.file.url)).status).toBe(401);

    const bad = await request(app).post('/api/account/chat/files').set(auth(customer)).set('Content-Type', 'application/pdf').send(Buffer.from('%PDF-1.4 hello there'));
    expect(bad.body.error.code).toBe('BAD_FILE');
    const big = await request(app).post('/api/account/chat/files').set(auth(customer)).set('Content-Type', 'image/png').send(Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]));
    expect(big.status).toBe(413);
  });

  it('keeps chats apart: another customer cannot open your files', async () => {
    const { app, customer, store } = await setup();
    const photo = (await request(app).post('/api/account/chat/files').set(auth(customer)).set('Content-Type', 'image/png').send(PNG)).body.message;
    store.chats.at(-1).userId = 'someone-else';
    expect((await request(app).get(photo.file.url).set(auth(customer))).status).toBe(404);
  });

  it('deletes files after 90 days and marks them expired', async () => {
    const { app, customer, store } = await setup();
    await request(app).post('/api/account/chat/files').set(auth(customer)).set('Content-Type', 'image/png').send(PNG);
    const { createWrites } = await import('../src/db/writes.js');
    expect(await dropOldChatFiles(store, createWrites(null), Date.now() + 91 * 864e5)).toBeGreaterThanOrEqual(1); // files from other tests share the in-memory map
    const [m] = (await request(app).get('/api/account/chat').set(auth(customer))).body.items;
    expect(m.file).toEqual({ expired: true, type: 'image/png' });
  });
});

describe('chat backup', () => {
  it('downloads every conversation as one readable file, photos included, for the shop only', async () => {
    const { app, customer, admin } = await setup();
    await request(app).post('/api/account/chat').set(auth(customer)).send({ text: 'Hi <b>shop</b>' });
    await request(app).post('/api/account/chat/files').set(auth(customer)).set('Content-Type', 'image/png').send(PNG);
    expect((await request(app).get('/api/admin/chats/backup').set(auth(customer))).status).toBe(403);
    const res = await request(app).get('/api/admin/chats/backup').set(auth(admin));
    expect(res.headers['content-disposition']).toMatch(/chats-backup-\d{4}-\d{2}-\d{2}\.html/);
    expect(res.text).toContain('Demo Customer');
    expect(res.text).toContain('Hi &lt;b&gt;shop&lt;/b&gt;');
    expect(res.text).toContain(`data:image/png;base64,${PNG.toString('base64')}`);
  });
});

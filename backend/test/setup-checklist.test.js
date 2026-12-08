import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, makeApp } from './helpers.js';
import { placeholderDetails, setupChecklist } from '../src/routes/account.js';

const keys = (items) => items.map((i) => i.key);
const REAL = {
  name: 'BettaHub', placeholder: false, email: 'shop@bettahub.ph', phone: '+63 917 482 3915', address: '45 Mabini St, Quezon City',
  social: [{ label: 'Facebook', url: 'https://www.facebook.com/share/1AGbT8W4EF/' }, { label: 'Instagram', url: 'https://www.instagram.com/bettahub.ph' }],
  payment: { cod: true, gcashName: 'Maria Santos', gcashNumber: '09174823915', banks: [{ bankName: 'BPI', accountName: 'Maria Santos', accountNumber: '1234-5678-90' }] },
};

describe('admin setup checklist', () => {
  it('lists what a fresh demo shop still needs, on the overview', async () => {
    const { app } = await makeApp();
    const res = await request(app).get('/api/admin/summary').set('Authorization', `Bearer ${await asAdmin(app)}`);
    // Demo data: placeholder details, products without photos, demo payments, demo email.
    expect(keys(res.body.setup)).toEqual(['store', 'photos', 'payments', 'mail']);
    expect(res.body.setup.find((i) => i.key === 'photos')).toMatchObject({ to: '/admin/products' });
  });

  it('asks for products before photos on an empty live shop', async () => {
    const { store } = await makeApp();
    store.products = [];
    expect(setupChecklist(store, { payments: 'live', mail: 'brevo' })).toEqual([
      expect.objectContaining({ key: 'store' }),
      expect.objectContaining({ key: 'products', to: '/admin/products/new' }),
    ]);
  });

  it('is empty once everything is set up, and flags Xendit test mode', async () => {
    const { store } = await makeApp();
    store.storeInfo = { ...REAL };
    for (const p of store.products) store.productPhotos.set(p.id, [{ slot: 0, contentType: 'image/jpeg', data: Buffer.alloc(1), at: new Date().toISOString() }]);
    expect(setupChecklist(store, { payments: 'live', mail: 'brevo' })).toEqual([]);
    expect(setupChecklist(store, { payments: 'test', mail: 'brevo' })[0].text).toMatch(/test mode/);
  });

  it('flags starter or test values left in after the Store page was saved', async () => {
    const { store } = await makeApp();
    store.storeInfo = {
      ...store.storeInfo, // mock starter email, phone, address and social links
      placeholder: false,
      payment: { gcashName: 'Test Shop', gcashNumber: '09170000000', banks: [{ bankName: 'BPI', accountName: 'Test Shop', accountNumber: '0000-1111' }] },
    };
    expect(placeholderDetails(store.storeInfo)).toEqual(['email', 'phone', 'address', 'GCash', 'bank account', 'Instagram link', 'TikTok link']);
    const item = setupChecklist(store, { payments: 'live', mail: 'brevo' }).find((i) => i.key === 'store');
    expect(item).toMatchObject({ to: '/admin/store' });
    expect(item.text).toMatch(/email, phone, address, GCash, bank account/);
    expect(placeholderDetails(REAL)).toEqual([]);
  });

  it('asks for a way to pay while online payment is off, until one is set', async () => {
    const { store } = await makeApp();
    const has = () => setupChecklist(store, { payments: 'unavailable', mail: 'brevo' }).some((i) => i.key === 'pay-choices');
    expect(has()).toBe(true);
    store.storeInfo = { ...store.storeInfo, payment: { cod: true } };
    expect(has()).toBe(false);
    store.storeInfo = { ...store.storeInfo, payment: {} };
    store.storeImages = new Map([['qr0', { label: 'QR Ph' }]]);
    expect(has()).toBe(false);
  });
});

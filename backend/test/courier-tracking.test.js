import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createCourierTracking, syncCourierScans } from '../src/tracking/courierTracking.js';
import { asCustomer, makeApp } from './helpers.js';

const json = (body) => ({ status: 200, json: async () => body });

// A TrackingMore account that already has JT1 (J&T) and has never seen LBC2.
function fakeTrackingMore() {
  const calls = [];
  const fetch = vi.fn(async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes('/trackings/get')) {
      return json({ meta: { code: 200 }, data: [{ tracking_number: 'JT1', origin_info: { trackinfo: [
        { checkpoint_date: '2026-12-08T09:00:00', tracking_detail: 'Picked up', location: 'Quezon City', checkpoint_delivery_status: 'transit' },
        { checkpoint_date: '2026-12-09T14:30:00', tracking_detail: 'Arrived at hub', location: 'Mandaue City', checkpoint_delivery_status: 'transit' },
      ] } }] });
    }
    return json({ meta: { code: url.includes('BAD') ? 4110 : 200 } });
  });
  return { fetch, calls };
}

const order = (number, status, trackingNumber, shippingMethodId) => ({ id: number, number, status, trackingNumber, shippingMethodId, statusHistory: [] });

describe('automatic courier tracking', () => {
  it('is off without an API key', () => {
    expect(createCourierTracking({ apiKey: '' })).toBeNull();
  });

  it('fetches J&T/LBC scans for parcels on their way and registers ones TrackingMore has not seen', async () => {
    const tm = fakeTrackingMore();
    const tracking = createCourierTracking({ apiKey: 'k', fetch: tm.fetch });
    const store = {
      shippingMethods: [{ id: 'ship-jnt', provider: 'J&T Express' }, { id: 'ship-lbc', provider: 'LBC' }, { id: 'ship-lalamove', provider: 'Lalamove' }],
      orders: [
        order('A', 'shipped', 'JT1', 'ship-jnt'),
        order('B', 'out_for_delivery', 'LBC2', 'ship-lbc'),
        order('C', 'delivered', 'JT9', 'ship-jnt'), // done: left alone
        order('D', 'shipped', 'https://share.lalamove.com/x', 'ship-lalamove'), // has its own live map
        order('E', 'shipped', 'BAD', 'ship-lbc'), // a typo must not stop the others
      ],
    };

    expect(await syncCourierScans(store, tracking)).toBe(1);
    const get = tm.calls.find((c) => c.url.includes('/trackings/get'));
    expect(get.url).toContain('tracking_numbers=JT1,LBC2,BAD');
    expect(get.init.headers['Tracking-Api-Key']).toBe('k');
    expect(store.orders[0].courierScans.map((s) => s.place)).toEqual(['Mandaue City', 'Quezon City']); // newest first
    const created = tm.calls.filter((c) => c.url.endsWith('/trackings/create')).map((c) => JSON.parse(c.init.body));
    expect(created).toEqual([{ tracking_number: 'LBC2', courier_code: 'lbcexpress' }, { tracking_number: 'BAD', courier_code: 'lbcexpress' }]);
  });

  it("shows the courier's scans on the buyer's order", async () => {
    const { app, store } = await makeApp();
    const customer = await asCustomer(app);
    const o = store.orders.find((x) => x.number === 'BH-1002');
    o.courierScans = [{ at: '2026-12-09T14:30:00', place: 'Mandaue City', detail: 'Arrived at hub', status: 'transit' }];
    const res = await request(app).get('/api/account/orders/BH-1002').set({ Authorization: `Bearer ${customer}` });
    expect(res.body.order.courierScans).toEqual(o.courierScans);
  });
});

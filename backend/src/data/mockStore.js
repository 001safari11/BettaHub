import fs from 'node:fs';
import path from 'node:path';

const FILES = {
  categories: 'categories.json',
  products: 'products.json',
  reviews: 'reviews.json',
  testimonials: 'testimonials.json',
  shippingMethods: 'shipping-methods.json',
  promoCodes: 'promo-codes.json',
  faqs: 'faqs.json',
  storeInfo: 'store-info.json',
  users: 'users.json',
  orders: 'orders.json',
  appointments: 'appointments.json',
  appointmentSettings: 'appointment-settings.json',
  payments: 'payments.json',
  refundRequests: 'refund-requests.json',
};

/**
 * Loads the JSON files in `mock/` into a fresh in-memory store.
 * Each call returns independent copies, so writes never touch the files
 * and never leak between app instances.
 */
export function createMockStore(dir) {
  // productPhotos: product id → its filled photo slots, sorted: [{ slot (0–3), contentType, data (Buffer), at }].
  // A product with no photos has no entry.
  const store = { fishAlerts: [], visits: new Map(), chats: [], contactMessages: [], ratings: [], stockMovements: [], addresses: [], productPhotos: new Map(), storeImages: new Map() };
  for (const [key, file] of Object.entries(FILES)) {
    // Strip a UTF-8 byte-order mark: Windows editors often add one.
    let text = fs.readFileSync(path.join(dir, file), 'utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    store[key] = JSON.parse(text);
  }
  // The starter FAQ answers are samples until an admin edits them.
  store.faqs = store.faqs.map((f) => ({ ...f, sample: f.sample ?? true }));
  return store;
}

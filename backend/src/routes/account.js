import { Router } from 'express';
import { requireAuth, requireRole } from './auth.js';

const LOW_STOCK = 3;

// Saving the Store page clears the placeholder flag even if a starter or test value was left in, so look at the values too.
const isTest = (s) => /\b(test|placeholder|sample)\b/i.test(s ?? '');
const isDummyNumber = (s) => /0{7,}$/.test(String(s ?? '').replace(/\D/g, '')); // +63 900 000 0000, 09170000000
const isSiteHome = (url) => { try { return new URL(url).pathname.replace(/\/+$/, '') === ''; } catch { return false; } };

/** Names of the shop details that still hold starter or test values, e.g. ['email', 'GCash']. */
export function placeholderDetails(info = {}) {
  const pm = info.payment ?? {};
  return [
    /\.(example|test)$/i.test(info.email ?? '') && 'email',
    isDummyNumber(info.phone) && 'phone',
    isTest(info.address) && 'address',
    (isTest(pm.gcashName) || isDummyNumber(pm.gcashNumber)) && 'GCash',
    [...(pm.banks ?? []), { accountName: pm.bankAccountName }].some((b) => isTest(b.accountName) || isTest(b.bankName)) && 'bank account',
    ...(info.social ?? []).filter((s) => isSiteHome(s.url)).map((s) => `${s.label} link`),
  ].filter(Boolean);
}

/**
 * What is still missing before the shop is ready for customers, worst first. Each item names the admin page
 * that fixes it; nothing listed means the shop is fully set up.
 */
export function setupChecklist(store, { payments = 'demo', mail = 'demo' } = {}) {
  const active = store.products.filter((p) => p.status === 'active');
  const withoutPhoto = active.filter((p) => !store.productPhotos.has(p.id)).length;
  const items = [];
  const fake = placeholderDetails(store.storeInfo);
  if (store.storeInfo?.placeholder) items.push({ key: 'store', text: 'Your contact details are still placeholders.', to: '/admin/store' });
  else if (fake.length) items.push({ key: 'store', text: `Still placeholders: ${fake.join(', ')}. Buyers would see or pay to these.`, to: '/admin/store' });
  if (!active.length) items.push({ key: 'products', text: 'No products are on sale yet.', to: '/admin/products/new' });
  else if (withoutPhoto) items.push({ key: 'photos', text: `${withoutPhoto} of ${active.length} products on sale have no photo.`, to: '/admin/products' });
  if (payments === 'unavailable') items.push({ key: 'payments', text: 'Online payment is off (Xendit is not set up), so buyers pay by GCash, bank, QR or cash on delivery. To turn it on later, XENDIT_SECRET_KEY in Render must start with xnd_development_.', to: null });
  else if (payments === 'demo') items.push({ key: 'payments', text: 'Payments are simulated: no Xendit key is set.', to: null });
  else if (payments === 'test') items.push({ key: 'payments', text: 'Xendit is in test mode: customers cannot pay real money yet.', to: null });
  const pm = store.storeInfo?.payment ?? {};
  const qrs = [...(store.storeImages?.keys() ?? [])].some((k) => k.startsWith('qr'));
  // Until online payment takes real money, buyers can only pay the ways set in Store & payments.
  if (['unavailable', 'test'].includes(payments) && !(pm.gcashNumber || pm.banks?.length || pm.bankAccountNumber || pm.cod || qrs)) {
    items.push({ key: 'pay-choices', text: 'Buyers have no way to pay you yet: add GCash, a bank account, a QR code or cash on delivery.', to: '/admin/store' });
  }
  if (mail !== 'brevo') items.push({ key: 'mail', text: 'Email is off: no password reset or order emails are sent (set BREVO_API_KEY).', to: null });
  return items;
}

export function accountRouter(store, config, services) {
  const router = Router();

  router.get('/admin/summary', requireAuth(config), requireRole('admin'), (_req, res) => {
    const active = store.products.filter((p) => p.status === 'active');
    res.json({
      totalCustomers: store.users.filter((u) => u.role === 'customer').length,
      totalProducts: active.length,
      totalOrders: store.orders.length,
      totalSales: store.orders.filter((o) => o.paymentStatus === 'paid').reduce((s, o) => s + o.total, 0),
      pendingPayments: store.orders.filter((o) => o.paymentStatus === 'unpaid' && o.status !== 'cancelled').length,
      pendingAppointments: store.appointments.filter((a) => a.status === 'pending').length,
      openRefunds: store.refundRequests.filter((r) => r.status === 'pending' || r.status === 'approved').length,
      newMessages: store.contactMessages.filter((m) => m.status === 'new').length,
      unreadChats: new Set(store.chats.filter((m) => m.sender === 'customer' && !m.readAt).map((m) => m.userId)).size,
      // Orders that wait on the shop: a payment to check, or paid / COD and ready to pack.
      ordersToDo: store.orders.filter((o) => o.status === 'processing' || (o.status === 'pending' && o.paymentReference)).length,
      lowStock: active
        .filter((p) => p.stock <= LOW_STOCK)
        .sort((a, b) => a.stock - b.stock || a.lot - b.lot)
        .map(({ id, sku, name, stock }) => ({ id, sku, name, stock })),
      recentOrders: [...store.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5)
        .map(({ id, number, status, paymentStatus, total, createdAt }) => ({ id, number, status, paymentStatus, total, createdAt })),
      setup: setupChecklist(store, services),
    });
  });

  return router;
}

import { Router } from 'express';
import { requireAuth, requireRole } from './auth.js';

const LOW_STOCK = 3;

/**
 * What is still missing before the shop is ready for customers, worst first. Each item names the admin page
 * that fixes it; nothing listed means the shop is fully set up.
 */
export function setupChecklist(store, { payments = 'demo', mail = 'demo' } = {}) {
  const active = store.products.filter((p) => p.status === 'active');
  const withoutPhoto = active.filter((p) => !store.productPhotos.has(p.id)).length;
  const items = [];
  if (store.storeInfo?.placeholder) items.push({ key: 'store', text: 'Your contact details are still placeholders.', to: '/admin/store' });
  if (!active.length) items.push({ key: 'products', text: 'No products are on sale yet.', to: '/admin/products/new' });
  else if (withoutPhoto) items.push({ key: 'photos', text: `${withoutPhoto} of ${active.length} products on sale have no photo.`, to: '/admin/products' });
  if (payments === 'unavailable') items.push({ key: 'payments', text: 'Online payment is off: XENDIT_SECRET_KEY in Render is not a Xendit secret key (it should start with xnd_development_).', to: null });
  else if (payments === 'demo') items.push({ key: 'payments', text: 'Payments are simulated: no Xendit key is set.', to: null });
  else if (payments === 'test') items.push({ key: 'payments', text: 'Xendit is in test mode: customers cannot pay real money yet.', to: null });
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

import { Router } from 'express';
import { requireAuth, requireRole } from './auth.js';

const LOW_STOCK = 3;

export function accountRouter(store, config) {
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
    });
  });

  return router;
}

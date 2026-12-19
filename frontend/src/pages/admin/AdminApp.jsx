import { Route, Routes } from 'react-router-dom';
import { AdminLayout } from '../../components/admin.jsx';
import AdminOverview from './AdminOverview.jsx';
import AdminOrders from './AdminOrders.jsx';
import AdminOrderDetail from './AdminOrderDetail.jsx';
import AdminSales from './AdminSales.jsx';
import AdminProducts from './AdminProducts.jsx';
import AdminProductForm from './AdminProductForm.jsx';
import { AdminCustomers, AdminPayments } from './AdminPeople.jsx';
import AdminAppointments from './AdminAppointments.jsx';
import AdminScheduleSettings from './AdminScheduleSettings.jsx';
import AdminShipping from './AdminShipping.jsx';
import AdminStore from './AdminStore.jsx';
import AdminPromoCodes from './AdminPromoCodes.jsx';
import { AdminMessages, AdminRatings, AdminRefunds, AdminReviews } from './AdminService.jsx';

/**
 * Every admin page, in its own download: App loads this file only when someone opens /admin,
 * so customers never download the admin pages.
 */
export default function AdminApp() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<AdminOverview />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="orders/:number" element={<AdminOrderDetail />} />
        <Route path="sales" element={<AdminSales />} />
        <Route path="products" element={<AdminProducts />} />
        <Route path="products/new" element={<AdminProductForm />} />
        <Route path="products/:id" element={<AdminProductForm />} />
        <Route path="appointments" element={<AdminAppointments />} />
        <Route path="appointments/settings" element={<AdminScheduleSettings />} />
        <Route path="shipping" element={<AdminShipping />} />
        <Route path="store" element={<AdminStore />} />
        <Route path="promo-codes" element={<AdminPromoCodes />} />
        <Route path="refunds" element={<AdminRefunds />} />
        <Route path="reviews" element={<AdminReviews />} />
        <Route path="ratings" element={<AdminRatings />} />
        <Route path="messages" element={<AdminMessages />} />
        <Route path="customers" element={<AdminCustomers />} />
        <Route path="payments" element={<AdminPayments />} />
      </Route>
    </Routes>
  );
}

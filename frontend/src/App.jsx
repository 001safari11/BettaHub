import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import Layout from './components/Layout.jsx';
import RequireRole from './components/RequireRole.jsx';
import HomePage from './pages/HomePage.jsx';
import ShopPage from './pages/ShopPage.jsx';
import ProductPage from './pages/ProductPage.jsx';
import CartPage from './pages/CartPage.jsx';
import CheckoutPage from './pages/CheckoutPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import { AdminLayout } from './components/admin.jsx';
import AdminOverview from './pages/admin/AdminOverview.jsx';
import AdminOrders from './pages/admin/AdminOrders.jsx';
import AdminOrderDetail from './pages/admin/AdminOrderDetail.jsx';
import AdminProducts from './pages/admin/AdminProducts.jsx';
import AdminProductForm from './pages/admin/AdminProductForm.jsx';
import { AdminCustomers, AdminPayments } from './pages/admin/AdminPeople.jsx';
import AdminAppointments from './pages/admin/AdminAppointments.jsx';
import AdminScheduleSettings from './pages/admin/AdminScheduleSettings.jsx';
import AdminShipping from './pages/admin/AdminShipping.jsx';
import AdminStore from './pages/admin/AdminStore.jsx';
import AdminPromoCodes from './pages/admin/AdminPromoCodes.jsx';
import AppointmentsPage from './pages/AppointmentsPage.jsx';
import { AdminMessages, AdminRefunds, AdminReviews } from './pages/admin/AdminService.jsx';
import OrderPage from './pages/OrderPage.jsx';
import DemoPayPage from './pages/DemoPayPage.jsx';
import { ForgotPasswordPage, LoginPage, SignupPage } from './pages/AuthPages.jsx';
import { AboutPage, ContactPage, NotFoundPage, PolicyPage } from './pages/InfoPages.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="shop" element={<ShopPage />} />
              <Route path="shop/:slug" element={<ProductPage />} />
              <Route path="cart" element={<CartPage />} />
              <Route path="checkout" element={<CheckoutPage />} />
              <Route path="login" element={<LoginPage />} />
              <Route path="signup" element={<SignupPage />} />
              <Route path="forgot-password" element={<ForgotPasswordPage />} />
              <Route path="about" element={<AboutPage />} />
              <Route path="contact" element={<ContactPage />} />
              <Route path="appointments" element={<AppointmentsPage />} />
              <Route path="policies/:slug" element={<PolicyPage />} />
              <Route path="account" element={<RequireRole role="customer"><AccountPage /></RequireRole>} />
              <Route path="account/orders/:number" element={<RequireRole role="customer"><OrderPage /></RequireRole>} />
              <Route path="pay/demo/:sessionId" element={<RequireRole role="customer"><DemoPayPage /></RequireRole>} />
              <Route path="admin" element={<RequireRole role="admin"><AdminLayout /></RequireRole>}>
                <Route index element={<AdminOverview />} />
                <Route path="orders" element={<AdminOrders />} />
                <Route path="orders/:number" element={<AdminOrderDetail />} />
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
                <Route path="messages" element={<AdminMessages />} />
                <Route path="customers" element={<AdminCustomers />} />
                <Route path="payments" element={<AdminPayments />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

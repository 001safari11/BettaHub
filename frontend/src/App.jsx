import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import Layout from './components/Layout.jsx';
import RequireRole from './components/RequireRole.jsx';
import HomePage from './pages/HomePage.jsx';
import ShopPage from './pages/ShopPage.jsx';
import ProductPage from './pages/ProductPage.jsx';
import CartPage from './pages/CartPage.jsx';
import { LoadingBlock } from './components/ui.jsx';
import { ForgotPasswordPage, LoginPage, SignupPage, SocialDonePage } from './pages/AuthPages.jsx';
import { AboutPage, ContactPage, NotFoundPage, PolicyPage } from './pages/InfoPages.jsx';

// Pages most visitors never open download only when opened, keeping the first load small.
const CheckoutPage = lazy(() => import('./pages/CheckoutPage.jsx'));
const AccountPage = lazy(() => import('./pages/AccountPage.jsx'));
const MessagesPage = lazy(() => import('./pages/MessagesPage.jsx'));
const AppointmentsPage = lazy(() => import('./pages/AppointmentsPage.jsx'));
const OrderPage = lazy(() => import('./pages/OrderPage.jsx'));
const DemoPayPage = lazy(() => import('./pages/DemoPayPage.jsx'));
const RidePage = lazy(() => import('./pages/RidePage.jsx'));
const Page = ({ children }) => <Suspense fallback={<LoadingBlock />}>{children}</Suspense>;

const AdminApp = lazy(() => import('./pages/admin/AdminApp.jsx')); // customers never download the admin pages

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
              <Route path="checkout" element={<Page><CheckoutPage /></Page>} />
              <Route path="login" element={<LoginPage />} />
              <Route path="login/facebook" element={<SocialDonePage provider="facebook" />} />
              <Route path="login/google" element={<SocialDonePage provider="google" />} />
              <Route path="signup" element={<SignupPage />} />
              <Route path="forgot-password" element={<ForgotPasswordPage />} />
              <Route path="about" element={<AboutPage />} />
              <Route path="contact" element={<ContactPage />} />
              <Route path="appointments" element={<Page><AppointmentsPage /></Page>} />
              <Route path="policies/:slug" element={<PolicyPage />} />
              <Route path="account" element={<RequireRole role="customer"><Page><AccountPage /></Page></RequireRole>} />
              <Route path="account/messages" element={<RequireRole role="customer"><Page><MessagesPage /></Page></RequireRole>} />
              <Route path="account/orders/:number" element={<RequireRole role="customer"><Page><OrderPage /></Page></RequireRole>} />
              <Route path="ride/:token" element={<Page><RidePage /></Page>} />
              <Route path="pay/demo/:sessionId" element={<RequireRole role="customer"><Page><DemoPayPage /></Page></RequireRole>} />
              <Route path="admin/*" element={<RequireRole role="admin"><Suspense fallback={<LoadingBlock label="Loading admin" />}><AdminApp /></Suspense></RequireRole>} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

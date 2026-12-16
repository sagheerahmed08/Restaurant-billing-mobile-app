
import React, { useEffect } from 'react';
import { BrowserRouter, HashRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { UtensilsCrossed } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Toaster } from '@/components/ui/toaster';
import Dashboard from '@/components/Dashboard';
import Menu from '@/components/Menu';
import Tables from '@/components/Tables';
import TableOrder from '@/components/TableOrder';
import Settings from '@/components/Settings';
import RestaurantSettings from '@/components/settings/RestaurantSettings';
import AppearanceSettings from '@/components/settings/AppearanceSettings';
import PaymentMethodSettings from '@/components/settings/PaymentMethodSettings';
import StaffSettings from '@/components/settings/StaffSettings';
import PrinterSettings from '@/components/settings/PrinterSettings';
import Layout from '@/components/Layout';
import Customers from '@/components/Customers';
import CustomerDetail from '@/components/CustomerDetail';
import OrderDetail from '@/components/OrderDetail';
import Reports from '@/components/Reports';
import Takeaway from '@/components/Takeaway';
import TakeawayOrder from '@/components/TakeawayOrder';
import Orders from '@/components/Orders';
import Login from '@/components/Login';
import AccessRestricted from '@/components/shared/AccessRestricted';
import AndroidBackHandler from '@/components/shared/AndroidBackHandler';
import { capabilityForPath } from '@/lib/permissions';
import { ShopSettingsProvider, useShopSettings } from '@/contexts/ShopSettingsContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';

// The Android WebView has no server to fall back to index.html, so routes live in the hash there.
const isNative = Capacitor.isNativePlatform();
const Router = isNative ? HashRouter : BrowserRouter;
// Web is served under the Vite base path on GitHub Pages, so BrowserRouter needs
// that as its basename or none of the routes match the deployed URL.
const routerProps = isNative ? {} : { basename: import.meta.env.BASE_URL };

const ThemeWrapper = ({ children }) => {
  const { settings } = useShopSettings();

  useEffect(() => {
    const root = window.document.documentElement;
    if (settings.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.darkMode]);

  return <>{children}</>;
};

// The login wall only engages once supabase_auth_migration.sql has created the
// staff table. Before that RLS is still open and the app runs anonymously, so
// gating here would lock the user out of a database that never asked for auth.
const RequireStaff = ({ children }) => {
  const { loading, authRequired, session } = useAuth();
  const baseUrl = import.meta.env.BASE_URL || './';

  if (loading) {
    return (
      <div
        className="relative min-h-screen overflow-hidden flex flex-col items-center justify-center bg-[#0C101B] text-[#F8F5F0]"
        aria-busy="true"
        aria-label="Loading Digibill"
      >
        <img
          src={`${baseUrl}login-bg-poster.jpg`}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="relative z-10 flex flex-col items-center gap-4"
        >
          <motion.div
            animate={{ scale: [1, 1.06, 1], opacity: [0.9, 1, 0.9] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            className="w-16 h-16 rounded-2xl flex items-center justify-center border border-[#FFF4E5]/20 bg-[#FFF4E5]/10 backdrop-blur-md text-[#F5A65B] shadow-[0_12px_32px_-8px_rgba(0,0,0,0.6)]"
          >
            <UtensilsCrossed className="w-7 h-7" strokeWidth={1.9} />
          </motion.div>
          <div className="w-24 h-1 rounded-full bg-white/15 overflow-hidden">
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: '200%' }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              className="h-full w-1/2 rounded-full bg-[#F5A65B]"
            />
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      {authRequired && !session ? (
        <motion.div
          key="auth-login"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
        >
          <Login />
        </motion.div>
      ) : (
        <motion.div
          key="auth-app"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/*
  Refuses a route the signed-in role may not open, rather than rendering the
  page and hoping every control inside it remembered to check. Typing the URL
  is as much a way in as tapping a nav item, so the guard sits on the route.

  Without auth configured there is no role to test, and the app runs open --
  the Users & Staff screen already says so.
*/
const RequireCapability = ({ children }) => {
  const { pathname } = useLocation();
  const { can, authRequired, role } = useAuth();
  const capability = capabilityForPath(pathname);
  if (!authRequired || !role || !capability || can(capability)) return children;
  return <AccessRestricted />;
};

// AuthProvider sits above ShopSettingsProvider so that settings can refetch
// once a session exists. Under the locked-down RLS the first anonymous read
// returns nothing, and without the refetch the app would keep showing default
// shop details until a manual reload.
function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Router {...routerProps}>
      <AuthProvider>
        <ShopSettingsProvider>
          <ThemeWrapper>
          <RequireStaff>
          <AndroidBackHandler />
          <Layout>
            <RequireCapability>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/tables" element={<Tables />} />
              <Route path="/tables/:tableId" element={<TableOrder />} />
              <Route path="/menu" element={<Menu />} />
              <Route path="/takeaway" element={<Takeaway />} />
              <Route path="/takeaway/new" element={<TakeawayOrder />} />
              <Route path="/orders" element={<Orders />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/settings/restaurant" element={<RestaurantSettings />} />
              <Route path="/settings/appearance" element={<AppearanceSettings />} />
              <Route path="/settings/payments" element={<PaymentMethodSettings />} />
              <Route path="/settings/staff" element={<StaffSettings />} />
              <Route path="/settings/printer" element={<PrinterSettings />} />
              <Route path="/customers" element={<Customers />} />
              <Route path="/customers/:customerId" element={<CustomerDetail />} />
              <Route path="/orders/invoice/:invoiceNumber" element={<OrderDetail />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </RequireCapability>
          </Layout>
          </RequireStaff>
          <Toaster />
          </ThemeWrapper>
        </ShopSettingsProvider>
      </AuthProvider>
      </Router>
    </MotionConfig>
  );
}

export default App;

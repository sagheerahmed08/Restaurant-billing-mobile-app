
import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, HashRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { UtensilsCrossed } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { queryClient } from '@/lib/queryClient';
import { Toaster } from '@/components/ui/toaster';
import Layout from '@/components/Layout';
import Login from '@/components/Login';
import AccessRestricted from '@/components/shared/AccessRestricted';
import AndroidBackHandler from '@/components/shared/AndroidBackHandler';
import { capabilityForPath } from '@/lib/permissions';
import { ShopSettingsProvider, useShopSettings } from '@/contexts/ShopSettingsContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';

const Dashboard = lazy(() => import('@/components/Dashboard'));
const Menu = lazy(() => import('@/components/Menu'));
const Tables = lazy(() => import('@/components/Tables'));
const TableOrder = lazy(() => import('@/components/TableOrder'));
const Settings = lazy(() => import('@/components/Settings'));
const RestaurantSettings = lazy(() => import('@/components/settings/RestaurantSettings'));
const AppearanceSettings = lazy(() => import('@/components/settings/AppearanceSettings'));
const PaymentMethodSettings = lazy(() => import('@/components/settings/PaymentMethodSettings'));
const StaffSettings = lazy(() => import('@/components/settings/StaffSettings'));
const PrinterSettings = lazy(() => import('@/components/settings/PrinterSettings'));
const Customers = lazy(() => import('@/components/Customers'));
const CustomerDetail = lazy(() => import('@/components/CustomerDetail'));
const OrderDetail = lazy(() => import('@/components/OrderDetail'));
const Reports = lazy(() => import('@/components/Reports'));
const Takeaway = lazy(() => import('@/components/Takeaway'));
const TakeawayOrder = lazy(() => import('@/components/TakeawayOrder'));
const Orders = lazy(() => import('@/components/Orders'));

const RouteSkeleton = () => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading screen">
    <div className="h-9 w-44 rounded-xl bg-muted animate-pulse" />
    <div className="grid grid-cols-2 gap-3">
      <div className="h-28 rounded-2xl bg-muted animate-pulse" />
      <div className="h-28 rounded-2xl bg-muted animate-pulse" />
    </div>
    <div className="h-44 rounded-2xl bg-muted animate-pulse" />
  </div>
);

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
    <QueryClientProvider client={queryClient}>
    <MotionConfig reducedMotion="user">
      <Router {...routerProps}>
      <AuthProvider>
        <ShopSettingsProvider>
          <ThemeWrapper>
          <RequireStaff>
          <AndroidBackHandler />
          <Layout>
            <RequireCapability>
            <Suspense fallback={<RouteSkeleton />}>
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
            </Suspense>
            </RequireCapability>
          </Layout>
          </RequireStaff>
          <Toaster />
          </ThemeWrapper>
        </ShopSettingsProvider>
      </AuthProvider>
      </Router>
    </MotionConfig>
    </QueryClientProvider>
  );
}

export default App;

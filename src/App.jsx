
import React, { useEffect } from 'react';
import { BrowserRouter, HashRouter, Routes, Route, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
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
// Web is served under /bill.v4/ on GitHub Pages, so BrowserRouter needs that as its basename
// or none of the routes match the deployed URL and the app renders blank.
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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
      </div>
    );
  }

  if (authRequired && !session) return <Login />;

  return children;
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
            </Routes>
            </RequireCapability>
          </Layout>
          </RequireStaff>
          <Toaster />
          </ThemeWrapper>
        </ShopSettingsProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;

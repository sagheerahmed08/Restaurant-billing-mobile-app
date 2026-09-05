
import React, { useEffect } from 'react';
import { BrowserRouter, HashRouter, Routes, Route } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Toaster } from '@/components/ui/toaster';
import Dashboard from '@/components/Dashboard';
import Menu from '@/components/Menu';
import Tables from '@/components/Tables';
import TableOrder from '@/components/TableOrder';
import Settings from '@/components/Settings';
import Layout from '@/components/Layout';
import Customers from '@/components/Customers';
import CustomerDetail from '@/components/CustomerDetail';
import OrderDetail from '@/components/OrderDetail';
import Reports from '@/components/Reports';
import Takeaway from '@/components/Takeaway';
import TakeawayOrder from '@/components/TakeawayOrder';
import Orders from '@/components/Orders';
import { ShopSettingsProvider, useShopSettings } from '@/contexts/ShopSettingsContext';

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

function App() {
  return (
    <ShopSettingsProvider>
      <ThemeWrapper>
        <Router {...routerProps}>
          <Layout>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/tables" element={<Tables />} />
              <Route path="/tables/:tableId" element={<TableOrder />} />
              <Route path="/menu" element={<Menu />} />
              <Route path="/takeaway" element={<Takeaway />} />
              <Route path="/takeaway/new" element={<TakeawayOrder />} />
              <Route path="/orders" element={<Orders />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/customers" element={<Customers />} />
              <Route path="/customers/:customerId" element={<CustomerDetail />} />
              <Route path="/orders/invoice/:invoiceNumber" element={<OrderDetail />} />
              <Route path="/reports" element={<Reports />} />
            </Routes>
          </Layout>
          <Toaster />
        </Router>
      </ThemeWrapper>
    </ShopSettingsProvider>
  );
}

export default App;

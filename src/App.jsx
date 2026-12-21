import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, HashRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { AnimatePresence, LazyMotion, MotionConfig, m } from 'motion/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { UtensilsCrossed, AlertTriangle, RefreshCw, LogOut } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { queryClient } from '@/lib/queryClient';
import { Toaster } from '@/components/ui/toaster';
import { Button } from '@/components/ui/button';
import Layout from '@/components/Layout';
import Login from '@/components/Login';
import ResetPassword from '@/components/auth/ResetPassword';
import PinLockScreen from '@/components/auth/PinLockScreen';
import AccessRestricted from '@/components/shared/AccessRestricted';
import AndroidBackHandler from '@/components/shared/AndroidBackHandler';
import SplashIntro from '@/components/shared/SplashIntro';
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
const AccountSettings = lazy(() => import('@/components/settings/AccountSettings'));
const AuditLogs = lazy(() => import('@/components/settings/AuditLogs'));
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

const isNative = Capacitor.isNativePlatform();
const Router = isNative ? HashRouter : BrowserRouter;
const routerFuture = { v7_startTransition: true, v7_relativeSplatPath: true };
const routerProps = isNative
  ? { future: routerFuture }
  : { basename: import.meta.env.BASE_URL, future: routerFuture };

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

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <FullscreenNotice
          title="Something went wrong"
          description="An unexpected error interrupted this screen. Reload to continue safely."
          actions={(
            <>
              <Button onClick={() => window.location.reload()} className="w-full h-11 rounded-xl bg-[#F5A65B] text-[#0C101B] font-semibold">
                <RefreshCw className="w-4 h-4 mr-2" />
                Reload app
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  this.setState({ error: null });
                  window.location.assign(import.meta.env.BASE_URL || './');
                }}
                className="w-full h-11 rounded-xl border-white/20 text-[#F8F5F0]"
              >
                Back to Dashboard
              </Button>
            </>
          )}
        />
      );
    }
    return this.props.children;
  }
}

const FullscreenNotice = ({ title, description, actions }) => (
  <div className="min-h-screen flex items-center justify-center px-5 bg-[#0C101B] text-[#F8F5F0]">
    <div className="w-full max-w-sm rounded-3xl p-6 border border-[#FFF4E5]/20 bg-[#141A29] text-center space-y-4 shadow-2xl">
      <div className="w-12 h-12 rounded-2xl bg-[#F5A65B]/15 text-[#F5A65B] flex items-center justify-center mx-auto">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="text-sm text-[#F8F5F0]/80">{description}</p>
      <div className="flex flex-col gap-2 pt-1">{actions}</div>
    </div>
  </div>
);

const RequireStaff = ({ children }) => {
  const {
    loading,
    session,
    staffError,
    isActiveStaff,
    mustChangePassword,
    posLocked,
    retryStaffLoad,
    signOut,
  } = useAuth();
  const baseUrl = import.meta.env.BASE_URL || './';

  if (loading) {
    const splashLandscape = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px), (orientation: landscape)')?.matches;
    const splashPoster = `${baseUrl}login-bg-${splashLandscape ? 'landscape' : 'portrait'}-poster.jpg`;
    return (
      <div
        className="relative min-h-screen overflow-hidden flex flex-col items-center justify-center bg-[#0C101B] text-[#F8F5F0]"
        aria-busy="true"
        aria-label="Loading Digitize"
      >
        <img
          src={splashPoster}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <m.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="relative z-10 flex flex-col items-center gap-4"
        >
          <m.div
            animate={{ scale: [1, 1.06, 1], opacity: [0.9, 1, 0.9] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            className="w-16 h-16 rounded-2xl flex items-center justify-center border border-[#FFF4E5]/20 bg-[#FFF4E5]/10 backdrop-blur-md text-[#F5A65B] shadow-[0_12px_32px_-8px_rgba(0,0,0,0.6)]"
          >
            <UtensilsCrossed className="w-7 h-7" strokeWidth={1.9} />
          </m.div>
          <div className="w-24 h-1 rounded-full bg-white/15 overflow-hidden">
            <m.div
              initial={{ x: '-100%' }}
              animate={{ x: '200%' }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              className="h-full w-1/2 rounded-full bg-[#F5A65B]"
            />
          </div>
        </m.div>
      </div>
    );
  }

  if (!session) {
    return (
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key="auth-login"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
        >
          <Login />
        </m.div>
      </AnimatePresence>
    );
  }

  if (staffError) {
    return (
      <FullscreenNotice
        title="Can't reach the server"
        description="We couldn't verify your staff account right now. Check your connection and try again."
        actions={(
          <>
            <Button onClick={retryStaffLoad} className="w-full h-11 rounded-xl bg-[#F5A65B] text-[#0C101B] font-semibold">
              <RefreshCw className="w-4 h-4 mr-2" />
              Retry
            </Button>
            <Button variant="outline" onClick={signOut} className="w-full h-11 rounded-xl border-white/20 text-[#F8F5F0]">
              <LogOut className="w-4 h-4 mr-2" />
              Sign out
            </Button>
          </>
        )}
      />
    );
  }

  if (!isActiveStaff) {
    return (
      <FullscreenNotice
        title="Your account isn't active"
        description="Your account isn't active — contact the owner to activate your staff access."
        actions={(
          <Button onClick={signOut} className="w-full h-11 rounded-xl bg-[#F5A65B] text-[#0C101B] font-semibold">
            <LogOut className="w-4 h-4 mr-2" />
            Sign out
          </Button>
        )}
      />
    );
  }

  if (mustChangePassword) {
    return <ResetPassword />;
  }

  if (posLocked) {
    return <PinLockScreen />;
  }

  return (
    <m.div
      key="auth-app"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
    >
      {children}
    </m.div>
  );
};

const RequireCapability = ({ children }) => {
  const { pathname } = useLocation();
  const { can, role } = useAuth();
  const capability = capabilityForPath(pathname);
  if (!role) return <AccessRestricted />;
  if (!capability || can(capability)) return children;
  return <AccessRestricted />;
};

const loadMotionFeatures = () => import('@/lib/motionFeatures').then((mod) => mod.default);

function App() {
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
    <LazyMotion features={loadMotionFeatures} strict>
    <MotionConfig reducedMotion="user">
      <Router {...routerProps}>
      <AuthProvider>
        <ShopSettingsProvider>
          <ThemeWrapper>
          <SplashIntro />
          <AndroidBackHandler />
          <RequireStaff>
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
                    <Route path="/settings/account" element={<AccountSettings />} />
                    <Route path="/settings/audit" element={<AuditLogs />} />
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
    </LazyMotion>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}

export default App;

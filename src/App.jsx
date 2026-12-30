import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BrowserRouter, HashRouter, Navigate, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { AlertTriangle, RefreshCw, LogOut } from 'lucide-react';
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
import ScrollToTop, { resetViewportScroll } from '@/components/shared/ScrollToTop';
import AppLoadingScreen from '@/components/shared/AppLoadingScreen';
import { capabilityForPath } from '@/lib/permissions';
import { getDefaultPagePath, readLocalDefaultPage } from '@/lib/defaultPage';
import { ShopSettingsProvider, useShopSettings } from '@/contexts/ShopSettingsContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';

const loadDashboard = () => import('@/components/Dashboard');
const loadMenu = () => import('@/components/Menu');
const loadDineIn = () => import('@/components/DineIn');
const loadDineInOrder = () => import('@/components/DineInOrder');
const loadSettings = () => import('@/components/Settings');
const loadReports = () => import('@/components/Reports');
const loadTakeaway = () => import('@/components/Takeaway');
const loadTakeawayOrder = () => import('@/components/TakeawayOrder');
const loadOrders = () => import('@/components/Orders');

const Dashboard = lazy(loadDashboard);
const Menu = lazy(loadMenu);
const DineIn = lazy(loadDineIn);
const DineInOrder = lazy(loadDineInOrder);
const Settings = lazy(loadSettings);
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
const Reports = lazy(loadReports);
const Takeaway = lazy(loadTakeaway);
const TakeawayOrder = lazy(loadTakeawayOrder);
const Orders = lazy(loadOrders);

const prefetchInitialRoute = (pathname) => {
  if (pathname.startsWith('/dine-in/new')) return loadDineInOrder();
  if (pathname.startsWith('/dine-in') || pathname.startsWith('/tables')) return loadDineIn();
  if (pathname.startsWith('/takeaway/new')) return loadTakeawayOrder();
  if (pathname.startsWith('/takeaway')) return loadTakeaway();
  if (pathname.startsWith('/menu')) return loadMenu();
  if (pathname.startsWith('/orders')) return loadOrders();
  if (pathname.startsWith('/reports')) return loadReports();
  if (pathname.startsWith('/settings')) return loadSettings();
  return loadDashboard();
};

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
  <div className="fixed inset-0 z-50 flex items-center justify-center px-5 bg-black/45 backdrop-blur-md text-foreground">
    <div className="w-full max-w-sm rounded-3xl p-6 border border-border/80 bg-popover/85 backdrop-blur-2xl glass-sheen text-center space-y-4 shadow-2xl">
      <div className="w-12 h-12 rounded-2xl bg-[#F5A65B]/15 text-[#F5A65B] flex items-center justify-center mx-auto">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{description}</p>
      <div className="flex flex-col gap-2 pt-1">{actions}</div>
    </div>
  </div>
);

const RequireStaff = ({ children }) => {
  const {
    loading,
    authProgress,
    session,
    staffError,
    isActiveStaff,
    mustChangePassword,
    posLocked,
    retryStaffLoad,
    signOut,
  } = useAuth();
  const [loaderDone, setLoaderDone] = useState(false);
  const canEnterApp = Boolean(
    !loading && loaderDone && session && !staffError && isActiveStaff && !mustChangePassword && !posLocked,
  );

  useEffect(() => {
    if (loading) {
      setLoaderDone(false);
    }
  }, [loading]);

  useLayoutEffect(() => {
    if (canEnterApp) {
      resetViewportScroll();
    }
  }, [canEnterApp]);

  if (loading || !loaderDone) {
    return (
      <AppLoadingScreen
        isLoading={loading}
        progressHint={authProgress}
        onReady={() => setLoaderDone(true)}
      />
    );
  }

  if (!session) {
    return (
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key="auth-login"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
        >
          <Login />
        </motion.div>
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
            <Button variant="outline" onClick={signOut} className="w-full h-11 rounded-xl">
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
          <Button onClick={signOut} variant="outline" className="w-full h-11 rounded-xl">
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

  return <>{children}</>;
};

const DefaultLandingRedirect = () => {
  const {
    loading,
    session,
    user,
    staffError,
    isActiveStaff,
    mustChangePassword,
    posLocked,
  } = useAuth();
  const { settings } = useShopSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const handledUserRef = useRef(null);

  const canEnter = Boolean(
    !loading && session && !staffError && isActiveStaff && !mustChangePassword && !posLocked,
  );

  useEffect(() => {
    if (!session) {
      handledUserRef.current = null;
    }
  }, [session]);

  useLayoutEffect(() => {
    if (!canEnter) return;
    const uid = user?.id || '__signed_in__';
    if (handledUserRef.current === uid) return;
    handledUserRef.current = uid;

    const preferred = user?.id ? readLocalDefaultPage(user.id) : settings.defaultPage;
    const targetPath = getDefaultPagePath(preferred);
    if (location.pathname === '/' && targetPath !== '/') {
      navigate(targetPath, { replace: true });
    }
  }, [canEnter, user?.id, settings.defaultPage, location.pathname, navigate]);

  return null;
};

const RequireCapability = ({ children }) => {
  const { pathname } = useLocation();
  const { can, role } = useAuth();
  const capability = capabilityForPath(pathname);
  if (!role) return <AccessRestricted />;
  if (!capability || can(capability)) return children;
  return <AccessRestricted />;
};

function App() {
  useEffect(() => {
    const rawPath = window.location.hash
      ? window.location.hash.replace(/^#/, '')
      : window.location.pathname.replace(import.meta.env.BASE_URL || '/', '/');
    prefetchInitialRoute(rawPath || '/').catch(() => {});
  }, []);

  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
    <MotionConfig reducedMotion="user">
      <Router {...routerProps}>
      <AuthProvider>
        <ShopSettingsProvider>
          <ThemeWrapper>
          <ScrollToTop />
          <AndroidBackHandler />
          <RequireStaff>
            <DefaultLandingRedirect />
            <Layout>
              <RequireCapability>
                <Suspense fallback={<RouteSkeleton />}>
                  <Routes>
                    <Route path="/" element={<Dashboard />} />
                    <Route path="/dine-in" element={<DineIn />} />
                    <Route path="/dine-in/new" element={<DineInOrder />} />
                    <Route path="/tables" element={<Navigate to="/dine-in" replace />} />
                    <Route path="/tables/*" element={<Navigate to="/dine-in" replace />} />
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
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}

export default App;

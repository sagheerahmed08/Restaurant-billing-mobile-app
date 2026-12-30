import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { LayoutDashboard, Utensils, UtensilsCrossed, CookingPot, Settings as SettingsIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { usePosRealtimeSync } from '@/hooks/usePosRealtimeSync';
import { prewarmBundledMedia } from '@/lib/appCache';

// `capability` omitted means every signed-in staff member gets the tab.
const NAV_ITEMS = [
  { path: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/dine-in', icon: Utensils, label: 'Dine In' },
  { path: '/takeaway', icon: CookingPot, label: 'Take Away' },
  { path: '/menu', icon: UtensilsCrossed, label: 'Menu', capability: 'menu.manage' },
  { path: '/settings', icon: SettingsIcon, label: 'Settings', capability: 'settings.access' },
];

const Layout = ({ children }) => {
  const location = useLocation();
  const { can, role } = useAuth();
  usePosRealtimeSync();

  // Warm 3D logos and banner media once after first interactive render so
  // login/settled screens and cache stats have bundled assets ready offline.
  useEffect(() => {
    let idleId = null;
    const timerId = setTimeout(() => {
      if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(() => {
          void prewarmBundledMedia().catch(() => {});
        }, { timeout: 2500 });
      } else {
        void prewarmBundledMedia().catch(() => {});
      }
    }, 1000);

    return () => {
      clearTimeout(timerId);
      if (idleId !== null && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
    };
  }, []);

  // A tab that leads straight to "Access Restricted" is worse than no tab, so
  // the row is built from what this role can actually open.
  const navItems = NAV_ITEMS.filter(
    (item) => !item.capability || (role && can(item.capability)),
  );

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    if (path === '/settings') return location.pathname.startsWith('/settings') || location.pathname.startsWith('/customers') || location.pathname.startsWith('/orders') || location.pathname.startsWith('/reports');
    if (path === '/dine-in') return location.pathname.startsWith('/dine-in');
    return location.pathname.startsWith(path);
  };

  // No gradient on this wrapper: the layered tints now live on <body>, so it
  // stays transparent and lets them show through the whole app.
  return (
    <div className="min-h-[100dvh] text-foreground md:pl-[calc(env(safe-area-inset-left)+6rem)] md:pr-[env(safe-area-inset-right)]">
      <main className="max-w-2xl md:max-w-5xl lg:max-w-6xl mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+92px)] md:pb-[calc(env(safe-area-inset-bottom)+2.5rem)] min-h-[100dvh] flex flex-col [&>*]:min-w-0 [&>*]:w-full">
        {children}
        <footer
          aria-label="App watermark"
          className="mt-auto pt-6 pb-2 text-center select-none pointer-events-none shrink-0"
        >
          <p className="text-[11px] font-medium tracking-[0.05em] text-muted-foreground/55">
            Powered by <span className="font-semibold text-foreground/55">Digitize</span>
          </p>
        </footer>
      </main>

      {/* Tablet, landscape phone & desktop side navigation rail */}
      <nav
        aria-label="Primary navigation"
        className="hidden md:flex fixed inset-y-0 left-0 z-40 items-center justify-center pl-[calc(env(safe-area-inset-left)+12px)] pr-2 py-2 sm:py-4 pointer-events-none"
      >
        <div className="glass-sheen pointer-events-auto w-[4.75rem] max-h-[calc(100dvh-1rem)] overflow-y-auto no-scrollbar bg-popover border border-border shadow-[0_12px_40px_-8px_hsl(220_40%_20%/0.25)] dark:shadow-[0_12px_40px_-8px_hsl(220_60%_2%/0.7)] rounded-[28px] py-2 [@media(max-height:500px)]:py-1.5 px-1.5 flex flex-col items-stretch gap-1 [@media(max-height:500px)]:gap-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className="press relative flex flex-col items-center justify-center gap-1 [@media(max-height:500px)]:gap-0.5 py-2.5 [@media(max-height:500px)]:py-1.5 px-1 rounded-2xl shrink-0"
                aria-label={item.label}
              >
                {active && (
                  <motion.div
                    layoutId="sideNavActive"
                    className="absolute inset-0.5 bg-primary/15 border border-primary/25 rounded-2xl shadow-[0_2px_10px_-2px_hsl(var(--primary)/0.45)]"
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  />
                )}
                <Icon className={`relative w-5 h-5 ${active ? 'text-primary' : 'text-muted-foreground'}`} strokeWidth={active ? 2.3 : 2} />
                <span className={`relative text-[10px] font-medium text-center leading-tight ${active ? 'text-primary' : 'text-muted-foreground'}`}>
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Mobile bottom floating navigation */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 flex justify-center pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(env(safe-area-inset-bottom)+12px)] pointer-events-none"
      >
        <div className="glass-sheen pointer-events-auto w-full max-w-md bg-popover border border-border shadow-[0_12px_40px_-8px_hsl(220_40%_20%/0.25)] dark:shadow-[0_12px_40px_-8px_hsl(220_60%_2%/0.7)] rounded-[28px] px-1.5 py-2 flex items-center justify-between">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className="press relative flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl"
                aria-label={item.label}
              >
                {active && (
                  <motion.div
                    layoutId="bottomNavActive"
                    className="absolute inset-x-1 inset-y-0.5 bg-primary/15 border border-primary/25 rounded-2xl shadow-[0_2px_10px_-2px_hsl(var(--primary)/0.45)]"
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  />
                )}
                <Icon className={`relative w-5 h-5 ${active ? 'text-primary' : 'text-muted-foreground'}`} strokeWidth={active ? 2.3 : 2} />
                <span className={`relative text-[10px] font-medium ${active ? 'text-primary' : 'text-muted-foreground'}`}>
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default Layout;

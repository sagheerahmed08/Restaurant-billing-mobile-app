import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { LayoutDashboard, LayoutGrid, UtensilsCrossed, CookingPot, Settings as SettingsIcon } from 'lucide-react';

const NAV_ITEMS = [
  { path: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/tables', icon: LayoutGrid, label: 'Tables' },
  { path: '/takeaway', icon: CookingPot, label: 'Take Away' },
  { path: '/menu', icon: UtensilsCrossed, label: 'Menu' },
  { path: '/settings', icon: SettingsIcon, label: 'Settings' },
];

const Layout = ({ children }) => {
  const location = useLocation();

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    if (path === '/settings') return location.pathname.startsWith('/settings') || location.pathname.startsWith('/customers') || location.pathname.startsWith('/orders') || location.pathname.startsWith('/reports');
    if (path === '/tables') return location.pathname.startsWith('/tables');
    return location.pathname.startsWith(path);
  };

  return (
    <div className="min-h-screen bg-background text-foreground dark:bg-gradient-to-b dark:from-background dark:to-background bg-gradient-to-b from-primary/[0.04] via-background to-background">
      {/*
        Bottom padding is the nav's own footprint plus a small gap, rather than
        a round pb-32 that left ~50px of dead space under the last card. The
        nav pill is 67px tall and sits 12px off the bottom, and its offset
        already includes the safe-area inset - so add the inset once here, not
        twice, or notched phones get a second gap they don't need.
      */}
      <main className="max-w-2xl mx-auto px-4 pt-6 pb-[calc(env(safe-area-inset-bottom)+92px)] min-h-screen">
        {children}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-40 flex justify-center px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pointer-events-none">
        <div className="pointer-events-auto w-full max-w-md bg-card/95 backdrop-blur-lg border border-border shadow-[0_8px_30px_rgba(0,0,0,0.12)] rounded-[28px] px-1.5 py-2 flex items-center justify-between">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className="relative flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl"
                aria-label={item.label}
              >
                {active && (
                  <motion.div
                    layoutId="bottomNavActive"
                    className="absolute inset-x-1 inset-y-0.5 bg-primary/10 rounded-2xl"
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

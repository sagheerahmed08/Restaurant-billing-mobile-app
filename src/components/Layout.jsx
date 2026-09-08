import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { LayoutDashboard, LayoutGrid, UtensilsCrossed, CookingPot, Settings as SettingsIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

// `capability` omitted means every signed-in staff member gets the tab.
const NAV_ITEMS = [
  { path: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/tables', icon: LayoutGrid, label: 'Tables' },
  { path: '/takeaway', icon: CookingPot, label: 'Take Away' },
  { path: '/menu', icon: UtensilsCrossed, label: 'Menu', capability: 'menu.manage' },
  { path: '/settings', icon: SettingsIcon, label: 'Settings', capability: 'settings.access' },
];

const Layout = ({ children }) => {
  const location = useLocation();
  const { can, authRequired, role } = useAuth();

  // A tab that leads straight to "Access Restricted" is worse than no tab, so
  // the row is built from what this role can actually open. With auth not yet
  // configured there is no role to test and everything shows, as before.
  const navItems = NAV_ITEMS.filter(
    (item) => !item.capability || !authRequired || !role || can(item.capability),
  );

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    if (path === '/settings') return location.pathname.startsWith('/settings') || location.pathname.startsWith('/customers') || location.pathname.startsWith('/orders') || location.pathname.startsWith('/reports');
    if (path === '/tables') return location.pathname.startsWith('/tables');
    return location.pathname.startsWith(path);
  };

  // No gradient on this wrapper: the layered tints now live on <body>, so it
  // stays transparent and lets them show through the whole app.
  return (
    <div className="min-h-screen text-foreground">
      {/*
        Bottom padding is the nav's own footprint plus a small gap, rather than
        a round pb-32 that left ~50px of dead space under the last card. The
        nav pill is 67px tall and sits 12px off the bottom, and its offset
        already includes the safe-area inset - so add the inset once here, not
        twice, or notched phones get a second gap they don't need.
      */}
      {/*
        A flex column, so a page can hand its empty state `grow` and have it
        fill the gap down to the nav instead of leaving a short card stranded
        at the top. Pages that don't opt in lay out exactly as before.

        The two [&>*] rules are what keep a page the width of the screen, and
        both are needed because being a flex item changes how a page root is
        sized in two separate ways:

        min-w-0 -- a flex item's min-width is auto, a content-based minimum, so
        one unbreakable string anywhere on the page (a menu item named without
        spaces, say) stops being a contained overflow and becomes the width of
        the page itself.

        w-full -- a page root written as `max-w-lg mx-auto` has auto margins in
        the cross axis, and those suppress align-self: stretch. The root then
        sizes to its content rather than to this container, which pushed the
        invoice screen's header controls off the right edge. An explicit width
        restores the stretch; max-w-* and mx-auto still centre the page on
        screens wide enough for the cap to bite.
      */}
      <main className="max-w-2xl mx-auto px-4 pt-6 pb-[calc(env(safe-area-inset-bottom)+92px)] min-h-screen flex flex-col [&>*]:min-w-0 [&>*]:w-full">
        {children}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-40 flex justify-center px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pointer-events-none">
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

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useMenu } from '@/hooks/useMenu';
import { useDashboardStats } from '@/hooks/useDashboardStats';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

import DashboardHeader from '@/components/dashboard/DashboardHeader';
import MetricsGrid from '@/components/dashboard/MetricsGrid';
import RevenueChartCard from '@/components/dashboard/RevenueChartCard';
import RecentTransactions from '@/components/dashboard/RecentTransactions';
import QuickActions from '@/components/dashboard/QuickActions';
import { Button } from '@/components/ui/button';

const Dashboard = () => {
  const navigate = useNavigate();
  const { menuItems, loading: menuLoading } = useMenu();
  const { settings } = useShopSettings();
  const {
    loading: statsLoading,
    error: statsError,
    todaysOrders,
    todaysRevenue,
    revenueChangePct,
    hourlyRevenue,
    openOrdersCount,
    openDineInCount,
    openTakeawayCount,
    fetchStats,
  } = useDashboardStats();

  const initialLoading = menuLoading || statsLoading;
  const unavailableCount = menuItems.filter((item) => !item.is_available).length;

  return (
    <div>
      <DashboardHeader />

      {initialLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading dashboard">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-[118px] rounded-[20px] bg-muted animate-pulse" />
            ))}
          </div>
          <div className="h-52 rounded-[22px] bg-muted animate-pulse" />
          <div className="h-44 rounded-[22px] bg-muted animate-pulse" />
        </div>
      ) : (
        <>
          {statsError && (
            <div className="mb-3 rounded-2xl bg-destructive/10 border border-destructive/30 px-4 py-3 flex items-center justify-between gap-3 text-sm text-destructive" role="alert">
              <span className="min-w-0 truncate">Couldn’t load today’s sales: {statsError}</span>
              <Button variant="outline" size="sm" onClick={fetchStats} className="shrink-0">
                Retry
              </Button>
            </div>
          )}
          <MetricsGrid
            currency={settings.currency}
            currencySymbol={settings.currency.symbol}
            todaysRevenue={todaysRevenue}
            revenueChangePct={revenueChangePct}
            menuItemsCount={menuItems.length}
            availableMenuItemsCount={menuItems.length - unavailableCount}
            openDineInCount={openDineInCount}
            openTakeawayCount={openTakeawayCount}
            todaysOrdersCount={todaysOrders.length}
            openOrdersCount={openOrdersCount}
          />

          <RevenueChartCard
            currencySymbol={settings.currency.symbol}
            todaysRevenue={todaysRevenue}
            revenueChangePct={revenueChangePct}
            hourlyRevenue={hourlyRevenue}
            onViewAll={() => navigate('/reports')}
          />

          <RecentTransactions orders={todaysOrders} currencySymbol={settings.currency.symbol} />
        </>
      )}

      <QuickActions />
    </div>
  );
};

export default Dashboard;

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useMenu } from '@/hooks/useMenu';
import { useTables } from '@/hooks/useTables';
import { useDashboardStats } from '@/hooks/useDashboardStats';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

import DashboardHeader from '@/components/dashboard/DashboardHeader';
import MetricsGrid from '@/components/dashboard/MetricsGrid';
import RevenueChartCard from '@/components/dashboard/RevenueChartCard';
import RecentTransactions from '@/components/dashboard/RecentTransactions';
import QuickActions from '@/components/dashboard/QuickActions';
import { isTableFree } from '@/lib/tableStatus';

const Dashboard = () => {
  const navigate = useNavigate();
  const { menuItems, loading: menuLoading } = useMenu();
  const { tables, loading: tablesLoading } = useTables();
  const { settings } = useShopSettings();
  const { loading: statsLoading, todaysOrders, todaysRevenue, revenueChangePct, hourlyRevenue } = useDashboardStats();

  const initialLoading = menuLoading || tablesLoading || statsLoading;
  const unavailableCount = menuItems.filter((item) => !item.is_available).length;
  // Derived from the orders, like the Tables grid -- reading the stored column
  // here let the dashboard and the floor disagree about who is seated.
  const occupiedCount = tables.filter((t) => !isTableFree(t)).length;
  const openOrdersCount = tables.filter((t) => t.openOrder).length;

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
          <MetricsGrid
            currency={settings.currency}
            currencySymbol={settings.currency.symbol}
            todaysRevenue={todaysRevenue}
            revenueChangePct={revenueChangePct}
            menuItemsCount={menuItems.length}
            availableMenuItemsCount={menuItems.length - unavailableCount}
            occupiedCount={occupiedCount}
            totalTables={tables.length}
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

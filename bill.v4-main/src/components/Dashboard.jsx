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

const Dashboard = () => {
  const navigate = useNavigate();
  const { menuItems } = useMenu();
  const { tables } = useTables();
  const { settings } = useShopSettings();
  const { loading: statsLoading, todaysOrders, todaysRevenue, revenueChangePct, hourlyRevenue } = useDashboardStats();

  const unavailableCount = menuItems.filter((item) => !item.is_available).length;
  const occupiedCount = tables.filter((t) => t.status !== 'free').length;
  const openOrdersCount = tables.filter((t) => t.openOrder).length;

  return (
    <div>
      <DashboardHeader />

      <MetricsGrid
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

      {!statsLoading && (
        <RevenueChartCard
          currencySymbol={settings.currency.symbol}
          todaysRevenue={todaysRevenue}
          revenueChangePct={revenueChangePct}
          hourlyRevenue={hourlyRevenue}
          onViewAll={() => navigate('/reports')}
        />
      )}

      <RecentTransactions orders={todaysOrders} currencySymbol={settings.currency.symbol} />

      <QuickActions />
    </div>
  );
};

export default Dashboard;

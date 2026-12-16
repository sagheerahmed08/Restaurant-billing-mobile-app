import React from 'react';
import { Link } from 'react-router-dom';
import { TrendingUp, TrendingDown, UtensilsCrossed, LayoutGrid, ShoppingBag } from 'lucide-react';
import { currencyIcon } from '@/lib/paymentMethods';
import { useAuth } from '@/contexts/AuthContext';

const MetricCard = ({ to, icon: Icon, iconClass, label, value, indicator }) => {
  const content = (
    <div className="rounded-[20px] bg-card border border-border/70 shadow-sm p-4 h-full flex flex-col justify-between active:scale-[0.98] transition-transform">
      <div className="flex items-start justify-between">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${iconClass}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <div className="mt-3">
        <p className="text-2xl font-bold text-foreground tracking-tight">{value}</p>
        {indicator}
      </div>
    </div>
  );

  return to ? <Link to={to}>{content}</Link> : content;
};

const Delta = ({ positive, children }) => (
  <p className={`mt-1 text-[11px] font-medium flex items-center gap-1 ${positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
    {positive !== null && (positive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />)}
    {children}
  </p>
);

const MetricsGrid = ({
  currency,
  currencySymbol,
  todaysRevenue,
  revenueChangePct,
  menuItemsCount,
  availableMenuItemsCount,
  occupiedCount,
  totalTables,
  todaysOrdersCount,
  openOrdersCount,
}) => {
  const occupancyRate = totalTables > 0 ? Math.round((occupiedCount / totalTables) * 100) : 0;
  const RevenueIcon = currencyIcon(currency);
  const { can, authRequired, role } = useAuth();
  const canOpen = (capability) => !authRequired || !role || can(capability);

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <MetricCard
        to={canOpen('reports.view') ? '/reports' : undefined}
        icon={RevenueIcon}
        iconClass="bg-primary/10 text-primary"
        label="Today's Revenue"
        value={`${currencySymbol}${todaysRevenue.toFixed(2)}`}
        indicator={
          <Delta positive={revenueChangePct >= 0}>
            {Math.abs(revenueChangePct).toFixed(1)}% vs yesterday
          </Delta>
        }
      />
      <MetricCard
        to={canOpen('menu.manage') ? '/menu' : undefined}
        icon={UtensilsCrossed}
        iconClass="bg-violet-500/10 text-violet-600 dark:text-violet-400"
        label="Menu Items"
        value={menuItemsCount}
        indicator={<Delta positive={null}>{availableMenuItemsCount} available</Delta>}
      />
      <MetricCard
        to="/tables"
        icon={LayoutGrid}
        iconClass="bg-blue-500/10 text-blue-600 dark:text-blue-400"
        label="Tables Occupied"
        value={`${occupiedCount}/${totalTables}`}
        indicator={<Delta positive={null}>{occupancyRate}% occupancy</Delta>}
      />
      <MetricCard
        to="/orders"
        icon={ShoppingBag}
        iconClass="bg-amber-500/10 text-amber-600 dark:text-amber-400"
        label="Total Orders"
        value={todaysOrdersCount}
        indicator={<Delta positive={null}>{openOrdersCount} still open</Delta>}
      />
    </div>
  );
};

export default MetricsGrid;

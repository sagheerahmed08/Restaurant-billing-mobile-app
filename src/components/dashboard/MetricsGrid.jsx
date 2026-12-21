import React from 'react';
import { Link } from 'react-router-dom';
import { TrendingUp, TrendingDown, UtensilsCrossed, Utensils, ShoppingBag } from 'lucide-react';
import { currencyIcon } from '@/lib/paymentMethods';
import { useAuth } from '@/contexts/AuthContext';
import CountUp from '@/components/ui/count-up';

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
  openDineInCount,
  openTakeawayCount,
  todaysOrdersCount,
  openOrdersCount,
}) => {
  const RevenueIcon = currencyIcon(currency);
  const { can, role } = useAuth();
  const canOpen = (capability) => Boolean(role && can(capability));

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <MetricCard
        to={canOpen('reports.view') ? '/reports' : undefined}
        icon={RevenueIcon}
        iconClass="bg-primary/10 text-primary"
        label="Today's Revenue"
        value={(
          <CountUp
            value={todaysRevenue}
            format={(n) => `${currencySymbol}${n.toFixed(2)}`}
            className="tabular-nums"
          />
        )}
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
        to="/dine-in"
        icon={Utensils}
        iconClass="bg-blue-500/10 text-blue-600 dark:text-blue-400"
        label="Dine In Active"
        value={openDineInCount}
        indicator={<Delta positive={null}>{openTakeawayCount} takeaway active</Delta>}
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

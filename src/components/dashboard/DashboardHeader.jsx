import React from 'react';
import NotificationBell from '@/components/notifications/NotificationBell';
import { useAuth } from '@/contexts/AuthContext';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

const DashboardHeader = () => {
  const { staff } = useAuth();
  const { settings } = useShopSettings();
  const greeting = staff
    ? `Welcome back, ${staff.full_name || staff.email}`
    : (settings.shopName || 'Welcome back');

  return (
    <div className="flex items-start justify-between mb-5">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-0.5">{greeting}</p>
      </div>
      <NotificationBell />
    </div>
  );
};

export default DashboardHeader;

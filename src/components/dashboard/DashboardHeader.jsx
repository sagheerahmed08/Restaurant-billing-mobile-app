import React from 'react';
import NotificationBell from '@/components/notifications/NotificationBell';

const DashboardHeader = () => (
  <div className="flex items-start justify-between mb-5">
    <div>
      <h1 className="text-[26px] font-bold tracking-tight text-foreground">Dashboard</h1>
      <p className="text-sm text-muted-foreground mt-0.5">Welcome back, Admin 👋</p>
    </div>
    <NotificationBell />
  </div>
);

export default DashboardHeader;

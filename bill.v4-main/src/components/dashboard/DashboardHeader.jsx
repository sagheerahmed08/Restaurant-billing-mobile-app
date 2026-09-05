import React from 'react';
import { Bell } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

const DashboardHeader = () => {
  const { toast } = useToast();

  const handleBellClick = () => {
    toast({ title: 'All Clear', description: 'No alerts right now.' });
  };

  return (
    <div className="flex items-start justify-between mb-5">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Welcome back, Admin 👋</p>
      </div>
      <button
        onClick={handleBellClick}
        aria-label="Alerts"
        className="relative shrink-0 w-11 h-11 rounded-full bg-card border border-border shadow-sm flex items-center justify-center active:scale-95 transition-transform"
      >
        <Bell className="w-5 h-5 text-foreground" />
      </button>
    </div>
  );
};

export default DashboardHeader;

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { UtensilsCrossed, ClipboardList, Users, BarChart3 } from 'lucide-react';

const QuickActions = () => {
  const navigate = useNavigate();

  const actions = [
    {
      icon: UtensilsCrossed,
      label: 'Add Menu Item',
      className: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
      onClick: () => navigate('/menu', { state: { openAdd: true } }),
    },
    {
      icon: ClipboardList,
      label: 'View Orders',
      className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      onClick: () => navigate('/orders'),
    },
    {
      // Tables already has its own tab in the bottom nav; Customers has no
      // other route in, so it earns the slot here.
      icon: Users,
      label: 'Customers',
      className: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
      onClick: () => navigate('/customers'),
    },
    {
      icon: BarChart3,
      label: 'Reports',
      className: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
      onClick: () => navigate('/reports'),
    },
  ];

  return (
    <div className="mt-5">
      <h2 className="text-base font-bold text-foreground mb-3">Quick Actions</h2>
      <div className="grid grid-cols-4 gap-2">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.label}
              onClick={action.onClick}
              className="flex flex-col items-center gap-1.5 py-1 active:scale-95 transition-transform"
            >
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${action.className}`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-[10.5px] font-medium text-muted-foreground text-center leading-tight">{action.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default QuickActions;

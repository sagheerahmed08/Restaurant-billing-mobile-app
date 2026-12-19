import React from 'react';
import { Phone, Mail, Edit, CalendarDays } from 'lucide-react';

// "Sarah Khan" -> SK, "azeez" -> AZ.
const initials = (name = '') => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return parts[0][0] + parts[parts.length - 1][0];
};

const CustomerInfoCard = ({ customer, settings, onEdit, orderCount = 0, totalSpent = 0 }) => (
  <div className="rounded-2xl bg-card border border-border shadow-sm p-4 space-y-4">
    <div className="flex items-start gap-3">
      <span className="w-12 h-12 shrink-0 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center uppercase">
        {initials(customer.name)}
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-bold tracking-tight truncate">{customer.name}</h1>
        <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5 truncate">
          <Phone className="w-3 h-3 shrink-0" /> {customer.phone}
        </p>
        {customer.email && (
          <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5 truncate">
            <Mail className="w-3 h-3 shrink-0" /> {customer.email}
          </p>
        )}
      </div>
      {onEdit && (
        <button
          onClick={onEdit}
          aria-label="Edit customer"
          className="tap-safe w-9 h-9 shrink-0 rounded-xl border border-border flex items-center justify-center text-muted-foreground active:scale-95 transition"
        >
          <Edit className="w-4 h-4" />
        </button>
      )}
    </div>

    <div className="grid grid-cols-2 gap-2">
      <div className="rounded-xl bg-muted/50 p-3">
        <p className="text-[11px] text-muted-foreground">Orders</p>
        <p className="text-lg font-bold tabular-nums">{orderCount}</p>
      </div>
      <div className="rounded-xl bg-muted/50 p-3">
        <p className="text-[11px] text-muted-foreground">Total Spent</p>
        <p className="text-lg font-bold tabular-nums">
          {settings.currency.symbol}{Number(totalSpent).toFixed(2)}
        </p>
      </div>
    </div>

    <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
      <CalendarDays className="w-3 h-3" />
      Customer since {new Date(customer.created_at).toLocaleDateString()}
    </p>
  </div>
);

export default CustomerInfoCard;

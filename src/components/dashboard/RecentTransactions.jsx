import React from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, CreditCard, Smartphone, Receipt } from 'lucide-react';

const METHOD_STYLES = {
  CASH: { icon: ShoppingBag, className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
  CARD: { icon: CreditCard, className: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
  UPI: { icon: Smartphone, className: 'bg-violet-500/10 text-violet-600 dark:text-violet-400' },
};

const timeAgo = (isoDate) => {
  const seconds = Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000);
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(isoDate).toLocaleDateString();
};

const RecentTransactions = ({ orders, currencySymbol }) => {
  const recent = orders.slice(0, 5);

  return (
    <div className="rounded-[22px] bg-card border border-border/70 shadow-sm p-4 mt-3">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-base font-bold text-foreground">Recent Transactions</h2>
        <Link to="/customers" className="text-xs font-semibold text-primary px-2 py-2 -my-2 -mr-2 rounded-lg tap-safe press">View All</Link>
      </div>

      {recent.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">No orders settled yet today.</p>
      ) : (
        <div className="divide-y divide-border/70">
          {recent.map((order) => {
            const style = METHOD_STYLES[order.payment_method] || { icon: Receipt, className: 'bg-muted text-muted-foreground' };
            const Icon = style.icon;
            const itemCount = order.order_items?.[0]?.count || 0;
            return (
              <Link
                key={order.id}
                to={`/orders/invoice/${order.invoice_number}`}
                className="flex items-center justify-between py-3 first:pt-0 last:pb-0 active:opacity-70"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${style.className}`}>
                    <Icon className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {order.table_name || 'Counter'}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {/* Read the recorded type rather than inferring it from a
                          missing table: a dine-in whose table was later deleted
                          has no table_name and was being mislabelled takeaway. */}
                      {(order.order_type || (order.table_name ? 'dine_in' : 'takeaway')) === 'takeaway' ? 'Take Away' : 'Dine In'}
                      {' · '}{itemCount} item{itemCount !== 1 ? 's' : ''}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 ml-2">
                  <p className="text-sm font-bold text-foreground">{currencySymbol}{order.total_amount.toFixed(2)}</p>
                  <p className="text-[11px] text-muted-foreground">{timeAgo(order.closed_at)}</p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default RecentTransactions;

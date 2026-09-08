import React from 'react';
import { Printer, ChevronRight, ReceiptText, Clock } from 'lucide-react';

/**
 * A summary row per order rather than the whole bill inline: the itemised
 * breakdown and totals already live on the invoice page, which is one tap away,
 * and repeating them here made a customer with a few visits very long to scan.
 */
const PurchaseHistoryItem = ({ order, settings, onPrintInvoice, onViewInvoice }) => {
  const itemCount = (order.order_items || []).reduce((sum, i) => sum + i.quantity, 0);
  const isTakeaway = (order.order_type || (order.table_name ? 'dine_in' : 'takeaway')) === 'takeaway';

  return (
    <div className="rounded-2xl bg-card border border-border shadow-sm flex items-center">
      <button
        onClick={() => onViewInvoice(order.invoice_number)}
        className="flex items-center gap-3 flex-1 min-w-0 p-3 text-left"
      >
        <span className="w-10 h-10 shrink-0 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
          <ReceiptText className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex justify-between gap-3">
            <p className="font-bold text-sm truncate">{order.invoice_number}</p>
            <p className="font-bold text-sm tabular-nums">
              {settings.currency.symbol}{Number(order.total_amount).toFixed(2)}
            </p>
          </div>
          <p className="text-xs text-muted-foreground truncate mt-0.5">
            {isTakeaway ? 'Take Away' : order.table_name || 'Dine In'}
            {' · '}{itemCount} item{itemCount === 1 ? '' : 's'}
            {' · '}{order.payment_method}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {new Date(order.closed_at || order.created_at).toLocaleString()}
          </p>
        </div>
        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
      </button>

      <button
        onClick={() => onPrintInvoice(order)}
        aria-label={`Print ${order.invoice_number}`}
        className="tap-safe w-9 h-9 mr-2 shrink-0 rounded-xl border border-border flex items-center justify-center text-muted-foreground active:scale-95 transition"
      >
        <Printer className="w-4 h-4" />
      </button>
    </div>
  );
};

const PurchaseHistory = ({ orders, settings, onPrintInvoice, onViewInvoice }) => (
  <section className="space-y-2">
    <div className="flex items-baseline justify-between">
      <h2 className="text-base font-bold">Order History</h2>
      {orders.length > 0 && (
        <span className="text-xs text-muted-foreground tabular-nums">
          {orders.length} invoice{orders.length === 1 ? '' : 's'}
        </span>
      )}
    </div>

    {orders.length === 0 ? (
      <div className="rounded-2xl bg-card border border-border p-10 text-center">
        <ReceiptText className="w-10 h-10 mx-auto text-primary/50 mb-3" />
        <p className="font-semibold">No orders yet</p>
        <p className="text-sm text-muted-foreground mt-1">
          Their settled bills will appear here.
        </p>
      </div>
    ) : (
      orders.map((order) => (
        <PurchaseHistoryItem
          key={order.id}
          order={order}
          settings={settings}
          onPrintInvoice={onPrintInvoice}
          onViewInvoice={onViewInvoice}
        />
      ))
    )}
  </section>
);

export default PurchaseHistory;

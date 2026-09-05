import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ClipboardList, Search, ChevronRight, ReceiptText, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useOrderList } from '@/hooks/useOrderList';

const FILTERS = ['All', 'Dine In', 'Take Away', 'Paid', 'Open'];

const RANGES = [
  { type: 'all', label: 'Any date' },
  { type: 'today', label: 'Today' },
  { type: 'yesterday', label: 'Yesterday' },
  { type: 'last7', label: '7 Days' },
  { type: 'last30', label: '30 Days' },
  { type: 'customDate', label: 'Custom' },
];

const Orders = () => {
  const navigate = useNavigate();
  const { settings } = useShopSettings();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [range, setRange] = useState('all');
  const [customDate, setCustomDate] = useState(new Date().toISOString().split('T')[0]);

  const { orders, total, loading, loadingMore, error, hasMore, loadMore, refetch } =
    useOrderList({ search, filter, range, customDate });

  const openOrder = (order) => {
    if (order.invoice_number) navigate(`/orders/invoice/${order.invoice_number}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/')} aria-label="Back to dashboard" className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center shadow-sm">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Orders</h1>
          <p className="text-sm text-muted-foreground">
            {loading ? 'Loading…' : `${total} order${total === 1 ? '' : 's'}`}
          </p>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-11 pl-10 rounded-xl bg-card"
          placeholder="Search invoice, customer or phone…"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {FILTERS.map((name) => (
          <button
            key={name}
            onClick={() => setFilter(name)}
            className={`shrink-0 px-3.5 h-9 rounded-full text-xs font-semibold transition-colors ${
              filter === name ? 'bg-primary text-primary-foreground' : 'bg-card border border-border text-muted-foreground'
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {RANGES.map((option) => (
          <button
            key={option.type}
            onClick={() => setRange(option.type)}
            className={`shrink-0 px-3 h-8 rounded-full text-[11px] font-semibold transition-colors ${
              range === option.type ? 'bg-foreground text-background' : 'bg-muted/60 text-muted-foreground'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {range === 'customDate' && (
        <Input
          type="date"
          value={customDate}
          onChange={(event) => setCustomDate(event.target.value)}
          className="h-11 rounded-xl"
        />
      )}

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((item) => <div key={item} className="h-20 rounded-2xl bg-muted animate-pulse" />)}
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm">
          <p className="font-semibold">Couldn’t load orders</p>
          <p className="mt-1 text-muted-foreground">{error}</p>
          <Button variant="outline" className="mt-3" onClick={refetch}>Retry</Button>
        </div>
      )}

      {!loading && !error && orders.length === 0 && (
        <div className="rounded-2xl bg-card border border-border p-10 text-center">
          <ReceiptText className="w-10 h-10 mx-auto text-primary/50 mb-3" />
          <p className="font-semibold">No orders found</p>
          <p className="text-sm text-muted-foreground mt-1">
            {search || filter !== 'All' || range !== 'all'
              ? 'Try a different search or filter.'
              : 'Create a takeaway order to get started.'}
          </p>
          <Link to="/takeaway/new"><Button className="mt-4">New Takeaway</Button></Link>
        </div>
      )}

      {!loading && !error && orders.map((order) => {
        const isPaid = order.status === 'paid';
        const title = order.invoice_number || `Order ${order.id.slice(0, 6)}`;
        const customer = order.customer_name || order.table_name || 'Walk-in customer';
        const itemCount = order.order_items?.[0]?.count || 0;
        return (
          <button
            key={order.id}
            onClick={() => openOrder(order)}
            disabled={!order.invoice_number}
            className="w-full text-left rounded-2xl bg-card border border-border shadow-sm p-4 flex items-center gap-3 active:scale-[.99] disabled:opacity-70"
          >
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-3">
                <p className="font-bold text-sm truncate">{title}</p>
                <p className="font-bold text-sm tabular-nums">{settings.currency.symbol}{Number(order.total_amount || 0).toFixed(2)}</p>
              </div>
              <p className="text-xs text-muted-foreground mt-1 truncate">
                {customer} · {order.order_type === 'takeaway' ? 'Take Away' : 'Dine In'} · {itemCount} item{itemCount === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${isPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                {isPaid ? 'Paid' : (order.fulfillment_status || 'Open')}
              </span>
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            </div>
          </button>
        );
      })}

      {!loading && !error && hasMore && (
        <Button variant="outline" className="w-full h-11" onClick={loadMore} disabled={loadingMore}>
          {loadingMore
            ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Loading…</>
            : `Load more (${orders.length} of ${total})`}
        </Button>
      )}
    </div>
  );
};

export default Orders;

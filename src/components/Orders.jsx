import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ClipboardList, Search, ChevronRight, ReceiptText } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

const FILTERS = ['All', 'Dine In', 'Take Away', 'Paid', 'Open'];

const Orders = () => {
  const navigate = useNavigate();
  const { settings } = useShopSettings();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase
      .from('orders')
      .select('id, invoice_number, order_type, fulfillment_status, status, customer_name, customer_phone, table_name, total_amount, created_at, closed_at, order_items(count)')
      .order('created_at', { ascending: false });
    if (queryError) {
      setError(queryError.message);
      setOrders([]);
    } else {
      setOrders(data || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  const filteredOrders = useMemo(() => orders.filter((order) => {
    const searchable = [order.invoice_number, order.customer_name, order.customer_phone, order.table_name]
      .filter(Boolean).join(' ').toLowerCase();
    if (search && !searchable.includes(search.toLowerCase())) return false;
    if (filter === 'Dine In') return order.order_type === 'dine_in';
    if (filter === 'Take Away') return order.order_type === 'takeaway';
    if (filter === 'Paid') return order.status === 'paid';
    if (filter === 'Open') return order.status === 'open';
    return true;
  }), [orders, search, filter]);

  const openOrder = (order) => {
    if (order.invoice_number) navigate(`/orders/invoice/${order.invoice_number}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/')} aria-label="Back to dashboard" className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center shadow-sm">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Orders</h1>
          <p className="text-sm text-muted-foreground">Invoices and active orders</p>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input value={search} onChange={(event) => setSearch(event.target.value)} className="h-11 pl-10 rounded-xl bg-card" placeholder="Search invoice or customer..." />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {FILTERS.map((name) => <button key={name} onClick={() => setFilter(name)} className={`shrink-0 px-3.5 h-9 rounded-full text-xs font-semibold transition-colors ${filter === name ? 'bg-primary text-primary-foreground' : 'bg-card border border-border text-muted-foreground'}`}>{name}</button>)}
      </div>

      {loading && <div className="space-y-3">{[1, 2, 3].map((item) => <div key={item} className="h-20 rounded-2xl bg-muted animate-pulse" />)}</div>}
      {!loading && error && <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm"><p className="font-semibold">Couldn’t load orders</p><p className="mt-1 text-muted-foreground">{error}</p><Button variant="outline" className="mt-3" onClick={fetchOrders}>Retry</Button></div>}
      {!loading && !error && filteredOrders.length === 0 && <div className="rounded-2xl bg-card border border-border p-10 text-center"><ReceiptText className="w-10 h-10 mx-auto text-primary/50 mb-3" /><p className="font-semibold">No orders found</p><p className="text-sm text-muted-foreground mt-1">Try another filter or create a takeaway order.</p><Link to="/takeaway/new"><Button className="mt-4">New Takeaway</Button></Link></div>}
      {!loading && !error && filteredOrders.map((order) => {
        const isPaid = order.status === 'paid';
        const title = order.invoice_number || `Order ${order.id.slice(0, 6)}`;
        const customer = order.customer_name || order.table_name || 'Walk-in customer';
        const itemCount = order.order_items?.[0]?.count || 0;
        return <button key={order.id} onClick={() => openOrder(order)} disabled={!order.invoice_number} className="w-full text-left rounded-2xl bg-card border border-border shadow-sm p-4 flex items-center gap-3 active:scale-[.99] disabled:opacity-70">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><ClipboardList className="w-5 h-5" /></div>
          <div className="min-w-0 flex-1"><div className="flex justify-between gap-3"><p className="font-bold text-sm truncate">{title}</p><p className="font-bold text-sm tabular-nums">{settings.currency.symbol}{Number(order.total_amount || 0).toFixed(2)}</p></div><p className="text-xs text-muted-foreground mt-1 truncate">{customer} · {order.order_type === 'takeaway' ? 'Take Away' : 'Dine In'} · {itemCount} item{itemCount === 1 ? '' : 's'}</p></div>
          <div className="flex flex-col items-end gap-1"><span className={`text-[10px] font-bold px-2 py-1 rounded-full ${isPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{isPaid ? 'Paid' : (order.fulfillment_status || 'Open')}</span><ChevronRight className="w-4 h-4 text-muted-foreground" /></div>
        </button>;
      })}
    </div>
  );
};

export default Orders;

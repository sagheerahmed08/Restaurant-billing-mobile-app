import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, CookingPot, Plus, CheckCircle2, CircleDollarSign } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useToast } from '@/components/ui/use-toast';
import PaymentModal from '@/components/PaymentModal';

const STATUS_STYLE = {
  pending: 'bg-slate-100 text-slate-600',
  preparing: 'bg-amber-100 text-amber-700',
  ready: 'bg-emerald-100 text-emerald-700',
  completed: 'bg-blue-100 text-blue-700',
  cancelled: 'bg-red-100 text-red-700',
};

const Takeaway = () => {
  const navigate = useNavigate();
  const { settings } = useShopSettings();
  const { toast } = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [settling, setSettling] = useState(null);
  const [saving, setSaving] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('orders')
      .select('id, invoice_number, customer_name, total_amount, status, fulfillment_status, created_at, order_items(count)')
      .eq('order_type', 'takeaway')
      .order('created_at', { ascending: false });
    if (error) toast({ title: 'Couldn’t load takeaway orders', description: error.message, variant: 'destructive' });
    setOrders(data || []);
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    fetchOrders();
    const channel = supabase.channel('takeaway-orders').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, fetchOrders).subscribe();
    return () => supabase.removeChannel(channel);
  }, [fetchOrders]);

  const updateOrder = async (order, changes) => {
    const { error } = await supabase.from('orders').update(changes).eq('id', order.id);
    if (error) toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
    else await fetchOrders();
  };

  // Settling goes through the same payment sheet as a dine-in bill, so the
  // method, tendered amount and change are recorded rather than assumed cash.
  const confirmPayment = async ({ paymentMethod, amountReceived, change }) => {
    if (!settling) return;
    setSaving(true);
    await updateOrder(settling, {
      status: 'paid',
      fulfillment_status: 'completed',
      payment_method: paymentMethod,
      amount_received: amountReceived,
      closed_at: new Date().toISOString(),
    });
    setSaving(false);
    setSettling(null);
    toast({
      title: 'Payment Received',
      description: change > 0
        ? `${settling.invoice_number} · Change ${settings.currency.symbol}${change.toFixed(2)}`
        : `${settling.invoice_number} settled.`,
    });
  };

  return <div className="space-y-5">
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-3"><button onClick={() => navigate('/')} aria-label="Back to dashboard" className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center shadow-sm"><ArrowLeft className="w-4 h-4" /></button><div><h1 className="text-[26px] font-bold tracking-tight">Take Away</h1><p className="text-sm text-muted-foreground">Manage takeaway orders</p></div></div>
      <Button onClick={() => navigate('/takeaway/new')} className="h-10 rounded-xl"><Plus className="w-4 h-4 mr-1" /> New</Button>
    </div>

    <div className="flex gap-2 text-xs font-semibold"><span className="text-primary border-b-2 border-primary pb-2 px-3">Active ({orders.filter((order) => order.status === 'open').length})</span><span className="text-muted-foreground pb-2 px-3">Completed ({orders.filter((order) => order.status === 'paid').length})</span></div>

    {loading && <div className="space-y-3">{[1, 2, 3].map((item) => <div key={item} className="h-24 bg-muted animate-pulse rounded-2xl" />)}</div>}
    {!loading && orders.length === 0 && <div className="rounded-2xl bg-card border border-border p-10 text-center"><CookingPot className="w-10 h-10 mx-auto text-primary/50 mb-3" /><p className="font-semibold">No takeaway orders</p><p className="text-sm text-muted-foreground mt-1">Start a new order for a walk-in customer.</p><Button className="mt-4" onClick={() => navigate('/takeaway/new')}>Create Takeaway</Button></div>}
    {!loading && orders.map((order) => {
      const itemCount = order.order_items?.[0]?.count || 0;
      const status = order.fulfillment_status || 'pending';
      const isPaid = order.status === 'paid';
      return <div key={order.id} className="rounded-2xl bg-card border border-border shadow-sm p-4">
        <div className="flex gap-3"><div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><CookingPot className="w-5 h-5" /></div><button onClick={() => navigate(`/orders/invoice/${order.invoice_number}`)} className="text-left flex-1 min-w-0"><div className="flex justify-between gap-3"><p className="font-bold text-sm">{order.invoice_number}</p><p className="font-bold text-sm">{settings.currency.symbol}{Number(order.total_amount).toFixed(2)}</p></div><p className="text-xs text-muted-foreground mt-1">{order.customer_name || 'Walk-in customer'} · {itemCount} item{itemCount === 1 ? '' : 's'} · {new Date(order.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p></button><ChevronRight className="w-4 h-4 text-muted-foreground mt-2" /></div>
        <div className="mt-3 flex items-center justify-between"><span className={`capitalize px-2.5 py-1 rounded-full text-[11px] font-bold ${STATUS_STYLE[status] || STATUS_STYLE.pending}`}>{isPaid ? 'Paid' : status}</span>{!isPaid && <div className="flex gap-2">{status !== 'ready' && <Button variant="outline" className="h-8 text-xs" onClick={() => updateOrder(order, { fulfillment_status: status === 'pending' ? 'preparing' : 'ready' })}>{status === 'pending' ? 'Start' : 'Mark Ready'}</Button>}<Button className="h-8 text-xs" onClick={() => setSettling(order)}><CircleDollarSign className="w-3.5 h-3.5 mr-1" /> Settle</Button></div>}{isPaid && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}</div>
      </div>;
    })}

    <PaymentModal
      open={Boolean(settling)}
      onOpenChange={(open) => { if (!open) setSettling(null); }}
      total={Number(settling?.total_amount || 0)}
      onConfirm={confirmPayment}
      busy={saving}
    />
  </div>;
};

export default Takeaway;

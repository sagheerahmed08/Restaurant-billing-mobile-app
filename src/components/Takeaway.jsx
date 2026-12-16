import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronRight, CookingPot, Plus, CheckCircle2, CircleDollarSign, Clock, Bell, X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { getStartAndEndDatesForFilter } from '@/utils/dateUtils';
import { useToast } from '@/components/ui/use-toast';
import PaymentModal from '@/components/PaymentModal';
import PageHeader from '@/components/shared/PageHeader';
import FilterPills from '@/components/shared/FilterPills';
import StatusBadge from '@/components/shared/StatusBadge';

// Kitchen states, in the order an order moves through them.
const FLOW = ['pending', 'preparing', 'ready'];

/**
 * The stage after `current`, or null when there isn't one.
 *
 * Anything outside the kitchen flow — completed, cancelled, whatever a later
 * migration adds — has no next stage. Reading FLOW[indexOf(x) + 1] directly
 * turns a -1 miss into FLOW[0], which quietly walks a finished order back to
 * the start of the queue.
 */
const nextStage = (current) => {
  const index = FLOW.indexOf(current);
  return index === -1 ? null : FLOW[index + 1] || null;
};

const STATUS_STYLE = {
  pending: 'bg-slate-100 text-slate-600 dark:bg-slate-700/50 dark:text-slate-300',
  preparing: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  ready: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  completed: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

const relativeTime = (iso) => {
  const minutes = Math.round((Date.now() - new Date(iso)) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(iso).toLocaleDateString();
};

const Takeaway = () => {
  const navigate = useNavigate();
  const { settings } = useShopSettings();
  const { toast } = useToast();
  const [activeOrders, setActiveOrders] = useState([]);
  const [completedToday, setCompletedToday] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('active');
  const [settling, setSettling] = useState(null);
  const [closing, setClosing] = useState(null);
  const [saving, setSaving] = useState(false);
  const { can } = useAuth();
  const maySettle = can('orders.settle');
  const mayCloseFree = can('orders.close_free');

  const COLUMNS = 'id, invoice_number, customer_name, total_amount, status, fulfillment_status, created_at, closed_at, order_items(count)';

  /*
    Two queries rather than one, because the tabs want different windows.

    Active is every open order whatever its age -- a counter order taken just
    before midnight is still waiting at ten past, and dropping it off the queue
    would lose it. Completed is today only: the previous query pulled every
    takeaway ever settled, so the tab read "Completed 14" when 14 was the
    all-time total, and it grew without bound.

    Completion is dated by closed_at, which settlement writes -- an order taken
    last night and paid this morning was completed today. Rows from before that
    column was populated fall back to created_at so they are not stranded.
  */
  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    const { startDate } = getStartAndEndDatesForFilter('today');
    const dayStart = startDate.toISOString();

    const [activeRes, doneRes] = await Promise.all([
      supabase.from('orders').select(COLUMNS)
        .eq('order_type', 'takeaway').eq('status', 'open')
        .order('created_at', { ascending: false }),
      supabase.from('orders').select(COLUMNS)
        .eq('order_type', 'takeaway').eq('status', 'paid')
        .or(`closed_at.gte.${dayStart},and(closed_at.is.null,created_at.gte.${dayStart})`)
        .order('created_at', { ascending: false }),
    ]);

    const failure = activeRes.error || doneRes.error;
    if (failure) setError(failure.message);
    setActiveOrders(activeRes.data || []);
    setCompletedToday(doneRes.data || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchOrders();
    const channel = supabase
      .channel('takeaway-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, fetchOrders)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [fetchOrders]);

  const active = activeOrders;
  const completed = completedToday;
  const visible = tab === 'active' ? active : completed;

  /*
    `requireOpen` makes the write conditional on the order still being open, in
    the same statement that performs it. A queue that is a few seconds stale is
    normal on a busy counter, so without it a second tap — or a second terminal
    — settles a bill that is already paid, overwriting the first cashier's
    record of what was taken and from which tender.
  */
  const updateOrder = async (order, changes, { requireOpen = false } = {}) => {
    let query = supabase.from('orders').update(changes).eq('id', order.id);
    if (requireOpen) query = query.eq('status', 'open');

    const { data, error: updateError } = await query.select('id');
    if (updateError) {
      toast({ title: 'Update failed', description: updateError.message, variant: 'destructive' });
      return false;
    }
    if (requireOpen && (data || []).length === 0) {
      toast({
        title: 'Already settled',
        description: `${order.invoice_number} was closed on another device.`,
        variant: 'destructive',
      });
      await fetchOrders();
      return false;
    }
    await fetchOrders();
    return true;
  };

  // Only ever step forward through the kitchen flow — an order that is ready
  // shouldn't be able to slide back to pending by a mistaken tap.
  const advance = async (order) => {
    const next = nextStage(order.fulfillment_status || 'pending');
    if (!next) return;
    const ok = await updateOrder(order, { fulfillment_status: next }, { requireOpen: true });
    if (ok) toast({ title: `Marked ${next}`, description: order.invoice_number });
  };

  // Same reasoning as the dine-in screen: cancelled, not deleted. The queue
  // filters on status, so it leaves the counter without leaving the books.
  const closeOrder = async (order) => {
    setClosing(null);
    const ok = await updateOrder(order, {
      status: 'cancelled',
      fulfillment_status: 'cancelled',
      closed_at: new Date().toISOString(),
    }, { requireOpen: true });
    if (ok) toast({ title: 'Order closed', description: `${order.invoice_number} was not charged.` });
  };

  const confirmPayment = async ({ paymentMethod, amountReceived, change }) => {
    if (!settling) return;
    setSaving(true);
    const ok = await updateOrder(settling, {
      status: 'paid',
      fulfillment_status: 'completed',
      payment_method: paymentMethod,
      amount_received: amountReceived,
      closed_at: new Date().toISOString(),
    }, { requireOpen: true });
    setSaving(false);
    if (!ok) return;
    const invoice = settling.invoice_number;
    setSettling(null);
    toast({
      title: 'Payment Received',
      description: change > 0
        ? `${invoice} · Change ${settings.currency.symbol}${change.toFixed(2)}`
        : `${invoice} settled.`,
    });
  };

  return (
    <div className="space-y-4 flex flex-col grow">
      <PageHeader
        title="Take Away"
        subtitle="Counter and pickup orders"
        actionLabel="New"
        onAction={() => navigate('/takeaway/new')}
      />

      <FilterPills
        ariaLabel="Takeaway order status"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'active', label: 'Active', count: active.length },
          { value: 'completed', label: 'Completed today', count: completed.length },
        ]}
      />

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => <div key={n} className="h-28 bg-muted animate-pulse rounded-2xl" />)}
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm">
          <p className="font-semibold">Couldn’t load takeaway orders</p>
          <p className="mt-1 text-muted-foreground">{error}</p>
          <Button variant="outline" className="mt-3" onClick={fetchOrders}>Retry</Button>
        </div>
      )}

      {!loading && !error && visible.length === 0 && (
        <div className="rounded-2xl bg-card border border-border p-10 text-center grow flex flex-col items-center justify-center">
          <CookingPot className="w-10 h-10 mx-auto text-primary/50 mb-3" />
          <p className="font-semibold">{tab === 'active' ? 'Nothing in the queue' : 'Nothing completed today'}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {tab === 'active'
              ? 'Start an order for a walk-in customer.'
              : 'Takeaway orders settled today appear here. Older ones are in Orders & Invoices.'}
          </p>
          {tab === 'active' && (
            <Button className="mt-4" onClick={() => navigate('/takeaway/new')}>Create Takeaway</Button>
          )}
        </div>
      )}

      {!loading && !error && visible.map((order) => {
        const itemCount = order.order_items?.[0]?.count || 0;
        const status = order.fulfillment_status || 'pending';
        const isPaid = order.status === 'paid';
        const nextStep = nextStage(status);

        return (
          <div key={order.id} className="rounded-2xl bg-card border border-border shadow-sm p-4 space-y-3">
            <div className="flex gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isPaid ? 'bg-emerald-500/10 text-emerald-600' : 'bg-primary/10 text-primary'
              }`}>
                {isPaid ? <CheckCircle2 className="w-5 h-5" /> : <CookingPot className="w-5 h-5" />}
              </div>

              <button
                onClick={() => order.invoice_number && navigate(`/orders/invoice/${order.invoice_number}`)}
                disabled={!order.invoice_number}
                className="text-left flex-1 min-w-0 disabled:opacity-70"
              >
                <div className="flex justify-between gap-3">
                  <p className="font-bold text-sm truncate">{order.invoice_number || 'Draft order'}</p>
                  <p className="font-bold text-sm tabular-nums shrink-0">
                    {settings.currency.symbol}{Number(order.total_amount || 0).toFixed(2)}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground mt-1 truncate">
                  {order.customer_name || 'Walk-in customer'} · {itemCount} item{itemCount === 1 ? '' : 's'}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> {relativeTime(order.created_at)}
                </p>
              </button>

              <ChevronRight className="w-4 h-4 text-muted-foreground mt-1 shrink-0" />
            </div>

            <div className="flex items-center justify-between gap-2">
              <StatusBadge status={isPaid ? 'paid' : status} label={isPaid ? 'Paid' : undefined} dot />

              {!isPaid && (
                <div className="flex gap-2">
                  {mayCloseFree && (
                  <Button
                    variant="ghost"
                    aria-label={`Close ${order.invoice_number || 'order'} without charging`}
                    className="tap-safe h-9 w-9 p-0 rounded-xl text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => setClosing(order)}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                  )}
                  {nextStep && (
                    <Button variant="outline" className="tap-safe h-9 text-xs rounded-xl" onClick={() => advance(order)}>
                      <Bell className="w-3.5 h-3.5 mr-1" />
                      {nextStep === 'preparing' ? 'Start' : 'Mark Ready'}
                    </Button>
                  )}
                  {maySettle && (
                    <Button className="tap-safe h-9 text-xs rounded-xl" onClick={() => setSettling(order)}>
                      <CircleDollarSign className="w-3.5 h-3.5 mr-1" /> Settle
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}

      <AlertDialog open={Boolean(closing)} onOpenChange={(open) => { if (!open) setClosing(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close {closing?.invoice_number} without charging?</AlertDialogTitle>
            <AlertDialogDescription>
              {settings.currency.symbol}{Number(closing?.total_amount || 0).toFixed(2)} will not be billed.
              The order leaves the queue and is kept in history as cancelled.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep order</AlertDialogCancel>
            <AlertDialogAction onClick={() => closeOrder(closing)} className="bg-red-600 hover:bg-red-700">
              Close order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PaymentModal
        open={Boolean(settling)}
        onOpenChange={(open) => { if (!open) setSettling(null); }}
        total={Number(settling?.total_amount || 0)}
        onConfirm={confirmPayment}
        busy={saving}
      />
    </div>
  );
};

export default Takeaway;

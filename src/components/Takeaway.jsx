import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronRight, CookingPot, CheckCircle2, CircleDollarSign, Clock, Bell, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useTakeawayQueue, nextTakeawayStage } from '@/hooks/useTakeawayQueue';
import PaymentModal from '@/components/PaymentModal';
import PageHeader from '@/components/shared/PageHeader';
import FilterPills from '@/components/shared/FilterPills';
import StatusBadge from '@/components/shared/StatusBadge';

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
  const {
    activeOrders, completedToday, loading, error, saving,
    refetch: fetchOrders, advance, closeOrder: performCloseOrder, settleOrder,
  } = useTakeawayQueue(settings.currency.symbol);
  const [tab, setTab] = useState('active');
  const [settling, setSettling] = useState(null);
  const [closing, setClosing] = useState(null);
  const { can } = useAuth();
  const maySettle = can('orders.settle');
  const mayCloseFree = can('orders.close_free');

  const active = activeOrders;
  const completed = completedToday;
  const visible = tab === 'active' ? active : completed;

  const closeOrder = async (order) => {
    setClosing(null);
    await performCloseOrder(order);
  };

  const confirmPayment = async (payment) => {
    const ok = await settleOrder(settling, payment);
    if (ok) setSettling(null);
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
        const nextStep = nextTakeawayStage(status);

        return (
          <div key={order.id} className="rounded-2xl bg-card border border-border shadow-sm p-4 space-y-3">
            <div className="flex gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isPaid ? 'bg-emerald-500/10 text-emerald-600' : 'bg-primary/10 text-primary'
              }`}>
                {isPaid ? <CheckCircle2 className="w-5 h-5" /> : <CookingPot className="w-5 h-5" />}
              </div>

              <button
                onClick={() => order.invoice_number && navigate(`/orders/invoice/${encodeURIComponent(order.invoice_number)}`)}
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
            <AlertDialogAction onClick={() => closeOrder(closing)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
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

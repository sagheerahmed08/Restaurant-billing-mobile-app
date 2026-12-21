import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronRight, CookingPot, CheckCircle2, CircleDollarSign, Clock, Bell, X, Utensils,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useOrderQueue, nextOrderStage } from '@/hooks/useTakeawayQueue';
import PageHeader from '@/components/shared/PageHeader';
import FilterPills from '@/components/shared/FilterPills';
import { AnimatedList, AnimatedListItem } from '@/components/ui/animated-list';
import StatusBadge from '@/components/shared/StatusBadge';

const relativeTime = (iso) => {
  const minutes = Math.round((Date.now() - new Date(iso)) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(iso).toLocaleDateString();
};

const QUEUE_CONFIG = {
  dine_in: {
    title: 'Dine In',
    subtitle: 'In-house dining orders',
    newPath: '/dine-in/new',
    filterAriaLabel: 'Dine-in order status',
    loadErrorTitle: 'Couldn’t load dine-in orders',
    emptyActiveDesc: 'Start an order for seated guests.',
    emptyDoneDesc: 'Dine-in orders settled today appear here. Older ones are in Orders & Invoices.',
    createLabel: 'Create Dine In',
    fallbackCustomer: 'Dine-in guest',
    readyLabel: 'Mark Ready',
    Icon: Utensils,
  },
  takeaway: {
    title: 'Take Away',
    subtitle: 'Counter and pickup orders',
    newPath: '/takeaway/new',
    filterAriaLabel: 'Takeaway order status',
    loadErrorTitle: 'Couldn’t load takeaway orders',
    emptyActiveDesc: 'Start an order for a walk-in customer.',
    emptyDoneDesc: 'Takeaway orders settled today appear here. Older ones are in Orders & Invoices.',
    createLabel: 'Create Takeaway',
    fallbackCustomer: 'Walk-in customer',
    readyLabel: 'Mark Ready',
    Icon: CookingPot,
  },
};

/**
 * Shared live order queue screen used by both Dine In (`/dine-in`) and
 * Take Away (`/takeaway`).
 */
const OrderQueueView = ({ orderType = 'takeaway' }) => {
  const cfg = QUEUE_CONFIG[orderType] || QUEUE_CONFIG.takeaway;
  const QueueIcon = cfg.Icon;
  const navigate = useNavigate();
  const location = useLocation();
  const { settings } = useShopSettings();
  const {
    activeOrders, completedToday, loading, error,
    refetch: fetchOrders, advance, closeOrder: performCloseOrder,
  } = useOrderQueue(orderType, settings.currency.symbol);
  // `showQueue` (with an optional starting tab) comes from the new-order
  // screen's "Completed today" link: it asks to see this list even though
  // nothing is active, so the redirect below must not fire.
  const showQueue = Boolean(location.state?.showQueue);
  const [tab, setTab] = useState(location.state?.tab === 'completed' ? 'completed' : 'active');

  // Nothing waiting: an empty queue has nothing to act on, so go straight to
  // taking a new order. `replace` keeps the empty list out of history, so Back
  // from the new order doesn't land here and bounce again.
  const queueEmpty = !loading && !error && activeOrders.length === 0;
  useEffect(() => {
    if (queueEmpty && !showQueue) {
      navigate(cfg.newPath, {
        replace: true,
        state: { fromEmptyQueue: true, completedCount: completedToday.length },
      });
    }
  }, [queueEmpty, showQueue, navigate, cfg.newPath, completedToday.length]);
  const [closing, setClosing] = useState(null);
  const { can } = useAuth();
  const maySettle = can('orders.settle');
  const mayCloseFree = can('orders.close_free');

  const visible = tab === 'active' ? activeOrders : completedToday;

  const closeOrder = async (order) => {
    setClosing(null);
    await performCloseOrder(order);
  };



  return (
    <div className="space-y-4 flex flex-col grow">
      <PageHeader
        title={cfg.title}
        subtitle={cfg.subtitle}
        actionLabel="New"
        onAction={() => navigate(cfg.newPath)}
      />

      <FilterPills
        ariaLabel={cfg.filterAriaLabel}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'active', label: 'Active', count: activeOrders.length },
          { value: 'completed', label: 'Completed today', count: completedToday.length },
        ]}
      />

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => <div key={n} className="h-28 bg-muted animate-pulse rounded-2xl" />)}
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm">
          <p className="font-semibold">{cfg.loadErrorTitle}</p>
          <p className="mt-1 text-muted-foreground">{error}</p>
          <Button variant="outline" className="mt-3" onClick={fetchOrders}>Retry</Button>
        </div>
      )}

      {!loading && !error && visible.length === 0 && (
        <div className="rounded-2xl bg-card border border-border p-10 text-center grow flex flex-col items-center justify-center">
          <QueueIcon className="w-10 h-10 mx-auto text-primary/50 mb-3" />
          <p className="font-semibold">{tab === 'active' ? 'Nothing in the queue' : 'Nothing completed today'}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {tab === 'active' ? cfg.emptyActiveDesc : cfg.emptyDoneDesc}
          </p>
          {tab === 'active' && (
            <Button className="mt-4" onClick={() => navigate(cfg.newPath)}>{cfg.createLabel}</Button>
          )}
        </div>
      )}

      {!loading && !error && visible.length > 0 && (
      <AnimatedList className="space-y-4">
      {visible.map((order) => {
        const itemCount = order.order_items?.[0]?.count || 0;
        const status = order.fulfillment_status || 'pending';
        const isPaid = order.status === 'paid';
        const nextStep = nextOrderStage(status);

        return (
          <AnimatedListItem key={order.id} className="rounded-2xl bg-card border border-border shadow-sm p-4 space-y-3">
            <div className="flex gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isPaid ? 'bg-emerald-500/10 text-emerald-600' : 'bg-primary/10 text-primary'
              }`}>
                {isPaid ? <CheckCircle2 className="w-5 h-5" /> : <QueueIcon className="w-5 h-5" />}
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
                  {order.customer_name || cfg.fallbackCustomer} · {itemCount} item{itemCount === 1 ? '' : 's'}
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
                <div className="flex items-center gap-1.5 shrink-0">
                  {mayCloseFree && (
                    <Button
                      variant="ghost"
                      aria-label={`Close ${order.invoice_number || 'order'} without charging`}
                      className="tap-safe h-9 w-9 p-0 rounded-xl text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                      onClick={() => setClosing(order)}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                  {nextStep && (
                    <Button
                      variant="outline"
                      className="tap-safe h-9 px-2.5 text-xs rounded-xl whitespace-nowrap shrink-0"
                      onClick={() => advance(order)}
                    >
                      <Bell className="w-3.5 h-3.5 mr-1 shrink-0" />
                      {nextStep === 'preparing' ? 'Start' : cfg.readyLabel}
                    </Button>
                  )}
                  {maySettle && (
                    <Button
                      className="tap-safe h-9 px-3 text-xs rounded-xl whitespace-nowrap shrink-0"
                      onClick={() => navigate(cfg.newPath, { state: { settleOrderId: order.id } })}
                    >
                      <CircleDollarSign className="w-3.5 h-3.5 mr-1 shrink-0" /> Settle
                    </Button>
                  )}
                </div>
              )}
            </div>
          </AnimatedListItem>
        );
      })}
      </AnimatedList>
      )}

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

    </div>
  );
};

export default OrderQueueView;

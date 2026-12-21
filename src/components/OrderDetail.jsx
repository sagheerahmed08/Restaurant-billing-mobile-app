import React, { useEffect, useState, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';
import { motion } from 'motion/react';
import { Printer, User, Phone, ShoppingCart, Hash, Pencil, Trash2 } from 'lucide-react';
import PrintableInvoiceCopies from '@/components/order/PrintableInvoiceCopies';
import { useAppPrint } from '@/lib/print';
import { usePrinterSettings } from '@/hooks/usePrinterSettings';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { Button } from '@/components/ui/button';
import EditOrderModal from '@/components/orderdetail/EditOrderModal';
import BackButton from '@/components/shared/BackButton';
import StatusBadge from '@/components/shared/StatusBadge';
import { useAuth } from '@/contexts/AuthContext';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const OrderDetail = () => {
  const { invoiceNumber } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can, isOwner, isAal2 } = useAuth();
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const { printer } = usePrinterSettings();
  const invoiceRef = useRef();

  const handlePrint = useAppPrint(invoiceRef);

  useEffect(() => {
    let active = true;
    const fetchOrder = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('orders')
          .select(`
            *,
            customer:customers (*),
            order_items ( * )
          `)
          .eq('invoice_number', invoiceNumber)
          .single();
        if (!active) return;

        if (error) {
          if (error.code === 'PGRST116') {
            toast({ title: 'Not Found', description: `Order with invoice ${invoiceNumber} not found.`, variant: 'destructive' });
            setOrder(null);
          } else {
            throw error;
          }
        } else {
          setOrder(data);
        }
      } catch (error) {
        if (!active) return;
        console.error('Error fetching order details:', error);
        toast({ title: 'Error', description: 'Could not fetch order data.', variant: 'destructive' });
      } finally {
        if (active) setLoading(false);
      }
    };

    if (invoiceNumber) {
      fetchOrder();
    }
    return () => { active = false; };
  }, [invoiceNumber, toast]);

  if (loading) {
    return (
      <div className="max-w-lg mx-auto space-y-3">
        {[1, 2, 3].map((n) => <div key={n} className="h-24 rounded-2xl bg-muted animate-pulse" />)}
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-card border border-border p-10 text-center">
        <Hash className="w-10 h-10 mx-auto text-primary/50 mb-3" />
        <p className="font-semibold">Invoice not found</p>
        <p className="text-sm text-muted-foreground mt-1">No invoice matches {invoiceNumber}.</p>
        <Link to="/orders"><Button variant="outline" className="mt-4">Back to Orders</Button></Link>
      </div>
    );
  }

  /*
    Hard delete, not a status change. order_items carries ON DELETE CASCADE on
    order_id, so removing the order takes its lines with it in one statement.

    This is the one action in the app with no way back: a settled invoice
    leaves the books entirely, and any revenue it contributed disappears from
    every report. Closing an order without charging is the reversible-looking
    alternative and is what staff want almost every time -- this exists for
    records that should never have been written at all.
  */
  const handleDelete = async () => {
    setDeleting(true);
    try {
      await Promise.resolve(
        supabase.rpc('log_audit_event', {
          p_event_type: 'invoice.deleted',
          p_target_id: order.id,
          p_metadata: {
            invoice_number: order.invoice_number,
            total_amount: order.total_amount,
            status: order.status,
          },
        })
      ).catch(() => {});
    } catch {
      // Never block deletion on audit RPC fallback
    }
    const { error } = await supabase.from('orders').delete().eq('id', order.id);
    setDeleting(false);
    if (error) {
      toast({
        title: 'Could not delete',
        description: error.message.includes('policy')
          ? 'Only an owner with 2FA (AAL2) can delete a settled invoice.'
          : error.message,
        variant: 'destructive',
      });
      return;
    }
    // An open order held its table. Nothing points at it now, so release it.
    if (order.table_id && order.status === 'open') {
      await supabase.from('restaurant_tables').update({ status: 'free' }).eq('id', order.table_id);
    }
    queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
    queryClient.invalidateQueries({ queryKey: ['reports'] });
    queryClient.invalidateQueries({ queryKey: ['tables'] });
    queryClient.invalidateQueries({ queryKey: ['takeawayQueue'] });
    setConfirmDelete(false);
    toast({ title: 'Invoice deleted', description: `${order.invoice_number || 'The order'} and its items are gone.` });
    navigate('/orders');
  };

  const invoiceDataForPrint = {
    customerInfo: {
      name: order.customer?.name || order.customer_name,
      phone: order.customer?.phone || order.customer_phone,
    },
    tableName: order.table_name,
    items: order.order_items,
    subtotal: order.subtotal,
    discount: order.discount_amount,
    tax: order.tax_amount,
    total: order.total_amount,
    invoiceNumber: order.invoice_number,
    paymentMethod: order.payment_method,
    orderType: order.order_type,
    date: order.closed_at || order.created_at,
  };

  const isTakeaway = (order.order_type || (order.table_name ? 'dine_in' : 'takeaway')) === 'takeaway';
  const isCancelled = order.status === 'cancelled';

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="max-w-lg mx-auto space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton fallback="/orders" label="Back" />
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight truncate">{order.invoice_number}</h1>
            <p className="text-sm text-muted-foreground truncate">
              {new Date(order.closed_at || order.created_at).toLocaleString()}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {can('invoice.edit') && (
            <Button
              variant="outline"
              size="icon"
              className="h-10 w-10 rounded-xl"
              onClick={() => {
                if (!isAal2) {
                  toast({
                    title: 'Two-factor verification required',
                    description: 'Verify TOTP 2FA in Settings → My Account before editing a settled invoice.',
                    variant: 'destructive',
                  });
                  return;
                }
                setIsEditing(true);
              }}
              aria-label="Edit invoice"
            >
              <Pencil className="w-4 h-4" />
            </Button>
          )}
          {/* Hard deletes of settled/cancelled records are restricted to owners with AAL2 in Postgres RLS. */}
          {isOwner && (
            <Button
              variant="outline"
              size="icon"
              className="h-10 w-10 rounded-xl text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={() => {
                if (!isAal2) {
                  toast({
                    title: 'Two-factor verification required',
                    description: 'Verify TOTP 2FA in Settings → My Account before deleting an invoice.',
                    variant: 'destructive',
                  });
                  return;
                }
                setConfirmDelete(true);
              }}
              aria-label="Delete invoice"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
          {/* Icon-only on a phone. Three labelled controls left the invoice
              number -- the identity of the page -- truncated to "INV-1...". */}
          <Button className="h-10 rounded-xl px-3 sm:px-4" onClick={handlePrint} aria-label="Print invoice">
            <Printer className="w-4 h-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Print</span>
          </Button>
        </div>
      </div>

      <section className="rounded-2xl bg-card border border-border p-5 text-center">
        {/* An order closed without charge still has a total on it -- it just
            never became money. Labelling that "Total Paid" would report a sale
            that did not happen. */}
        <p className="text-xs font-medium text-muted-foreground">
          {isCancelled ? 'Not charged' : 'Total Paid'}
        </p>
        <p className={`text-3xl font-bold tabular-nums mt-0.5 ${isCancelled ? 'line-through text-muted-foreground' : ''}`}>
          {settings.currency.symbol}{Number(order.total_amount).toFixed(2)}
        </p>
        <div className="flex items-center justify-center gap-2 mt-2 flex-wrap">
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
            isTakeaway
              ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
              : 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
          }`}>
            {isTakeaway ? 'Take Away' : 'Dine In'}
          </span>
          {order.payment_method && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
              {order.payment_method}
            </span>
          )}
          <span className="text-xs text-muted-foreground">{order.table_name || 'Counter'}</span>
          {isCancelled && <StatusBadge status="cancelled" label="Cancelled" />}
        </div>
        {order.updated_at && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-2 flex items-center justify-center gap-1">
            <Pencil className="w-3 h-3" /> Edited {new Date(order.updated_at).toLocaleString()}
          </p>
        )}
      </section>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <User className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-bold">Customer</h2>
        </div>
        <div className="space-y-1.5 text-sm">
          <p className="flex items-center gap-2">
            <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="truncate">{order.customer?.name || order.customer_name || 'Walk-in customer'}</span>
          </p>
          <p className="flex items-center gap-2">
            <Phone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="truncate">{order.customer?.phone || order.customer_phone || 'Not recorded'}</span>
          </p>
          {order.customer_id && (
            <Link to={`/customers/${order.customer_id}`} className="text-xs text-primary font-semibold inline-block pt-1">
              View customer
            </Link>
          )}
        </div>
      </section>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <ShoppingCart className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-bold">Items</h2>
          <span className="text-xs text-muted-foreground ml-auto tabular-nums">
            {order.order_items.reduce((sum, i) => sum + i.quantity, 0)} total
          </span>
        </div>

        <div className="space-y-2">
          {order.order_items.map((item) => (
            <div key={item.id} className="rounded-xl bg-muted/40 border border-border/60 px-3 py-2 flex items-start justify-between gap-3">
              {/* overflow-wrap:anywhere, not break-words: only `anywhere`
                  reduces the element's min-content width, and it is that
                  minimum -- not the painted text -- that widens every ancestor
                  up to the page when a name has no spaces to break on. */}
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-sm [overflow-wrap:anywhere]">
                  {item.item_name}{item.variant_name ? ` (${item.variant_name})` : ''}
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                  {settings.currency.symbol}{Number(item.unit_price).toFixed(2)} x {item.quantity}
                </p>
              </div>
              <p className="text-sm font-bold tabular-nums whitespace-nowrap shrink-0">
                {settings.currency.symbol}{Number(item.total_price).toFixed(2)}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-2 text-sm tabular-nums">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Subtotal</span>
          <span>{settings.currency.symbol}{Number(order.subtotal).toFixed(2)}</span>
        </div>
        {order.discount_amount > 0 && (
          <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
            <span>Discount</span>
            <span>-{settings.currency.symbol}{Number(order.discount_amount).toFixed(2)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-muted-foreground">Tax</span>
          <span>{settings.currency.symbol}{Number(order.tax_amount).toFixed(2)}</span>
        </div>
        <div className="flex justify-between items-baseline pt-2 border-t border-border">
          <span className="font-bold">Grand Total</span>
          <span className="text-xl font-bold">{settings.currency.symbol}{Number(order.total_amount).toFixed(2)}</span>
        </div>
      </section>

      <PrintableInvoiceCopies ref={invoiceRef} copies={printer.copies} {...invoiceDataForPrint} />

      {isEditing && (
        <EditOrderModal
          order={order}
          settings={settings}
          onClose={() => setIsEditing(false)}
          onSaved={(updated) => setOrder({ ...order, ...updated })}
        />
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {order.invoice_number || 'this order'} permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This erases the order and its {order.order_items.length} line
              {order.order_items.length === 1 ? '' : 's'} from the database. It cannot be undone, and it
              is not the same as closing an order without charging &mdash; nothing is kept.
              {order.status === 'paid' && (
                <>
                  {' '}
                  <span className="font-semibold text-destructive">
                    This invoice is settled, so {settings.currency.symbol}
                    {Number(order.total_amount).toFixed(2)} will disappear from your reports.
                  </span>
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep invoice</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => { event.preventDefault(); handleDelete(); }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.div>
  );
};

export default OrderDetail;

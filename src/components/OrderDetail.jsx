import React, { useEffect, useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';
import { motion } from 'framer-motion';
import { ArrowLeft, Printer, User, Phone, ShoppingCart, Hash, Calendar, CreditCard, MapPin, Pencil } from 'lucide-react';
import Invoice from '@/components/Invoice';
import { useAppPrint } from '@/lib/print';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { Button } from '@/components/ui/button';
import EditOrderModal from '@/components/orderdetail/EditOrderModal';

const OrderDetail = () => {
  const { invoiceNumber } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const invoiceRef = useRef();

  const handlePrint = useAppPrint(invoiceRef);

  useEffect(() => {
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
        console.error('Error fetching order details:', error);
        toast({ title: 'Error', description: 'Could not fetch order data.', variant: 'destructive' });
      } finally {
        setLoading(false);
      }
    };

    if (invoiceNumber) {
      fetchOrder();
    }
  }, [invoiceNumber, toast]);

  if (loading) {
    return <div className="text-center py-10">Loading order details...</div>;
  }

  if (!order) {
    return (
      <div className="text-center py-10">
        <p>Order not found.</p>
        <Link to="/tables" className="text-primary hover:underline mt-4 inline-block">Go to Tables</Link>
      </div>
    );
  }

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
  };

  const isTakeaway = (order.order_type || (order.table_name ? 'dine_in' : 'takeaway')) === 'takeaway';

  const neumorphismClass = settings.darkMode ? 'neumorphism-dark' : 'neumorphism';

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-8 max-w-4xl mx-auto"
    >
      <div className="flex justify-between items-center">
        <Link to={order.customer_id ? `/customers/${order.customer_id}` : '/customers'} className="flex items-center text-primary hover:underline">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </Link>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setIsEditing(true)}>
            <Pencil className="w-4 h-4 mr-2" /> Edit
          </Button>
          <Button onClick={handlePrint}>
            <Printer className="w-4 h-4 mr-2" /> Print Invoice
          </Button>
        </div>
      </div>

      <div className={`${neumorphismClass} rounded-xl p-8`}>
        <div className={`flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 pb-6 border-b ${settings.darkMode ? 'border-gray-700' : 'border-gray-200'}`}>
          <div>
            <h1 className="text-3xl font-bold">Invoice <span className="text-primary">{order.invoice_number}</span></h1>
            <p className={`text-sm ${settings.darkMode ? 'text-gray-400' : 'text-gray-500'}`}>
              Issued on: {new Date(order.closed_at || order.created_at).toLocaleDateString()} at {new Date(order.closed_at || order.created_at).toLocaleTimeString()}
            </p>
          </div>
          <div className={`mt-4 sm:mt-0 text-sm text-right px-3 py-1.5 rounded-md font-medium ${settings.darkMode ? 'bg-blue-700 text-blue-100' : 'bg-blue-100 text-blue-700'}`}>
            {order.payment_method}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <div className="space-y-3">
            <h2 className="text-xl font-semibold mb-2">Customer Details</h2>
            <div className="flex items-center">
              <User className={`w-5 h-5 mr-3 ${settings.darkMode ? 'text-gray-400' : 'text-gray-600'}`} />
              <span>{order.customer?.name || order.customer_name || 'N/A'}</span>
            </div>
            <div className="flex items-center">
              <Phone className={`w-5 h-5 mr-3 ${settings.darkMode ? 'text-gray-400' : 'text-gray-600'}`} />
              <span>{order.customer?.phone || order.customer_phone || 'N/A'}</span>
            </div>
            <div className="flex items-center">
              <MapPin className={`w-5 h-5 mr-3 ${settings.darkMode ? 'text-gray-400' : 'text-gray-600'}`} />
              <span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full mr-2 ${
                  isTakeaway
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                    : 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                }`}>
                  {isTakeaway ? 'Take Away' : 'Dine In'}
                </span>
                {order.table_name || 'Counter'}
              </span>
            </div>
          </div>
          <div className="space-y-3">
            <h2 className="text-xl font-semibold mb-2">Payment Information</h2>
            <div className="flex items-center">
              <CreditCard className={`w-5 h-5 mr-3 ${settings.darkMode ? 'text-gray-400' : 'text-gray-600'}`} />
              <span>Method: {order.payment_method}</span>
            </div>
            <div className="flex items-center">
              <Hash className={`w-5 h-5 mr-3 ${settings.darkMode ? 'text-gray-400' : 'text-gray-600'}`} />
              <span className="truncate">Invoice: {order.invoice_number}</span>
            </div>
            <div className="flex items-center">
              <Calendar className={`w-5 h-5 mr-3 ${settings.darkMode ? 'text-gray-400' : 'text-gray-600'}`} />
              <span>Date: {new Date(order.closed_at || order.created_at).toLocaleString()}</span>
            </div>
            {order.updated_at && (
              <div className={`flex items-center gap-2 text-sm px-2.5 py-1.5 rounded-md w-fit ${settings.darkMode ? 'bg-amber-900/30 text-amber-300' : 'bg-amber-100 text-amber-800'}`}>
                <Pencil className="w-3.5 h-3.5 shrink-0" />
                <span>Edited &middot; {new Date(order.updated_at).toLocaleString()}</span>
              </div>
            )}
          </div>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-4 flex items-center">
            <ShoppingCart className={`w-5 h-5 mr-3 ${settings.darkMode ? 'text-gray-400' : 'text-gray-600'}`} />
            Items
          </h2>
          <div className="space-y-3">
            {order.order_items.map((item) => (
              <div key={item.id} className={`p-3 rounded-lg flex justify-between items-start gap-3 ${settings.darkMode ? 'bg-gray-700/50' : 'bg-gray-100'}`}>
                {/* min-w-0 + break-words so an item name with no spaces wraps
                    instead of pushing the price out of the card. */}
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">{item.item_name}</p>
                  {item.variant_name && (
                    <p className={`text-xs ${settings.darkMode ? 'text-gray-400' : 'text-gray-500'}`}>{item.variant_name}</p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <p className="whitespace-nowrap">{item.quantity} x {settings.currency.symbol}{item.unit_price.toFixed(2)}</p>
                  <p className="font-medium">{settings.currency.symbol}{item.total_price.toFixed(2)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={`mt-8 pt-6 border-t ${settings.darkMode ? 'border-gray-700' : 'border-gray-200'}`}>
          <div className="space-y-2 text-sm tabular-nums">
            <div className="flex items-baseline justify-between gap-4">
              <span className={settings.darkMode ? 'text-gray-400' : 'text-gray-600'}>Subtotal</span>
              <span>{settings.currency.symbol}{order.subtotal.toFixed(2)}</span>
            </div>
            {order.discount_amount > 0 && (
              <div className="flex items-baseline justify-between gap-4">
                <span className={settings.darkMode ? 'text-gray-400' : 'text-gray-600'}>Discount</span>
                <span>-{settings.currency.symbol}{order.discount_amount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-4">
              <span className={settings.darkMode ? 'text-gray-400' : 'text-gray-600'}>Tax</span>
              <span>{settings.currency.symbol}{order.tax_amount.toFixed(2)}</span>
            </div>
            <div className={`flex items-baseline justify-between gap-4 mt-3 pt-3 border-t font-bold text-base ${settings.darkMode ? 'border-gray-700' : 'border-gray-200'}`}>
              <span>Grand Total</span>
              <span>{settings.currency.symbol}{order.total_amount.toFixed(2)}</span>
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: 'none' }}>
        <Invoice ref={invoiceRef} {...invoiceDataForPrint} />
      </div>

      {isEditing && (
        <EditOrderModal
          order={order}
          settings={settings}
          onClose={() => setIsEditing(false)}
          onSaved={(updated) => setOrder({ ...order, ...updated })}
        />
      )}
    </motion.div>
  );
};

export default OrderDetail;

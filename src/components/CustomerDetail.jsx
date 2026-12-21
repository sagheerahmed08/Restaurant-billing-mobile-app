import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';
import { motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import PrintableInvoiceCopies from '@/components/order/PrintableInvoiceCopies';
import { useAppPrint } from '@/lib/print';
import { usePrinterSettings } from '@/hooks/usePrinterSettings';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import BackButton from '@/components/shared/BackButton';
import CustomerInfoCard from '@/components/customer_detail/CustomerInfoCard';
import CustomerEditModal from '@/components/customer_detail/CustomerEditModal';
import PurchaseHistory from '@/components/customer_detail/PurchaseHistory';

const CustomerDetail = () => {
  const { customerId } = useParams();
  const [customer, setCustomer] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedInvoiceData, setSelectedInvoiceData] = useState(null);
  const [isEditingCustomer, setIsEditingCustomer] = useState(false);
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const { printer } = usePrinterSettings();
  const { isLimited } = useAuth();
  const readOnly = isLimited('customers.manage');
  const navigate = useNavigate();
  const invoiceRef = useRef();

  const handlePrint = useAppPrint(invoiceRef, {
    receiptData: selectedInvoiceData,
    onAfterPrint: () => setSelectedInvoiceData(null),
  });

  const fetchCustomerData = useCallback(async () => {
    setLoading(true);
    try {
      const { data: customerData, error: customerError } = await supabase
        .from('customers')
        .select('*')
        .eq('id', customerId)
        .single();

      if (customerError) {
        if (customerError.code === 'PGRST116') {
          toast({ title: 'Not Found', description: 'Customer not found.', variant: 'destructive' });
          setCustomer(null);
        } else {
          throw customerError;
        }
      } else {
        setCustomer(customerData);
      }

      if (customerData) {
        const { data: ordersData, error: ordersError } = await supabase
          .from('orders')
          .select(`
            *,
            order_items ( * )
          `)
          .eq('customer_id', customerId)
          .eq('status', 'paid')
          .order('closed_at', { ascending: false });
        if (ordersError) throw ordersError;
        setOrders(ordersData);
      }
    } catch (error) {
      console.error('Error fetching customer details:', error);
      toast({ title: 'Error', description: 'Could not fetch customer data.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [customerId, toast]);

  useEffect(() => {
    fetchCustomerData();
  }, [fetchCustomerData]);

  const prepareAndPrintInvoice = (order) => {
    if (!customer) return;
    setSelectedInvoiceData({
      customerInfo: { name: customer.name, phone: customer.phone },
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
    });
  };

  useEffect(() => {
    if (selectedInvoiceData) {
      handlePrint();
    }
  }, [selectedInvoiceData, handlePrint]);

  const handleSaveCustomerDetails = async (id, updatedData) => {
    if (readOnly) return;
    try {
      const { error } = await supabase
        .from('customers')
        .update({ name: updatedData.name, phone: updatedData.phone, email: updatedData.email, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
      toast({ title: "Success", description: "Customer details updated successfully." });
      fetchCustomerData();
    } catch (error) {
      toast({ title: "Error", description: "Failed to update customer details. " + error.message, variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((n) => <div key={n} className="h-24 rounded-2xl bg-muted animate-pulse" />)}
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="rounded-2xl bg-card border border-border p-10 text-center max-w-lg mx-auto">
        <p className="font-semibold">Customer not found</p>
        <p className="text-sm text-muted-foreground mt-1">They may have been deleted.</p>
        <Link to="/customers"><Button variant="outline" className="mt-4">Back to Customers</Button></Link>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      <div className="flex items-center gap-3">
        <BackButton fallback="/customers" label="Back to customers" />
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold tracking-tight truncate">Customer</h1>
          <p className="text-sm text-muted-foreground truncate">Profile and order history</p>
        </div>
      </div>

      {!readOnly && isEditingCustomer && customer && (
        <CustomerEditModal
          customer={customer}
          onSave={handleSaveCustomerDetails}
          onClose={() => setIsEditingCustomer(false)}
        />
      )}

      <CustomerInfoCard
        customer={customer}
        settings={settings}
        onEdit={readOnly ? undefined : () => setIsEditingCustomer(true)}
        orderCount={orders.length}
        totalSpent={orders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0)}
      />

      <PurchaseHistory
        orders={orders}
        settings={settings}
        onPrintInvoice={prepareAndPrintInvoice}
        onViewInvoice={(invoiceNumber) =>
          invoiceNumber && navigate(`/orders/invoice/${encodeURIComponent(invoiceNumber)}`)
        }
      />

      {selectedInvoiceData && (
        <div style={{ display: 'none' }}>
          <PrintableInvoiceCopies ref={invoiceRef} copies={printer.copies} {...selectedInvoiceData} />
        </div>
      )}
    </motion.div>
  );
};

export default CustomerDetail;

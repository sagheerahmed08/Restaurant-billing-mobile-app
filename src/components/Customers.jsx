import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';
import { motion } from 'motion/react';
import { AnimatedList, AnimatedListItem } from '@/components/ui/animated-list';
import { User, Edit, Hash, Trash2, UserPlus, ChevronRight, MoreVertical } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import SearchInput from '@/components/shared/SearchInput';
import BackButton from '@/components/shared/BackButton';
import { useAuth } from '@/contexts/AuthContext';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';

// "Sarah Khan" -> SK, "azeez" -> AZ. Keeps the avatar readable for single names.
const initials = (name = '') => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return parts[0][0] + parts[parts.length - 1][0];
};


const CustomerEditForm = ({ customer, onSave, submitLabel = 'Save Changes' }) => {
  const [formData, setFormData] = useState({ name: customer.name, phone: customer.phone, email: customer.email || '' });
  const { toast } = useToast();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.phone.trim()) {
      toast({ title: "Validation Error", description: "Name and Phone cannot be empty.", variant: "destructive" });
      return;
    }
    onSave(customer.id, formData);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="name" className="block text-sm font-medium text-foreground">Name</label>
        <Input id="name" name="name" value={formData.name} onChange={handleChange} required />
      </div>
      <div>
        <label htmlFor="phone" className="block text-sm font-medium text-foreground">Phone</label>
        <Input id="phone" name="phone" value={formData.phone} onChange={handleChange} required />
      </div>
      <div>
        <label htmlFor="email" className="block text-sm font-medium text-foreground">Email (Optional)</label>
        <Input id="email" name="email" type="email" value={formData.email} onChange={handleChange} />
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">Cancel</Button>
        </DialogClose>
        <Button type="submit">{submitLabel}</Button>
      </DialogFooter>
    </form>
  );
};


const Customers = () => {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [invoiceSearchTerm, setInvoiceSearchTerm] = useState('');
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const navigate = useNavigate();
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [customerToDelete, setCustomerToDelete] = useState(null);
  const [isAdding, setIsAdding] = useState(false);
  const { isLimited } = useAuth();
  const readOnly = isLimited('customers.manage');


  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('customers')
        .select('*, orders(total_amount, status)')
        .order('name', { ascending: true });

      if (error) throw error;

      const customersWithOrderCount = data.map((customer) => {
        const orders = customer.orders || [];
        const paidOrders = orders.filter((o) => o.status === 'paid');
        return {
          ...customer,
          orders_count: paidOrders.length,
          // Only settled orders count as money taken; an open tab isn't spend yet.
          total_spent: paidOrders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0),
        };
      });
      setCustomers(customersWithOrderCount);

    } catch (error) {
      console.error('Error fetching customers:', error);
      toast({ title: 'Error', description: 'Could not fetch customers.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const handleSearchInvoice = async () => {
    if (!invoiceSearchTerm.trim()) {
      toast({ title: 'Info', description: 'Please enter an invoice number to search.', variant: 'default' });
      return;
    }
    navigate(`/orders/invoice/${encodeURIComponent(invoiceSearchTerm.trim())}`);
  };
  
  const handleSaveCustomer = async (customerId, updatedData) => {
    if (readOnly) return;
    try {
      const { error } = await supabase
        .from('customers')
        .update({ 
            name: updatedData.name, 
            phone: updatedData.phone, 
            email: updatedData.email,
            updated_at: new Date().toISOString() 
        })
        .eq('id', customerId);
      if (error) throw error;
      toast({ title: "Success", description: "Customer details updated." });
      setEditingCustomer(null);
      fetchCustomers(); 
    } catch (error) {
      console.error("Error updating customer:", error);
      toast({ title: "Error", description: "Could not update customer details. " + error.message, variant: "destructive" });
    }
  };

  const handleCreateCustomer = async (_id, newData) => {
    if (readOnly) return;
    const { error } = await supabase.from('customers').insert({
      name: newData.name.trim(),
      phone: newData.phone.trim(),
      email: newData.email?.trim() || null,
    });
    if (error) {
      // phone is unique, so a duplicate is the likely failure and worth naming
      toast({
        title: error.code === '23505' ? 'Phone already registered' : 'Error',
        description: error.code === '23505'
          ? 'A customer with that phone number already exists.'
          : error.message,
        variant: 'destructive',
      });
      return;
    }
    toast({ title: 'Customer added', description: `${newData.name} can now be selected on an order.` });
    setIsAdding(false);
    fetchCustomers();
  };

  const handleDeleteCustomer = async (customerId) => {
    if (readOnly) return;
    try {
      const { data: orders, error: checkError } = await supabase
        .from('orders')
        .select('id')
        .eq('customer_id', customerId)
        .limit(1);

      if (checkError) throw checkError;

      if (orders && orders.length > 0) {
        toast({
          title: "Deletion Prevented",
          description: "This customer has existing order records and cannot be deleted.",
          variant: "destructive",
          duration: 7000,
        });
        setCustomerToDelete(null);
        return;
      }

      const { error: deleteError } = await supabase
        .from('customers')
        .delete()
        .eq('id', customerId);

      if (deleteError) throw deleteError;
      toast({ title: "Success", description: "Customer deleted successfully." });
      fetchCustomers();
    } catch (error) {
      toast({ title: "Error", description: "Failed to delete customer: " + error.message, variant: "destructive" });
    }
    setCustomerToDelete(null);
  };


  const filteredCustomers = customers.filter(customer =>
    (customer.name && customer.name.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (customer.phone && customer.phone.includes(searchTerm)) ||
    (customer.email && customer.email.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((n) => <div key={n} className="h-20 rounded-2xl bg-muted animate-pulse" />)}
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4 flex flex-col grow">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton fallback="/settings" label="Back" />
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight">Customers</h1>
            <p className="text-sm text-muted-foreground">
              {customers.length} customer{customers.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        {!readOnly && (
          <Button className="h-10 rounded-xl shrink-0" onClick={() => setIsAdding(true)}>
            <UserPlus className="w-4 h-4 mr-1.5" /> Add
          </Button>
        )}
      </div>

      <SearchInput
        value={searchTerm}
        onChange={setSearchTerm}
        placeholder="Search customers by name, phone, or email"
        inputClassName="h-11 rounded-xl bg-card"
      />

      {/* Jumping straight to a known invoice number, kept from the old page. */}
      <div className="flex gap-2">
        <SearchInput
          value={invoiceSearchTerm}
          onChange={setInvoiceSearchTerm}
          placeholder="Go to invoice number…"
          className="flex-1"
          inputClassName="h-10 rounded-xl bg-card text-sm"
        />
        <Button variant="outline" className="h-10 rounded-xl shrink-0" onClick={handleSearchInvoice} aria-label="Open invoice">
          <Hash className="w-4 h-4" />
        </Button>
      </div>

      {filteredCustomers.length === 0 ? (
        <div className="rounded-2xl bg-card border border-border p-10 text-center grow flex flex-col items-center justify-center">
          <User className="w-10 h-10 mx-auto text-primary/50 mb-3" />
          <p className="font-semibold">{customers.length === 0 ? 'No customers yet' : 'No customers found'}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {customers.length === 0
              ? 'Customers are saved automatically when you take a phone number at settlement.'
              : 'Try a different name, phone or email.'}
          </p>
          {searchTerm && (
            <Button variant="outline" className="mt-4" onClick={() => setSearchTerm('')}>Clear search</Button>
          )}
        </div>
      ) : (
        <AnimatedList className="space-y-2">
          {filteredCustomers.map((customer) => (
            <AnimatedListItem key={customer.id} className="rounded-2xl bg-card border border-border shadow-sm flex items-center">
              <Link to={`/customers/${customer.id}`} className="flex items-center gap-3 flex-1 min-w-0 p-3">
                <span className="w-10 h-10 shrink-0 rounded-full bg-primary/10 text-primary text-sm font-bold flex items-center justify-center uppercase">
                  {initials(customer.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm truncate">{customer.name}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {customer.phone}{customer.email ? ` · ${customer.email}` : ''}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                    {customer.orders_count} order{customer.orders_count === 1 ? '' : 's'}
                    {customer.total_spent > 0 && ` · ${settings.currency.symbol}${customer.total_spent.toFixed(2)} spent`}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
              </Link>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="tap-safe w-9 h-9 mr-2 rounded-xl flex items-center justify-center text-muted-foreground shrink-0 active:bg-muted"
                    aria-label={`Actions for ${customer.name}`}
                    disabled={readOnly}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setEditingCustomer(customer)}>
                    <Edit className="w-4 h-4 mr-2" /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => setCustomerToDelete(customer)}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="w-4 h-4 mr-2" /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </AnimatedListItem>
          ))}
        </AnimatedList>
      )}

      <AlertDialog open={Boolean(customerToDelete)} onOpenChange={(open) => { if (!open) setCustomerToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{customerToDelete?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This can't be undone, and only works if the customer has no orders — their invoices
              have to keep pointing at someone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => handleDeleteCustomer(customerToDelete.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isAdding} onOpenChange={setIsAdding}>
        <DialogContent className="sm:max-w-[425px] rounded-2xl">
          <DialogHeader>
            <DialogTitle>Add Customer</DialogTitle>
            <DialogDescription>They become selectable on the next order you settle.</DialogDescription>
          </DialogHeader>
          <CustomerEditForm
            customer={{ id: null, name: '', phone: '', email: '' }}
            onClose={() => setIsAdding(false)}
            onSave={handleCreateCustomer}
            submitLabel="Add Customer"
          />
        </DialogContent>
      </Dialog>

      {editingCustomer && (
        <Dialog open={!!editingCustomer} onOpenChange={() => setEditingCustomer(null)}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Edit Customer</DialogTitle>
              <DialogDescription>
                Update the details for {editingCustomer.name}. Click save when you're done.
              </DialogDescription>
            </DialogHeader>
            <CustomerEditForm 
              customer={editingCustomer} 
              onClose={() => setEditingCustomer(null)}
              onSave={handleSaveCustomer}
            />
          </DialogContent>
        </Dialog>
      )}
    </motion.div>
  );
};

export default Customers;

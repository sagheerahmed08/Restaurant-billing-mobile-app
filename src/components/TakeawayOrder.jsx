import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Minus, Plus, Search, ShoppingBag } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMenu } from '@/hooks/useMenu';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useToast } from '@/components/ui/use-toast';

const TakeawayOrder = () => {
  const navigate = useNavigate();
  const { menuItems, loading } = useMenu();
  const { settings } = useShopSettings();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [saving, setSaving] = useState(false);

  const visibleItems = useMemo(() => menuItems.filter((item) => item.is_available && item.name.toLowerCase().includes(search.toLowerCase())), [menuItems, search]);
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const tax = subtotal * Number(settings.taxRate || 0);
  const total = subtotal + tax;

  const changeQty = (item, delta) => setCart((current) => {
    const found = current.find((entry) => entry.id === item.id);
    if (!found && delta > 0) return [...current, { id: item.id, name: item.name, price: Number(item.price), quantity: 1 }];
    return current.map((entry) => entry.id === item.id ? { ...entry, quantity: entry.quantity + delta } : entry).filter((entry) => entry.quantity > 0);
  });

  const createOrder = async () => {
    if (!cart.length) return toast({ title: 'Add an item first', description: 'A takeaway order needs at least one menu item.', variant: 'destructive' });
    setSaving(true);
    const invoiceNumber = `TA-${Date.now()}`;
    try {
      let customerId = null;
      if (customerPhone.trim()) {
        const { data: existing, error: customerReadError } = await supabase.from('customers').select('id').eq('phone', customerPhone.trim()).maybeSingle();
        if (customerReadError) throw customerReadError;
        if (existing) customerId = existing.id;
        else {
          const { data: created, error: customerError } = await supabase.from('customers').insert({ name: customerName.trim() || 'Walk-in customer', phone: customerPhone.trim() }).select('id').single();
          if (customerError) throw customerError;
          customerId = created.id;
        }
      }
      const { data: order, error: orderError } = await supabase.from('orders').insert({ order_type: 'takeaway', fulfillment_status: 'preparing', status: 'open', invoice_number: invoiceNumber, customer_id: customerId, customer_name: customerName.trim() || 'Walk-in customer', customer_phone: customerPhone.trim() || null, subtotal, tax_amount: tax, total_amount: total }).select('id').single();
      if (orderError) throw orderError;
      const { error: itemsError } = await supabase.from('order_items').insert(cart.map((item) => ({ order_id: order.id, menu_item_id: item.id, item_name: item.name, unit_price: item.price, quantity: item.quantity, total_price: item.price * item.quantity })));
      if (itemsError) { await supabase.from('orders').delete().eq('id', order.id); throw itemsError; }
      toast({ title: 'Takeaway created', description: `${invoiceNumber} is now preparing.` });
      navigate('/takeaway');
    } catch (error) {
      toast({ title: 'Couldn’t create order', description: error.message, variant: 'destructive' });
    } finally { setSaving(false); }
  };

  return <div className="space-y-5">
    <div className="flex items-center gap-3"><button onClick={() => navigate('/takeaway')} aria-label="Back to takeaway" className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center shadow-sm"><ArrowLeft className="w-4 h-4" /></button><div><h1 className="text-[25px] font-bold">New Takeaway</h1><p className="text-sm text-muted-foreground">Build an order for pickup</p></div></div>
    <div className="rounded-2xl bg-card border border-border p-4 space-y-3"><p className="font-semibold text-sm">Customer <span className="text-muted-foreground font-normal">(optional)</span></p><div className="grid grid-cols-2 gap-2"><Input value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Name / Walk-in" /><Input value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="Phone" inputMode="tel" /></div></div>
    <div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} className="pl-10 h-11 rounded-xl" placeholder="Search menu items..." /></div>
    <div className="space-y-2">{loading && <div className="h-20 rounded-2xl bg-muted animate-pulse" />}{!loading && visibleItems.map((item) => { const quantity = cart.find((entry) => entry.id === item.id)?.quantity || 0; return <div key={item.id} className="rounded-2xl bg-card border border-border p-3 flex items-center gap-3">{item.image_url
      ? <img src={item.image_url} alt="" loading="lazy" className="w-11 h-11 shrink-0 rounded-xl object-cover border border-border" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
      : <div className="w-11 h-11 shrink-0 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center"><ShoppingBag className="w-5 h-5" /></div>}<div className="min-w-0 flex-1"><p className="font-semibold text-sm truncate">{item.name}</p><p className="text-sm text-muted-foreground">{settings.currency.symbol}{Number(item.price).toFixed(2)}</p></div><div className="flex items-center gap-2"><button aria-label={`Remove ${item.name}`} onClick={() => changeQty(item, -1)} disabled={!quantity} className="w-9 h-9 rounded-xl border border-border flex items-center justify-center disabled:opacity-40"><Minus className="w-4 h-4" /></button><span className="w-4 text-center text-sm font-bold">{quantity}</span><button aria-label={`Add ${item.name}`} onClick={() => changeQty(item, 1)} className="w-9 h-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center"><Plus className="w-4 h-4" /></button></div></div>; })}</div>
    <div className="sticky bottom-24 rounded-2xl bg-card border border-border shadow-lg p-4 space-y-2"><div className="flex justify-between text-sm text-muted-foreground"><span>{cart.reduce((sum, item) => sum + item.quantity, 0)} items</span><span>Subtotal {settings.currency.symbol}{subtotal.toFixed(2)}</span></div><div className="flex justify-between text-sm text-muted-foreground"><span>Tax</span><span>{settings.currency.symbol}{tax.toFixed(2)}</span></div><div className="flex justify-between font-bold pt-1"><span>Total</span><span>{settings.currency.symbol}{total.toFixed(2)}</span></div><Button className="w-full h-11 mt-2" onClick={createOrder} disabled={saving}>{saving ? 'Creating…' : 'Create Order'}</Button></div>
  </div>;
};

export default TakeawayOrder;

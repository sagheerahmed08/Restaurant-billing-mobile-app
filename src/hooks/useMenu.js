import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';

export const useMenu = () => {
  const [menuItems, setMenuItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const hasLoaded = useRef(false);

  const fetchMenu = useCallback(async () => {
    if (!hasLoaded.current) setLoading(true);
    try {
      const [itemsRes, categoriesRes] = await Promise.all([
        supabase
          .from('menu_items')
          .select('*, menu_item_variants (id, name, price)')
          .order('name', { ascending: true }),
        supabase
          .from('menu_categories')
          .select('*')
          .order('sort_order', { ascending: true }),
      ]);

      if (itemsRes.error) throw itemsRes.error;
      if (categoriesRes.error) throw categoriesRes.error;

      setMenuItems(itemsRes.data || []);
      setCategories(categoriesRes.data || []);
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to load menu: ' + error.message, variant: 'destructive' });
      setMenuItems([]);
      setCategories([]);
    } finally {
      hasLoaded.current = true;
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchMenu();

    const channel = supabase
      .channel('menu_realtime_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, fetchMenu)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_item_variants' }, fetchMenu)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_categories' }, fetchMenu)
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [fetchMenu]);

  const addCategory = async (name) => {
    const { data, error } = await supabase
      .from('menu_categories')
      .insert({ name: name.trim(), sort_order: categories.length })
      .select()
      .single();
    if (error) {
      toast({
        title: error.code === '23505' ? 'Category Exists' : 'Error',
        description: error.code === '23505' ? `"${name}" already exists.` : error.message,
        variant: 'destructive',
      });
      throw error;
    }
    await fetchMenu();
    return data;
  };

  const deleteCategory = async (name) => {
    const inUse = menuItems.some((item) => item.category === name);
    if (inUse) {
      toast({ title: 'In Use', description: `"${name}" is used by menu items and can't be deleted.`, variant: 'destructive' });
      return false;
    }
    const { error } = await supabase.from('menu_categories').delete().eq('name', name);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
      throw error;
    }
    await fetchMenu();
    return true;
  };

  const addMenuItem = async (itemData, variants) => {
    try {
      const { data: item, error: itemError } = await supabase
        .from('menu_items')
        .insert([{
          name: itemData.name,
          category: itemData.category,
          price: itemData.price,
          description: itemData.description || null,
          image_url: itemData.image_url || null,
          is_available: itemData.is_available ?? true,
        }])
        .select()
        .single();
      if (itemError) throw itemError;

      if (item && variants && variants.length > 0) {
        const { error: variantsError } = await supabase
          .from('menu_item_variants')
          .insert(variants.map((v) => ({ menu_item_id: item.id, name: v.name, price: v.price })));
        if (variantsError) throw variantsError;
      }
      await fetchMenu();
      return item;
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to add item: ' + error.message, variant: 'destructive' });
      throw error;
    }
  };

  const updateMenuItem = async (itemData, variants) => {
    try {
      const { data: updated, error: itemError } = await supabase
        .from('menu_items')
        .update({
          name: itemData.name,
          category: itemData.category,
          price: itemData.price,
          description: itemData.description || null,
          image_url: itemData.image_url || null,
          is_available: itemData.is_available ?? true,
        })
        .eq('id', itemData.id)
        .select()
        .single();
      if (itemError) throw itemError;

      if (updated && variants) {
        await supabase.from('menu_item_variants').delete().eq('menu_item_id', updated.id);
        if (variants.length > 0) {
          const { error: variantsError } = await supabase
            .from('menu_item_variants')
            .insert(variants.map((v) => ({ menu_item_id: updated.id, name: v.name, price: v.price })));
          if (variantsError) throw variantsError;
        }
      }
      await fetchMenu();
      return updated;
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to update item: ' + error.message, variant: 'destructive' });
      throw error;
    }
  };

  const deleteMenuItem = async (itemId) => {
    try {
      const { data: usedInOrders, error: checkError } = await supabase
        .from('order_items')
        .select('id')
        .eq('menu_item_id', itemId)
        .limit(1);
      if (checkError) throw checkError;

      if (usedInOrders && usedInOrders.length > 0) {
        toast({
          title: 'Deletion Prevented',
          description: 'This item is part of existing orders. Mark it unavailable instead.',
          variant: 'destructive',
          duration: 7000,
        });
        return false;
      }

      const { error } = await supabase.from('menu_items').delete().eq('id', itemId);
      if (error) throw error;
      await fetchMenu();
      return true;
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to delete item: ' + error.message, variant: 'destructive' });
      throw error;
    }
  };

  const toggleAvailability = async (itemId, isAvailable) => {
    const { error } = await supabase.from('menu_items').update({ is_available: isAvailable }).eq('id', itemId);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
      return;
    }
    await fetchMenu();
  };

  return {
    menuItems,
    categories,
    loading,
    fetchMenu,
    addCategory,
    deleteCategory,
    addMenuItem,
    updateMenuItem,
    deleteMenuItem,
    toggleAvailability,
  };
};

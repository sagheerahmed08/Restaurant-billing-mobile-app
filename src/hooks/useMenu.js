import { useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';
import { sortMenuCategories } from '@/lib/menuCategories';
import { prewarmDishImages, readMenuSnapshot, saveMenuSnapshot } from '@/lib/appCache';

const MENU_QUERY_KEY = ['menu'];

const fetchMenuFromDb = async () => {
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

  const result = {
    menuItems: itemsRes.data || [],
    categories: sortMenuCategories(categoriesRes.data || []),
  };
  saveMenuSnapshot({ ...result, savedAt: Date.now() });
  void prewarmDishImages(result.menuItems).catch(() => {});
  return result;
};

export const useMenu = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading: loading, error, refetch } = useQuery({
    queryKey: MENU_QUERY_KEY,
    queryFn: fetchMenuFromDb,
    initialData: () => readMenuSnapshot() ?? undefined,
    initialDataUpdatedAt: () => readMenuSnapshot()?.savedAt,
  });

  useEffect(() => {
    if (error && !data?.menuItems?.length) {
      toast({ title: 'Error', description: 'Failed to load menu: ' + error.message, variant: 'destructive' });
    }
  }, [error, data?.menuItems?.length, toast]);

  const menuItems = data?.menuItems || [];
  const categories = data?.categories || [];
  const fetchMenu = useCallback(() => refetch(), [refetch]);

  useEffect(() => {
    const channel = supabase
      .channel('menu_realtime_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, () => {
        queryClient.invalidateQueries({ queryKey: MENU_QUERY_KEY });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_item_variants' }, () => {
        queryClient.invalidateQueries({ queryKey: MENU_QUERY_KEY });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_categories' }, () => {
        queryClient.invalidateQueries({ queryKey: MENU_QUERY_KEY });
      })
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [queryClient]);

  const addCategory = async (name) => {
    const { data: created, error: insertError } = await supabase
      .from('menu_categories')
      .insert({ name: name.trim(), sort_order: categories.length })
      .select()
      .single();
    if (insertError) {
      toast({
        title: insertError.code === '23505' ? 'Category Exists' : 'Error',
        description: insertError.code === '23505' ? `"${name}" already exists.` : insertError.message,
        variant: 'destructive',
      });
      throw insertError;
    }
    await queryClient.invalidateQueries({ queryKey: MENU_QUERY_KEY });
    return created;
  };

  const deleteCategory = async (name) => {
    const inUse = menuItems.some((item) => item.category === name);
    if (inUse) {
      toast({ title: 'In Use', description: `"${name}" is used by menu items and can't be deleted.`, variant: 'destructive' });
      return false;
    }
    const { error: deleteError } = await supabase.from('menu_categories').delete().eq('name', name);
    if (deleteError) {
      toast({ title: 'Error', description: deleteError.message, variant: 'destructive' });
      throw deleteError;
    }
    await queryClient.invalidateQueries({ queryKey: MENU_QUERY_KEY });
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
      await queryClient.invalidateQueries({ queryKey: MENU_QUERY_KEY });
      return item;
    } catch (err) {
      toast({ title: 'Error', description: 'Failed to add item: ' + err.message, variant: 'destructive' });
      throw err;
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
        const { error: deleteVariantsError } = await supabase
          .from('menu_item_variants')
          .delete()
          .eq('menu_item_id', updated.id);
        if (deleteVariantsError) throw deleteVariantsError;
        if (variants.length > 0) {
          const { error: variantsError } = await supabase
            .from('menu_item_variants')
            .insert(variants.map((v) => ({ menu_item_id: updated.id, name: v.name, price: v.price })));
          if (variantsError) throw variantsError;
        }
      }
      await queryClient.invalidateQueries({ queryKey: MENU_QUERY_KEY });
      return updated;
    } catch (err) {
      toast({ title: 'Error', description: 'Failed to update item: ' + err.message, variant: 'destructive' });
      throw err;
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

      const { error: deleteError } = await supabase.from('menu_items').delete().eq('id', itemId);
      if (deleteError) throw deleteError;
      await queryClient.invalidateQueries({ queryKey: MENU_QUERY_KEY });
      return true;
    } catch (err) {
      toast({ title: 'Error', description: 'Failed to delete item: ' + err.message, variant: 'destructive' });
      throw err;
    }
  };

  const toggleAvailability = async (itemId, isAvailable) => {
    const { error: updateError } = await supabase.from('menu_items').update({ is_available: isAvailable }).eq('id', itemId);
    if (updateError) {
      toast({ title: 'Error', description: updateError.message, variant: 'destructive' });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: MENU_QUERY_KEY });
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

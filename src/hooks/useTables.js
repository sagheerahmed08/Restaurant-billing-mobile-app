import { useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';

const TABLES_QUERY_KEY = ['tables'];

const fetchTablesFromDb = async () => {
  const [tablesRes, openOrdersRes] = await Promise.all([
    supabase.from('restaurant_tables').select('*').order('name', { ascending: true }),
    // subtotal, not total_amount: total_amount is only written when the bill is
    // settled, so a running order reports it as 0. subtotal is rewritten on
    // every add, quantity change and removal, so it is the live figure.
    supabase
      .from('orders')
      .select('id, table_id, subtotal, total_amount, created_at, order_items(quantity)')
      .eq('status', 'open'),
  ]);
  if (tablesRes.error) throw tablesRes.error;
  if (openOrdersRes.error) throw openOrdersRes.error;

  const openOrderByTable = {};
  (openOrdersRes.data || []).forEach((o) => { openOrderByTable[o.table_id] = o; });

  return (tablesRes.data || []).map((t) => ({ ...t, openOrder: openOrderByTable[t.id] || null }));
};

export const useTables = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: tables = [], isLoading: loading, error, refetch } = useQuery({
    queryKey: TABLES_QUERY_KEY,
    queryFn: fetchTablesFromDb,
  });

  useEffect(() => {
    if (error) {
      toast({ title: 'Error', description: 'Failed to load tables: ' + error.message, variant: 'destructive' });
    }
  }, [error, toast]);

  const fetchTables = useCallback(() => refetch(), [refetch]);

  useEffect(() => {
    const channel = supabase
      .channel('tables_realtime_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_tables' }, () => {
        queryClient.invalidateQueries({ queryKey: TABLES_QUERY_KEY });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        queryClient.invalidateQueries({ queryKey: TABLES_QUERY_KEY });
      })
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [queryClient]);

  const addTable = async (name, capacity = 4) => {
    const { error: insertError } = await supabase.from('restaurant_tables').insert({ name: name.trim(), capacity });
    if (insertError) {
      toast({
        title: insertError.code === '23505' ? 'Table Exists' : 'Error',
        description: insertError.code === '23505' ? `"${name}" already exists.` : insertError.message,
        variant: 'destructive',
      });
      throw insertError;
    }
    await queryClient.invalidateQueries({ queryKey: TABLES_QUERY_KEY });
  };

  const deleteTable = async (tableId) => {
    const table = tables.find((t) => t.id === tableId);
    if (table?.openOrder) {
      toast({ title: 'Table Occupied', description: 'Settle the open bill before removing this table.', variant: 'destructive' });
      return false;
    }
    const { error: deleteError } = await supabase.from('restaurant_tables').delete().eq('id', tableId);
    if (deleteError) {
      toast({ title: 'Error', description: deleteError.message, variant: 'destructive' });
      throw deleteError;
    }
    await queryClient.invalidateQueries({ queryKey: TABLES_QUERY_KEY });
    return true;
  };

  const setTableStatus = async (tableId, status) => {
    const { error: updateError } = await supabase.from('restaurant_tables').update({ status }).eq('id', tableId);
    if (updateError) {
      toast({ title: 'Error', description: updateError.message, variant: 'destructive' });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: TABLES_QUERY_KEY });
  };

  return { tables, loading, fetchTables, addTable, deleteTable, setTableStatus };
};

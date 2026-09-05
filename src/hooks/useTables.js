import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';

export const useTables = () => {
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const fetchTables = useCallback(async () => {
    setLoading(true);
    try {
      const [tablesRes, openOrdersRes] = await Promise.all([
        supabase.from('restaurant_tables').select('*').order('name', { ascending: true }),
        supabase.from('orders').select('id, table_id, total_amount, created_at').eq('status', 'open'),
      ]);
      if (tablesRes.error) throw tablesRes.error;
      if (openOrdersRes.error) throw openOrdersRes.error;

      const openOrderByTable = {};
      (openOrdersRes.data || []).forEach((o) => { openOrderByTable[o.table_id] = o; });

      setTables((tablesRes.data || []).map((t) => ({ ...t, openOrder: openOrderByTable[t.id] || null })));
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to load tables: ' + error.message, variant: 'destructive' });
      setTables([]);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchTables();
    const channel = supabase
      .channel('tables_realtime_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_tables' }, fetchTables)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, fetchTables)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [fetchTables]);

  const addTable = async (name, capacity = 4) => {
    const { error } = await supabase.from('restaurant_tables').insert({ name: name.trim(), capacity });
    if (error) {
      toast({
        title: error.code === '23505' ? 'Table Exists' : 'Error',
        description: error.code === '23505' ? `"${name}" already exists.` : error.message,
        variant: 'destructive',
      });
      throw error;
    }
    await fetchTables();
  };

  const deleteTable = async (tableId) => {
    const table = tables.find((t) => t.id === tableId);
    if (table?.openOrder) {
      toast({ title: 'Table Occupied', description: 'Settle the open bill before removing this table.', variant: 'destructive' });
      return false;
    }
    const { error } = await supabase.from('restaurant_tables').delete().eq('id', tableId);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
      throw error;
    }
    await fetchTables();
    return true;
  };

  const setTableStatus = async (tableId, status) => {
    const { error } = await supabase.from('restaurant_tables').update({ status }).eq('id', tableId);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
      return;
    }
    await fetchTables();
  };

  return { tables, loading, fetchTables, addTable, deleteTable, setTableStatus };
};

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import MainContentTabs from '@/components/dashboard/MainContentTabs';
import { getStartAndEndDatesForFilter } from '@/utils/dateUtils';

const Reports = () => {
  const navigate = useNavigate();
  const { settings } = useShopSettings();

  const [soldItems, setSoldItems] = useState([]);
  const [loadingSoldItems, setLoadingSoldItems] = useState(false);
  const [totalSalesValue, setTotalSalesValue] = useState(0);

  const [salesFilter, setSalesFilter] = useState({ type: 'today', label: 'Today' });
  const [customDate, setCustomDate] = useState(new Date().toISOString().split('T')[0]);
  const [customMonth, setCustomMonth] = useState(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`);
  const [customYear, setCustomYear] = useState(new Date().getFullYear().toString());

  const fetchSoldItems = useCallback(async () => {
    setLoadingSoldItems(true);

    const { startDate, endDate } = getStartAndEndDatesForFilter(salesFilter.type, {
      customDate,
      customMonth,
      customYear
    });

    let query = supabase
      .from('order_items')
      .select(`
        quantity,
        unit_price,
        item_name,
        variant_name,
        orders!inner (status, closed_at)
      `)
      .eq('orders.status', 'paid');

    if (startDate && endDate) {
      query = query.filter('orders.closed_at', 'gte', startDate.toISOString())
                   .filter('orders.closed_at', 'lte', endDate.toISOString());
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching sold items:', error);
      setSoldItems([]);
      setTotalSalesValue(0);
    } else {
      const aggregatedItems = data.reduce((acc, item) => {
        const key = `${item.item_name}-${item.variant_name || 'N/A'}`;
        if (!acc[key]) {
          acc[key] = {
            name: item.item_name,
            variant: item.variant_name,
            quantity: 0,
            totalValue: 0
          };
        }
        acc[key].quantity += item.quantity;
        acc[key].totalValue += item.quantity * item.unit_price;
        return acc;
      }, {});
      const currentSoldItems = Object.values(aggregatedItems).sort((a, b) => b.quantity - a.quantity);
      setSoldItems(currentSoldItems);
      setTotalSalesValue(currentSoldItems.reduce((sum, item) => sum + item.totalValue, 0));
    }
    setLoadingSoldItems(false);
  }, [salesFilter, customDate, customMonth, customYear]);

  useEffect(() => {
    fetchSoldItems();
  }, [fetchSoldItems]);

  return (
    <div>
      <div className="flex items-center gap-3 mb-5">
        <button
          onClick={() => navigate('/')}
          aria-label="Back to Dashboard"
          className="shrink-0 w-10 h-10 rounded-full bg-card border border-border shadow-sm flex items-center justify-center active:scale-95 transition-transform"
        >
          <ArrowLeft className="w-4.5 h-4.5 text-foreground" />
        </button>
        <h1 className="text-[22px] font-bold tracking-tight text-foreground">Reports</h1>
      </div>

      <MainContentTabs
        soldItems={soldItems}
        loadingSoldItems={loadingSoldItems}
        totalSalesValue={totalSalesValue}
        salesFilter={salesFilter}
        setSalesFilter={setSalesFilter}
        customDate={customDate}
        setCustomDate={setCustomDate}
        customMonth={customMonth}
        setCustomMonth={setCustomMonth}
        customYear={customYear}
        setCustomYear={setCustomYear}
        settings={settings}
      />
    </div>
  );
};

export default Reports;


import React from 'react';
import InfoTabs from '@/components/dashboard/InfoTabs';
import SoldItemsReport from '@/components/dashboard/SoldItemsReport';
import { useShopSettings } from '@/contexts/ShopSettingsContext';


const MainContentTabs = ({
  soldItems,
  loadingSoldItems,
  totalSalesValue,
  salesFilter,
  setSalesFilter,
  customDate,
  setCustomDate,
  customMonth,
  setCustomMonth,
  customYear,
  setCustomYear,
}) => {
  const { settings } = useShopSettings();

  return (
    <div className="rounded-[22px] p-4 bg-card border border-border/70 shadow-sm">
      <InfoTabs
        salesFilter={salesFilter}
        setSalesFilter={setSalesFilter}
        customDate={customDate}
        setCustomDate={setCustomDate}
        customMonth={customMonth}
        setCustomMonth={setCustomMonth}
        customYear={customYear}
        setCustomYear={setCustomYear}
      />

      <SoldItemsReport
        soldItems={soldItems}
        loadingSoldItems={loadingSoldItems}
        totalSalesValue={totalSalesValue}
        salesFilterLabel={salesFilter.label}
        settings={settings}
      />
    </div>
  );
};

export default MainContentTabs;

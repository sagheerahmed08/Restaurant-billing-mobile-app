import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Trash2, LayoutGrid, Users, Receipt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useTables } from '@/hooks/useTables';
import PageHeader from '@/components/shared/PageHeader';
import FilterPills from '@/components/shared/FilterPills';
import StatusBadge from '@/components/shared/StatusBadge';
import { useAuth } from '@/contexts/AuthContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

// A table's state is a place in the room, so it reads as colour on the card
// itself rather than as a chip in a list.
const STATUS_STYLES = {
  free: {
    label: 'Free',
    card: 'border-emerald-300 dark:border-emerald-800',
    badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  occupied: {
    label: 'Occupied',
    card: 'border-amber-300 dark:border-amber-700',
    badge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  bill_requested: {
    label: 'Bill Requested',
    card: 'border-red-300 dark:border-red-800',
    badge: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
    dot: 'bg-red-500',
  },
};

const Tables = () => {
  const { tables, loading, addTable, deleteTable } = useTables();
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const navigate = useNavigate();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableCapacity, setNewTableCapacity] = useState('4');
  const [filter, setFilter] = useState('all');
  const [pendingDelete, setPendingDelete] = useState(null);
  const { can } = useAuth();
  const mayManageTables = can('tables.manage');

  const counts = useMemo(() => ({
    all: tables.length,
    free: tables.filter((t) => t.status === 'free').length,
    occupied: tables.filter((t) => t.status === 'occupied').length,
    bill_requested: tables.filter((t) => t.status === 'bill_requested').length,
  }), [tables]);

  const visible = useMemo(
    () => (filter === 'all' ? tables : tables.filter((t) => t.status === filter)),
    [tables, filter]
  );

  const openAddDialog = () => {
    setNewTableName(`Table ${tables.length + 1}`);
    setNewTableCapacity('4');
    setIsAddOpen(true);
  };

  const handleAddTable = async () => {
    if (!newTableName.trim()) {
      toast({ title: 'Name required', description: 'Give the table a name or number.', variant: 'destructive' });
      return;
    }
    const capacity = parseInt(newTableCapacity, 10);
    if (!Number.isFinite(capacity) || capacity < 1) {
      toast({ title: 'Invalid capacity', description: 'Capacity must be at least 1 seat.', variant: 'destructive' });
      return;
    }
    try {
      await addTable(newTableName, capacity);
      setIsAddOpen(false);
      toast({ title: 'Table Added', description: `${newTableName} is ready.` });
    } catch {
      // toast already shown by hook
    }
  };

  const handleDeleteTable = async (table) => {
    const success = await deleteTable(table.id);
    if (success) toast({ title: 'Table Removed', description: `${table.name} has been removed.` });
    setPendingDelete(null);
  };

  return (
    <div className="space-y-4 flex flex-col grow">
      <PageHeader
        title="Tables"
        subtitle="Tap a table to take or settle its order"
        actionLabel={mayManageTables ? 'Add Table' : undefined}
        onAction={mayManageTables ? openAddDialog : undefined}
      />

      <FilterPills
        ariaLabel="Table status"
        value={filter}
        onChange={setFilter}
        compact
        options={[
          { value: 'all', label: 'All', count: counts.all, tone: 'blue' },
          { value: 'free', label: 'Free', count: counts.free, tone: 'green' },
          { value: 'occupied', label: 'Occupied', count: counts.occupied, tone: 'amber' },
          // Shortened so all four fit one line at 375px; the cards spell the
          // status out in full.
          { value: 'bill_requested', label: 'Bill Req', count: counts.bill_requested, tone: 'red' },
        ]}
      />

      {loading && (
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4, 5, 6].map((n) => <div key={n} className="h-28 rounded-2xl bg-muted animate-pulse" />)}
        </div>
      )}

      {!loading && visible.length === 0 && (
        <div className="rounded-2xl bg-card border border-border p-10 text-center grow flex flex-col items-center justify-center">
          <LayoutGrid className="w-10 h-10 mx-auto text-primary/50 mb-3" />
          <p className="font-semibold">{tables.length === 0 ? 'No tables yet' : 'No tables in this state'}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {tables.length === 0 ? 'Add your first table to start taking orders.' : 'Try another filter.'}
          </p>
          {tables.length === 0 && mayManageTables ? (
            <Button className="mt-4" onClick={openAddDialog}>
              <Plus className="w-4 h-4 mr-2" /> Add Your First Table
            </Button>
          ) : (
            <Button variant="outline" className="mt-4" onClick={() => setFilter('all')}>Show all tables</Button>
          )}
        </div>
      )}

      {!loading && visible.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <AnimatePresence initial={false}>
            {visible.map((table) => {
              const style = STATUS_STYLES[table.status] || STATUS_STYLES.free;
              return (
                <motion.button
                  key={table.id}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.12 }}
                  onClick={() => navigate(`/tables/${table.id}`)}
                  className={`relative text-left rounded-2xl bg-card border-2 ${style.card} shadow-sm p-4 min-h-[112px] flex flex-col active:scale-[.98] transition-transform`}
                >
                  {table.status === 'free' && mayManageTables && (
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={`Remove ${table.name}`}
                      onClick={(event) => { event.stopPropagation(); setPendingDelete(table); }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          event.stopPropagation();
                          setPendingDelete(table);
                        }
                      }}
                      className="absolute top-2 right-2 p-1.5 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer tap-safe-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </span>
                  )}

                  <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                    <p className="font-bold text-base truncate pr-6">{table.name}</p>
                  </div>

                  {table.capacity ? (
                    <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                      <Users className="w-3 h-3" /> {table.capacity} seat{table.capacity === 1 ? '' : 's'}
                    </p>
                  ) : null}

                  <div className="mt-auto pt-2">
                    <span className={`inline-block text-[10px] px-2 py-0.5 rounded-full font-bold ${style.badge}`}>
                      {style.label}
                    </span>
                    {table.openOrder && (() => {
                      // Running total including tax, so the card agrees with the
                      // figure on the order screen. A discount is only applied at
                      // settlement, so this is an estimate until then.
                      const sub = Number(table.openOrder.subtotal || 0);
                      const live = sub * (1 + Number(settings.taxRate || 0));
                      // Sum quantities: two of one dish is two items, not one line.
                      const lines = (table.openOrder.order_items || []).reduce((n, i) => n + (i.quantity || 0), 0);
                      return (
                        <div className="mt-1.5">
                          <p className="text-sm font-bold tabular-nums flex items-center gap-1">
                            <Receipt className="w-3.5 h-3.5 text-muted-foreground" />
                            {settings.currency.symbol}{live.toFixed(2)}
                          </p>
                          {lines > 0 && (
                            <p className="text-[10px] text-muted-foreground">
                              {lines} item{lines === 1 ? '' : 's'} · running
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </motion.button>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-[400px] rounded-2xl">
          <DialogHeader>
            <DialogTitle>Add Table</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="tableName">Table Name / Number</Label>
              <Input id="tableName" value={newTableName} onChange={(e) => setNewTableName(e.target.value)} placeholder="e.g. Table 9" autoFocus className="mt-1" />
            </div>
            <div>
              <Label htmlFor="tableCapacity">Capacity (seats)</Label>
              <Input id="tableCapacity" type="number" min="1" step="1" value={newTableCapacity} onChange={(e) => setNewTableCapacity(e.target.value)} className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddOpen(false)}>Cancel</Button>
            <Button onClick={handleAddTable}>Add Table</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {pendingDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the table from the floor plan. Past orders that used it keep their record.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => handleDeleteTable(pendingDelete)} className="bg-red-600 hover:bg-red-700">
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Tables;

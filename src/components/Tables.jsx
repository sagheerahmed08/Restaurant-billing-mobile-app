import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Trash2, LayoutGrid } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useTables } from '@/hooks/useTables';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

const STATUS_STYLES = {
  free: { label: 'Free', card: 'border-green-300 dark:border-green-700', badge: 'bg-green-100 text-green-700 dark:bg-green-800/40 dark:text-green-300' },
  occupied: { label: 'Occupied', card: 'border-blue-300 dark:border-blue-700', badge: 'bg-blue-100 text-blue-700 dark:bg-blue-800/40 dark:text-blue-300' },
  bill_requested: { label: 'Bill Requested', card: 'border-amber-400 dark:border-amber-600', badge: 'bg-amber-100 text-amber-700 dark:bg-amber-800/40 dark:text-amber-300' },
};

const Tables = () => {
  const { tables, loading, addTable, deleteTable } = useTables();
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const navigate = useNavigate();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableCapacity, setNewTableCapacity] = useState('4');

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

  const handleDeleteTable = async (tableId, name) => {
    const success = await deleteTable(tableId);
    if (success) {
      toast({ title: 'Table Removed', description: `${name} has been removed.` });
    }
  };

  const neumorphismClass = settings.darkMode ? 'neumorphism-dark' : 'neumorphism';

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Tables</h1>
          <p className={`${settings.darkMode ? 'text-gray-400' : 'text-gray-500'} mt-2 text-lg`}>Tap a table to take or settle its order.</p>
        </div>
        <Button onClick={openAddDialog} className="flex items-center space-x-2 mt-4 sm:mt-0" size="lg">
          <Plus className="w-5 h-5" />
          <span>Add Table</span>
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-28 rounded-xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : tables.length === 0 ? (
        <div className={`text-center py-12 ${neumorphismClass} rounded-xl`}>
          <LayoutGrid className="w-16 h-16 mx-auto mb-4 text-primary/50" />
          <h3 className="text-xl font-semibold mb-2">No Tables Yet</h3>
          <p className={`${settings.darkMode ? 'text-gray-400' : 'text-gray-500'} mb-4`}>Add your first table to start taking orders.</p>
          <Button onClick={openAddDialog}>
            <Plus className="w-4 h-4 mr-2" /> Add Your First Table
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          <AnimatePresence>
            {tables.map((table) => {
              const style = STATUS_STYLES[table.status] || STATUS_STYLES.free;
              return (
                <motion.div
                  key={table.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className={`relative ${neumorphismClass} rounded-xl border-2 ${style.card} p-4 cursor-pointer transition-transform hover:scale-[1.02]`}
                  onClick={() => navigate(`/tables/${table.id}`)}
                >
                  {table.status === 'free' && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <button
                          onClick={(e) => e.stopPropagation()}
                          className="absolute top-2 right-2 p-1 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30"
                          aria-label="Remove table"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </AlertDialogTrigger>
                      <AlertDialogContent onClick={(e) => e.stopPropagation()}>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remove {table.name}?</AlertDialogTitle>
                          <AlertDialogDescription>This can't be undone.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDeleteTable(table.id, table.name)} className="bg-red-600 hover:bg-red-700">Remove</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                  <p className="font-semibold text-lg truncate">{table.name}</p>
                  {table.capacity ? (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {table.capacity} seat{table.capacity === 1 ? '' : 's'}
                    </p>
                  ) : null}
                  <span className={`inline-block mt-2 text-xs px-2 py-0.5 rounded-full font-medium ${style.badge}`}>{style.label}</span>
                  {table.openOrder && (
                    <p className="mt-2 text-sm font-medium text-muted-foreground">
                      {settings.currency.symbol}{table.openOrder.total_amount?.toFixed(2) ?? '0.00'}
                    </p>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-[400px]">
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
              <Input
                id="tableCapacity"
                type="number"
                min="1"
                step="1"
                value={newTableCapacity}
                onChange={(e) => setNewTableCapacity(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddOpen(false)}>Cancel</Button>
            <Button onClick={handleAddTable}>Add Table</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Tables;

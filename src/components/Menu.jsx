import React, { useState, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus, Edit2, Trash2, UtensilsCrossed, MoreVertical,
  EyeOff, Eye, ImageOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import SearchInput from '@/components/shared/SearchInput';
import { useMenu } from '@/hooks/useMenu';
import MenuItemForm from '@/components/MenuItemForm';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const AVAILABILITY = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

const Menu = () => {
  const {
    menuItems, categories, loading, addCategory, deleteCategory,
    addMenuItem, updateMenuItem, deleteMenuItem, toggleAvailability,
  } = useMenu();
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const location = useLocation();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [availability, setAvailability] = useState('all');

  useEffect(() => {
    if (location.state?.openAdd) {
      setIsFormOpen(true);
      window.history.replaceState({}, '');
    }
  }, [location.state]);

  const handleSubmit = async (itemData, variantsData) => {
    try {
      if (editingItem) {
        await updateMenuItem({ ...itemData, id: editingItem.id }, variantsData);
        toast({ title: 'Item Updated', description: 'Menu item has been successfully updated.' });
      } else {
        await addMenuItem(itemData, variantsData);
        toast({ title: 'Item Added', description: 'New menu item has been successfully added.' });
      }
      setIsFormOpen(false);
      setEditingItem(null);
    } catch {
      // toast already shown by hook
    }
  };

  const handleDelete = async (item) => {
    try {
      const success = await deleteMenuItem(item.id);
      if (success) toast({ title: 'Item Deleted', description: `"${item.name}" has been removed.` });
    } catch {
      // toast already shown by hook
    } finally {
      setPendingDelete(null);
    }
  };

  // Counts come from the category + availability filters but ignore the search
  // term, so the tab labels stay stable while someone is typing.
  const scopedByAvailability = useMemo(() => menuItems.filter((item) => {
    if (availability === 'active') return item.is_available;
    if (availability === 'inactive') return !item.is_available;
    return true;
  }), [menuItems, availability]);

  const categoryTabs = useMemo(() => {
    const named = categories.map((cat) => ({
      name: cat.name,
      count: scopedByAvailability.filter((item) => item.category === cat.name).length,
    }));
    const otherCount = scopedByAvailability.filter(
      (item) => !categories.some((c) => c.name === item.category)
    ).length;
    return [
      { name: 'All', count: scopedByAvailability.length },
      ...named,
      ...(otherCount > 0 ? [{ name: 'Other', count: otherCount }] : []),
    ];
  }, [categories, scopedByAvailability]);

  const visibleItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return scopedByAvailability.filter((item) => {
      if (category === 'Other') {
        if (categories.some((c) => c.name === item.category)) return false;
      } else if (category !== 'All' && item.category !== category) {
        return false;
      }
      if (!term) return true;
      return [item.name, item.description, item.category]
        .filter(Boolean).join(' ').toLowerCase().includes(term);
    });
  }, [scopedByAvailability, category, categories, search]);

  const priceLabel = (item) => {
    const variants = item.menu_item_variants || [];
    return variants.length > 0
      ? `${settings.currency.symbol}${Math.min(...variants.map((v) => v.price)).toFixed(2)}+`
      : `${settings.currency.symbol}${Number(item.price).toFixed(2)}`;
  };

  const isFiltering = search.trim() || category !== 'All' || availability !== 'all';

  return (
    <div className="space-y-4 flex flex-col grow">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Menu</h1>
          <p className="text-sm text-muted-foreground">Manage your menu items</p>
        </div>
        <Button onClick={() => { setEditingItem(null); setIsFormOpen(true); }} className="h-10 rounded-xl shrink-0">
          <Plus className="w-4 h-4 mr-1" /> Add Item
        </Button>
      </div>

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="Search menu items…"
        inputClassName="h-11 rounded-xl bg-card"
      />

      <div className="scroll-row">
        {categoryTabs.map((tab) => (
          <button
            key={tab.name}
            onClick={() => setCategory(tab.name)}
            className={`tap-safe press shrink-0 px-3.5 h-9 rounded-full text-xs font-semibold transition-colors ${
              category === tab.name ? 'bg-primary text-primary-foreground' : 'bg-card border border-border text-muted-foreground'
            }`}
          >
            {tab.name} ({tab.count})
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        {AVAILABILITY.map((option) => (
          <button
            key={option.value}
            onClick={() => setAvailability(option.value)}
            className={`tap-safe press px-3 h-8 rounded-full text-[11px] font-semibold border transition-colors ${
              availability === option.value
                ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                : 'bg-card border-border text-foreground/75 hover:text-foreground'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2" aria-busy="true" aria-label="Loading menu">
          {[1, 2, 3, 4, 5].map((n) => <div key={n} className="h-[74px] rounded-2xl bg-muted animate-pulse" />)}
        </div>
      ) : visibleItems.length === 0 && (
        <div className="rounded-2xl bg-card border border-border p-10 text-center grow flex flex-col items-center justify-center">
          <UtensilsCrossed className="w-10 h-10 mx-auto text-primary/50 mb-3" />
          <p className="font-semibold">{menuItems.length === 0 ? 'No menu items yet' : 'Nothing matches'}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {menuItems.length === 0 ? 'Start building your menu.' : 'Try another search, category or filter.'}
          </p>
          {menuItems.length === 0 ? (
            <Button className="mt-4" onClick={() => { setEditingItem(null); setIsFormOpen(true); }}>
              <Plus className="w-4 h-4 mr-2" /> Add Your First Item
            </Button>
          ) : isFiltering ? (
            <Button
              variant="outline" className="mt-4"
              onClick={() => { setSearch(''); setCategory('All'); setAvailability('all'); }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      )}

      <div className="space-y-2">
        <AnimatePresence initial={false}>
          {visibleItems.map((item) => (
            <motion.div
              key={item.id}
              // No `layout` here on purpose: its spring transition ignores the
              // duration below and keeps filtered-out rows on screen for over a
              // second, so the empty state and stale rows show at the same time.
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.12 }}
              className={`rounded-2xl bg-card border border-border shadow-sm p-3 flex items-center gap-3 ${
                item.is_available ? '' : 'opacity-60'
              }`}
            >
              {item.image_url ? (
                <img
                  src={item.image_url}
                  alt=""
                  loading="lazy"
                  className="w-12 h-12 rounded-xl object-cover border border-border shrink-0"
                  onError={(event) => { event.currentTarget.style.display = 'none'; }}
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-muted flex items-center justify-center shrink-0">
                  <ImageOff className="w-4 h-4 text-muted-foreground" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="font-semibold text-sm truncate">{item.name}</p>
                <p className="text-sm font-bold text-primary tabular-nums">{priceLabel(item)}</p>
                {item.menu_item_variants?.length > 0 && (
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    {item.menu_item_variants.map((v) => `${v.name} ${settings.currency.symbol}${Number(v.price).toFixed(2)}`).join(' · ')}
                  </p>
                )}
              </div>

              <span className={`text-[10px] font-bold px-2 py-1 rounded-full shrink-0 ${
                item.is_available ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'
              }`}>
                {item.is_available ? 'Active' : 'Inactive'}
              </span>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="tap-safe w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground shrink-0 active:bg-muted"
                    aria-label={`Actions for ${item.name}`}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => { setEditingItem(item); setIsFormOpen(true); }}>
                    <Edit2 className="w-4 h-4 mr-2" /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => toggleAvailability(item.id, !item.is_available)}>
                    {item.is_available
                      ? <><EyeOff className="w-4 h-4 mr-2" /> Deactivate</>
                      : <><Eye className="w-4 h-4 mr-2" /> Activate</>}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => setPendingDelete(item)}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="w-4 h-4 mr-2" /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Kept outside the row so closing the dropdown doesn't unmount the dialog. */}
      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{pendingDelete?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the item and its variants. Deletion is blocked if it already
              appears on an order — deactivate it instead to hide it from new orders.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => handleDelete(pendingDelete)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MenuItemForm
        isOpen={isFormOpen}
        onClose={() => { setIsFormOpen(false); setEditingItem(null); }}
        onSubmit={handleSubmit}
        initialData={editingItem}
        categories={categories}
        addCategory={addCategory}
        deleteCategory={deleteCategory}
      />
    </div>
  );
};

export default Menu;

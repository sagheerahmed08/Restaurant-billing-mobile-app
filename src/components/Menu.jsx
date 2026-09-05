import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Edit2, Trash2, UtensilsCrossed } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useMenu } from '@/hooks/useMenu';
import MenuItemForm from '@/components/MenuItemForm';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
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

const Menu = () => {
  const { menuItems, categories, addCategory, deleteCategory, addMenuItem, updateMenuItem, deleteMenuItem, toggleAvailability } = useMenu();
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const location = useLocation();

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
    } catch (error) {
      // toast already shown by hook
    }
  };

  const handleEdit = (item) => {
    setEditingItem(item);
    setIsFormOpen(true);
  };

  const handleDelete = async (itemId) => {
    try {
      const success = await deleteMenuItem(itemId);
      if (success) {
        toast({ title: 'Item Deleted', description: 'Menu item has been successfully removed.' });
      }
    } catch (error) {
      // toast already shown by hook
    }
  };

  const neumorphismClass = settings.darkMode ? 'neumorphism-dark' : 'neumorphism';
  const cardHoverClass = settings.darkMode
    ? 'hover:bg-gray-700/50 hover:shadow-gray-600/30'
    : 'hover:bg-gray-100/70 hover:shadow-gray-300/50';
  const buttonHoverClass = settings.darkMode ? 'hover:bg-gray-600' : 'hover:bg-gray-100';
  const deleteButtonHoverClass = settings.darkMode ? 'hover:bg-red-700/30' : 'hover:bg-red-100';

  const itemsByCategory = categories.reduce((acc, cat) => {
    acc[cat.name] = menuItems.filter((item) => item.category === cat.name);
    return acc;
  }, {});
  const uncategorized = menuItems.filter((item) => !categories.some((c) => c.name === item.category));

  const renderItemCard = (item) => {
    const displayPrice = item.menu_item_variants?.length > 0
      ? `${settings.currency.symbol}${Math.min(...item.menu_item_variants.map((v) => v.price)).toFixed(2)}+`
      : `${settings.currency.symbol}${item.price.toFixed(2)}`;

    return (
      <motion.div
        key={item.id}
        layout
        initial={{ opacity: 0, y: 20, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -20, scale: 0.95 }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
        className={`${neumorphismClass} rounded-xl p-5 space-y-3 transition-all duration-300 ${cardHoverClass} ${!item.is_available ? 'opacity-60' : ''}`}
      >
        <div className="flex items-start justify-between">
          <div className="max-w-[calc(100%-5rem)] flex items-start gap-3">
            {item.image_url && (
              <img
                src={item.image_url}
                alt=""
                loading="lazy"
                className="w-12 h-12 rounded-xl object-cover border border-border shrink-0"
                onError={(e) => { e.currentTarget.remove(); }}
              />
            )}
            <div className="min-w-0">
            <h3 className={`text-lg font-semibold truncate ${settings.darkMode ? 'text-gray-100' : 'text-gray-800'}`}>{item.name}</h3>
            {item.description && (
              <p className={`text-xs mt-0.5 line-clamp-2 ${settings.darkMode ? 'text-gray-400' : 'text-gray-500'}`}>{item.description}</p>
            )}
            </div>
          </div>
          <div className="flex space-x-1">
            <Button variant="ghost" size="icon" onClick={() => handleEdit(item)} className={`w-8 h-8 rounded-full ${buttonHoverClass} ${settings.darkMode ? 'text-gray-300 hover:text-primary' : 'text-gray-500 hover:text-primary'}`} aria-label="Edit item">
              <Edit2 className="w-4 h-4" />
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="icon" className={`w-8 h-8 rounded-full ${deleteButtonHoverClass} ${settings.darkMode ? 'text-red-400 hover:text-red-300' : 'text-red-500 hover:text-red-600'}`} aria-label="Delete item">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This permanently removes "{item.name}" and its variants. Deletion is blocked if it's part of existing orders.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => handleDelete(item.id)} className="bg-red-600 hover:bg-red-700">Yes, delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <p className={`text-xl font-bold ${settings.darkMode ? 'text-primary-foreground' : 'text-primary'}`}>{displayPrice}</p>
          <div className="flex items-center space-x-2">
            <span className={`text-xs ${settings.darkMode ? 'text-gray-400' : 'text-gray-500'}`}>{item.is_available ? 'Available' : 'Unavailable'}</span>
            <Switch checked={item.is_available} onCheckedChange={(checked) => toggleAvailability(item.id, checked)} />
          </div>
        </div>

        {item.menu_item_variants?.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {item.menu_item_variants.map((v) => (
              <span key={v.id} className={`text-xs px-1.5 py-0.5 rounded-full ${settings.darkMode ? 'bg-gray-600 text-gray-200' : 'bg-gray-200 text-gray-700'}`}>
                {v.name}: {settings.currency.symbol}{v.price.toFixed(2)}
              </span>
            ))}
          </div>
        )}
      </motion.div>
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Menu</h1>
          <p className={`${settings.darkMode ? 'text-gray-400' : 'text-gray-500'} mt-2 text-lg`}>Manage categories, items, and pricing.</p>
        </div>
        <Button onClick={() => { setEditingItem(null); setIsFormOpen(true); }} className="flex items-center space-x-2 mt-4 sm:mt-0" size="lg">
          <Plus className="w-5 h-5" />
          <span>Add Menu Item</span>
        </Button>
      </div>

      {menuItems.length === 0 && (
        <div className={`text-center py-12 ${neumorphismClass} rounded-xl`}>
          <UtensilsCrossed className="w-16 h-16 mx-auto mb-4 text-primary/50" />
          <h3 className="text-xl font-semibold mb-2">No Menu Items Yet</h3>
          <p className={`${settings.darkMode ? 'text-gray-400' : 'text-gray-500'} mb-4`}>Start building your menu.</p>
          <Button onClick={() => { setEditingItem(null); setIsFormOpen(true); }}>
            <Plus className="w-4 h-4 mr-2" /> Add Your First Item
          </Button>
        </div>
      )}

      <AnimatePresence>
        {categories.map((cat) => (
          itemsByCategory[cat.name]?.length > 0 && (
            <div key={cat.id} className="space-y-4">
              <h2 className={`text-xl font-bold ${settings.darkMode ? 'text-gray-200' : 'text-gray-700'}`}>{cat.name}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {itemsByCategory[cat.name].map(renderItemCard)}
              </div>
            </div>
          )
        ))}
        {uncategorized.length > 0 && (
          <div className="space-y-4">
            <h2 className={`text-xl font-bold ${settings.darkMode ? 'text-gray-200' : 'text-gray-700'}`}>Other</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {uncategorized.map(renderItemCard)}
            </div>
          </div>
        )}
      </AnimatePresence>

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

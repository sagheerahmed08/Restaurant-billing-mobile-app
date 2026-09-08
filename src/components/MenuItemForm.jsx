import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, PlusCircle, Trash2, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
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

const MenuItemForm = ({ isOpen, onClose, onSubmit, initialData, categories, addCategory, deleteCategory }) => {
  const [formData, setFormData] = useState({ name: '', price: '', category: '', description: '', image_url: '', is_available: true });
  const [variants, setVariants] = useState([]);
  const [newCategory, setNewCategory] = useState('');
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [categoryToDelete, setCategoryToDelete] = useState(null);
  const { toast } = useToast();

  // This panel is a hand-rolled overlay rather than a Radix dialog, so nothing
  // was closing it on Escape. Android's back button is routed through Escape so
  // each overlay keeps its own close behaviour — without this, a back press
  // here would be swallowed and the form would sit there.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (initialData) {
      setFormData({
        name: initialData.name || '',
        price: initialData.price ?? '',
        category: initialData.category || '',
        description: initialData.description || '',
        image_url: initialData.image_url || '',
        is_available: initialData.is_available ?? true,
      });
      setVariants(
        initialData.menu_item_variants && initialData.menu_item_variants.length > 0
          ? initialData.menu_item_variants.map((v) => ({ name: v.name, price: v.price }))
          : []
      );
    } else {
      setFormData({ name: '', price: '', category: '', description: '', image_url: '', is_available: true });
      setVariants([]);
    }
  }, [initialData, isOpen]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.category) {
      toast({ title: 'Category Required', description: 'Please select or add a category.', variant: 'destructive' });
      return;
    }
    if (variants.some((v) => !v.name.trim() || v.price === '' || parseFloat(v.price) < 0)) {
      toast({ title: 'Invalid Variants', description: 'Every variant needs a name and a valid price.', variant: 'destructive' });
      return;
    }
    onSubmit(
      { ...formData, price: parseFloat(formData.price) },
      variants.map((v) => ({ ...v, price: parseFloat(v.price) }))
    );
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleVariantChange = (index, e) => {
    const { name, value } = e.target;
    const newVariants = [...variants];
    newVariants[index][name] = value;
    setVariants(newVariants);
  };

  const addVariant = () => setVariants([...variants, { name: '', price: '' }]);
  const removeVariant = (index) => setVariants(variants.filter((_, i) => i !== index));

  const handleAddNewCategory = async () => {
    if (!newCategory.trim()) {
      toast({ title: 'Error', description: 'Category name cannot be empty.', variant: 'destructive' });
      return;
    }
    try {
      const created = await addCategory(newCategory.trim());
      setFormData((prev) => ({ ...prev, category: created.name }));
      setNewCategory('');
      setShowNewCategoryInput(false);
      toast({ title: 'Success', description: `Category "${created.name}" added.` });
    } catch {
      // toast already shown by hook
    }
  };

  const handleDeleteCategory = async (categoryName) => {
    const deleted = await deleteCategory(categoryName);
    if (deleted && formData.category === categoryName) {
      setFormData((prev) => ({ ...prev, category: '' }));
    }
    setCategoryToDelete(null);
  };

  /*
    Rendered into <body> rather than in place. This form is mounted inside the
    Menu page's space-y-4 stack, and space-y puts a top margin on every child
    after the first -- including a fixed overlay, which then sat 16px down the
    screen with 16px of the backdrop missing at the bottom. A portal also keeps
    it out of reach of any ancestor that later creates a containing block.
  */
  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="bg-white dark:bg-gray-800 rounded-xl p-6 w-full max-w-lg relative max-h-[90vh] overflow-y-auto custom-scrollbar"
          >
            <button
              onClick={onClose}
              className="absolute top-4 right-4 p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full transition-colors"
            >
              <X className="w-4 h-4 text-gray-700 dark:text-gray-300" />
            </button>

            <h2 className="text-2xl font-bold mb-6 text-gray-900 dark:text-white">
              {initialData ? 'Edit Menu Item' : 'Add Menu Item'}
            </h2>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">Item Name</label>
                <Input type="text" name="name" value={formData.name} onChange={handleChange} className="w-full" required />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">
                  Price {variants.length > 0 && <span className="font-normal text-xs text-gray-500">(used only if no variants below)</span>}
                </label>
                <Input type="number" name="price" value={formData.price} onChange={handleChange} className="w-full" step="0.01" min="0" required />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">Category</label>
                <div className="flex items-center space-x-2">
                  <select name="category" value={formData.category} onChange={handleChange} className="w-full p-2 border rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white flex-grow" required>
                    <option value="">Select category</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.name}>{cat.name}</option>
                    ))}
                  </select>
                  <Button type="button" variant="outline" size="icon" onClick={() => setShowNewCategoryInput((p) => !p)} aria-label="Add new category">
                    <PlusCircle className="h-5 w-5" />
                  </Button>
                  {formData.category && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button type="button" variant="destructive" size="icon" onClick={() => setCategoryToDelete(formData.category)} aria-label="Delete selected category">
                          <Trash2 className="h-5 w-5" />
                        </Button>
                      </AlertDialogTrigger>
                      {categoryToDelete && (
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete Category "{categoryToDelete}"?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Only deletes if no menu items currently use this category.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel onClick={() => setCategoryToDelete(null)}>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDeleteCategory(categoryToDelete)}>Delete</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      )}
                    </AlertDialog>
                  )}
                </div>
                {showNewCategoryInput && (
                  <div className="mt-2 flex items-center space-x-2">
                    <Input type="text" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="New category name" className="flex-grow dark:bg-gray-700 dark:border-gray-600 dark:text-white" />
                    <Button type="button" onClick={handleAddNewCategory}>Add</Button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">Description (optional)</label>
                <Input type="text" name="description" value={formData.description} onChange={handleChange} className="w-full" placeholder="e.g. Spiced basmati rice with tender chicken" />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">Image URL (optional)</label>
                <div className="flex items-center gap-2">
                  {formData.image_url ? (
                    <img
                      src={formData.image_url}
                      alt=""
                      className="w-11 h-11 rounded-xl object-cover border border-border shrink-0"
                      onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                      onLoad={(e) => { e.currentTarget.style.visibility = 'visible'; }}
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-muted flex items-center justify-center shrink-0">
                      <ImageIcon className="w-5 h-5 text-muted-foreground" />
                    </div>
                  )}
                  <Input
                    type="url"
                    name="image_url"
                    value={formData.image_url}
                    onChange={handleChange}
                    className="flex-grow"
                    placeholder="https://…/dish.jpg"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between py-1">
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Available on menu</label>
                <Switch
                  checked={formData.is_available}
                  onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, is_available: checked }))}
                />
              </div>

              <div className="space-y-3">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Variants (optional, e.g. Half / Full)</label>
                {variants.map((variant, index) => (
                  <div key={index} className="flex items-center space-x-2">
                    <Input type="text" name="name" placeholder="Name (e.g. Half)" value={variant.name} onChange={(e) => handleVariantChange(index, e)} className="w-1/2" required />
                    <Input type="number" name="price" placeholder="Price" value={variant.price} onChange={(e) => handleVariantChange(index, e)} className="w-1/2" min="0" step="0.01" required />
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeVariant(index)} aria-label="Remove variant">
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" onClick={addVariant} className="w-full">
                  <PlusCircle className="h-4 w-4 mr-2" /> Add Variant
                </Button>
              </div>

              <div className="flex justify-end space-x-3 mt-6">
                <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                <Button type="submit">{initialData ? 'Update' : 'Add'} Item</Button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

export default MenuItemForm;

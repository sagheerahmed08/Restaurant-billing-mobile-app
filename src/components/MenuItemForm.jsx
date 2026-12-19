import React, { useState, useEffect } from 'react';
import { PlusCircle, Trash2, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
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
    const parsedBasePrice =
      variants.length > 0 && (formData.price === '' || formData.price === null || formData.price === undefined)
        ? 0
        : parseFloat(formData.price);
    if (Number.isNaN(parsedBasePrice) || parsedBasePrice < 0) {
      toast({ title: 'Invalid Price', description: 'Please enter a valid price.', variant: 'destructive' });
      return;
    }
    onSubmit(
      { ...formData, price: parsedBasePrice },
      variants.map((v) => ({ ...v, price: parseFloat(v.price) }))
    );
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleVariantChange = (index, e) => {
    const { name, value } = e.target;
    setVariants((prev) => prev.map((v, i) => (i === index ? { ...v, [name]: value } : v)));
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

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="custom-scrollbar">
        <DialogHeader className="pr-8">
          <DialogTitle className="text-xl font-bold">
            {initialData ? 'Edit Menu Item' : 'Add Menu Item'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="menu-item-name">Item Name</Label>
            <Input id="menu-item-name" type="text" name="name" value={formData.name} onChange={handleChange} className="mt-1 w-full" required />
          </div>
          <div>
            <Label htmlFor="menu-item-price">
              Price {variants.length > 0 && <span className="font-normal text-xs text-muted-foreground">(used only if no variants below)</span>}
            </Label>
            <Input id="menu-item-price" type="number" name="price" value={formData.price} onChange={handleChange} className="mt-1 w-full" step="0.01" min="0" required={variants.length === 0} />
          </div>
          <div>
            <Label htmlFor="menu-item-category">Category</Label>
            <div className="mt-1 flex items-center space-x-2">
              <select
                id="menu-item-category"
                name="category"
                value={formData.category}
                onChange={handleChange}
                className="flex h-10 w-full flex-grow rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                required
              >
                <option value="">Select category</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>{cat.name}</option>
                ))}
              </select>
              <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => setShowNewCategoryInput((p) => !p)} aria-label="Add new category">
                <PlusCircle className="h-5 w-5" />
              </Button>
              {formData.category && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button type="button" variant="destructive" size="icon" className="shrink-0" onClick={() => setCategoryToDelete(formData.category)} aria-label="Delete selected category">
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
                        <AlertDialogAction onClick={() => handleDeleteCategory(categoryToDelete)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  )}
                </AlertDialog>
              )}
            </div>
            {showNewCategoryInput && (
              <div className="mt-2 flex items-center space-x-2">
                <Input type="text" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="New category name" aria-label="New category name" className="flex-grow" />
                <Button type="button" onClick={handleAddNewCategory}>Add</Button>
              </div>
            )}
          </div>

          <div>
            <Label htmlFor="menu-item-description">Description (optional)</Label>
            <Input id="menu-item-description" type="text" name="description" value={formData.description} onChange={handleChange} className="mt-1 w-full" placeholder="e.g. Spiced basmati rice with tender chicken" />
          </div>

          <div>
            <Label htmlFor="menu-item-image">Image URL (optional)</Label>
            <div className="mt-1 flex items-center gap-2">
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
                id="menu-item-image"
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
            <Label htmlFor="menu-item-available">Available on menu</Label>
            <Switch
              id="menu-item-available"
              checked={formData.is_available}
              onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, is_available: checked }))}
            />
          </div>

          <div className="space-y-3">
            <Label>Variants (optional, e.g. Half / Full)</Label>
            {variants.map((variant, index) => (
              <div key={index} className="flex items-center space-x-2">
                <Input type="text" name="name" placeholder="Name (e.g. Half)" aria-label={`Variant ${index + 1} name`} value={variant.name} onChange={(e) => handleVariantChange(index, e)} className="w-1/2" required />
                <Input type="number" name="price" placeholder="Price" aria-label={`Variant ${index + 1} price`} value={variant.price} onChange={(e) => handleVariantChange(index, e)} className="w-1/2" min="0" step="0.01" required />
                <Button type="button" variant="ghost" size="icon" onClick={() => removeVariant(index)} aria-label="Remove variant">
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" onClick={addVariant} className="w-full">
              <PlusCircle className="h-4 w-4 mr-2" /> Add Variant
            </Button>
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit">{initialData ? 'Update' : 'Add'} Item</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default MenuItemForm;

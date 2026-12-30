import React from 'react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useAndroidBackButton } from '@/hooks/useAndroidBackButton';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

/**
 * Owns the hardware back button and the one dialog it can raise.
 *
 * Rendered inside the router and above the routes, so a single listener serves
 * every screen instead of each page minding its own back behaviour. Renders
 * nothing at all until there is something to ask.
 */
const AndroidBackHandler = () => {
  const { settings } = useShopSettings();
  const { confirmExit, setConfirmExit, exitApp } = useAndroidBackButton(settings.defaultPage);

  return (
    <AlertDialog open={confirmExit} onOpenChange={setConfirmExit}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Exit App?</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to exit {settings.shopName || 'Digitize'}?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={exitApp} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
            Exit
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default AndroidBackHandler;

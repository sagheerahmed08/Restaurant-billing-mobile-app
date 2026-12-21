import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import PaymentPanel from '@/components/order/PaymentPanel';

/**
 * Settle Order dialog, used where payment is taken after the fact (orders
 * already in the Dine In / Take Away queue). A new counter order takes
 * payment inline on its payment page instead; both use the same PaymentPanel.
 */
const PaymentModal = ({ open, onOpenChange, total, onConfirm, busy }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-md rounded-2xl">
      <DialogHeader>
        <DialogTitle className="text-xl font-bold tracking-tight">Settle order</DialogTitle>
      </DialogHeader>
      {/* Mounted only while open, so each sale starts with fresh fields. */}
      {open && (
        <PaymentPanel total={total} onConfirm={onConfirm} busy={busy} autoFocusCash />
      )}
    </DialogContent>
  </Dialog>
);

export default PaymentModal;

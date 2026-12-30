import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@radix-ui/react-alert-dialog', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    Portal: ({ children }) => <>{children}</>,
  };
});

import { DialogFooter, DialogHeader } from './dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogTitle,
} from './alert-dialog';

describe('Dialog & AlertDialog spacing primitives', () => {
  it('DialogFooter applies vertical stack spacing on mobile and row gap on larger viewports', () => {
    const html = renderToStaticMarkup(
      <DialogFooter>
        <button type="button">Cancel</button>
        <button type="button">Add to Order</button>
      </DialogFooter>,
    );

    expect(html).toContain('flex-col-reverse');
    expect(html).toContain('gap-3');
    expect(html).toContain('pt-2');
    expect(html).toContain('sm:gap-2.5');
    expect(html).not.toContain('sm:space-x-2');
  });

  it('DialogHeader reserves right padding so titles clear the close button', () => {
    const html = renderToStaticMarkup(
      <DialogHeader>
        <h2>Select Variant for bbq</h2>
      </DialogHeader>,
    );

    expect(html).toContain('pr-8');
  });

  it('AlertDialogFooter uses consistent vertical gap without relying on extra top margin on Cancel', () => {
    const html = renderToStaticMarkup(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>Confirm</AlertDialogTitle>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <button type="button">Continue</button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    );

    expect(html).toContain('gap-3');
    expect(html).toContain('pt-2');
    expect(html).toContain('sm:gap-2.5');
    expect(html).not.toContain('mt-2');
  });
});

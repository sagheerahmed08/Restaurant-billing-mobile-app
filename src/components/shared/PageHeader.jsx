import React from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * The header every top-level module shares: title, one line of context, and at
 * most one primary action. Keeping it in one place is what makes Tables, Take
 * Away and Menu read as the same app rather than three similar pages.
 */
const PageHeader = ({ title, subtitle, actionLabel, onAction, actionIcon: Icon = Plus }) => (
  <div className="flex items-start justify-between gap-3">
    <div className="min-w-0">
      <h1 className="text-[26px] font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="text-sm text-muted-foreground leading-snug">{subtitle}</p>}
    </div>
    {actionLabel && (
      <Button onClick={onAction} className="h-10 rounded-xl shrink-0">
        <Icon className="w-4 h-4 mr-1" /> {actionLabel}
      </Button>
    )}
  </div>
);

export default PageHeader;

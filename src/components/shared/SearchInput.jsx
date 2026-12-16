import React, { useRef } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * Search field with a leading icon and a clear button that appears once there
 * is something to clear.
 *
 * Clearing returns focus to the field: on a phone that keeps the keyboard up
 * so the next search can be typed straight away, rather than dropping focus
 * and making the user tap the field again.
 */
const SearchInput = ({
  value,
  onChange,
  placeholder = 'Search…',
  className,
  inputClassName,
  ariaLabel,
  autoFocus,
}) => {
  const inputRef = useRef(null);

  const clear = () => {
    onChange('');
    inputRef.current?.focus();
  };

  return (
    <div className={cn('relative', className)}>
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
      <Input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        autoFocus={autoFocus}
        // Escape is the keyboard habit for abandoning a search.
        onKeyDown={(event) => { if (event.key === 'Escape' && value) { event.preventDefault(); clear(); } }}
        className={cn('pl-10', value ? 'pr-10' : '', inputClassName)}
      />
      {value && (
        <button
          type="button"
          onClick={clear}
          aria-label="Clear search"
          className="tap-safe-all absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export default SearchInput;

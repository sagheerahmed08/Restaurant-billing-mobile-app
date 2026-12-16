import { cn } from '@/lib/utils';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import React from 'react';

const buttonVariants = cva(
	'inline-flex items-center justify-center rounded-xl press text-sm font-semibold tracking-[-0.01em] ring-offset-background transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
	{
		variants: {
			variant: {
				default:
          'btn-luminous bg-gradient-to-b from-primary to-primary/90 text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_18px_-6px_hsl(var(--primary)/0.55)] hover:-translate-y-[1px] hover:brightness-105 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.36),0_12px_24px_-6px_hsl(var(--primary)/0.65)] active:translate-y-0',
				destructive:
          'btn-luminous bg-gradient-to-b from-destructive to-destructive/90 text-destructive-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_18px_-6px_hsl(var(--destructive)/0.5)] hover:-translate-y-[1px] hover:brightness-105 active:translate-y-0',
				outline:
          'border border-border/80 bg-card/75 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_8px_-2px_rgba(0,0,0,0.06)] hover:bg-accent/85 hover:border-primary/40 hover:text-accent-foreground',
				secondary:
          'bg-secondary/90 text-secondary-foreground border border-border/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_6px_-2px_rgba(0,0,0,0.06)] hover:bg-secondary hover:border-border',
				ghost: 'hover:bg-accent/75 hover:text-accent-foreground',
				link: 'text-primary underline-offset-4 hover:underline',
			},
			size: {
				default: 'h-10 px-4 py-2',
				sm: 'h-9 rounded-lg px-3',
				lg: 'h-11 rounded-xl px-8',
				icon: 'h-10 w-10',
			},
		},
		defaultVariants: {
			variant: 'default',
			size: 'default',
		},
	},
);

const Button = React.forwardRef(({ className, variant, size, asChild = false, ...props }, ref) => {
	const Comp = asChild ? Slot : 'button';
	return (
		<Comp
			className={cn(buttonVariants({ variant, size, className }))}
			ref={ref}
			{...props}
		/>
	);
});
Button.displayName = 'Button';

export { Button, buttonVariants };

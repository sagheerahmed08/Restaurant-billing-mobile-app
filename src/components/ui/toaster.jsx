import {
	Toast,
	ToastClose,
	ToastDescription,
	ToastProvider,
	ToastTitle,
	ToastViewport,
} from '@/components/ui/toast';
import { useToast } from '@/components/ui/use-toast';
import { motion } from 'motion/react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import React from 'react';

const TOAST_DURATION_MS = 4500;

export function Toaster() {
	const { toasts } = useToast();

	return (
		<ToastProvider duration={TOAST_DURATION_MS}>
			{toasts.map(({ id, title, description, action, variant, ...props }) => {
				const isDestructive = variant === 'destructive';
				const Icon = isDestructive ? AlertCircle : CheckCircle2;
				return (
					<Toast key={id} variant={variant} {...props}>
						{/* Subtle corner ambient aura matching toast status */}
						<div
							aria-hidden="true"
							className={`pointer-events-none absolute -top-10 -left-10 w-32 h-32 rounded-full blur-2xl ${
								isDestructive ? 'bg-red-300/20' : 'bg-primary/20'
							}`}
						/>
						{/* Specular top glint on entrance */}
						<motion.div
							aria-hidden="true"
							initial={{ x: '-120%', opacity: 0.7 }}
							animate={{ x: '220%', opacity: 0 }}
							transition={{ duration: 0.9, ease: 'easeOut' }}
							className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent -skew-x-12"
						/>
						<div className="relative flex items-center justify-between gap-3 px-3.5 py-3 pr-11">
							<div className="flex items-start gap-3 min-w-0">
								<motion.div
									initial={{ scale: 0.5, rotate: isDestructive ? -12 : 0, opacity: 0 }}
									animate={{
										scale: [0.5, 1.1, 1],
										rotate: isDestructive ? [0, -6, 6, 0] : 0,
										opacity: 1,
									}}
									transition={{ duration: 0.36, ease: 'easeOut' }}
									className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
										isDestructive
											? 'bg-white/15 border-white/25 text-white shadow-inner'
											: 'bg-primary/15 border-primary/25 text-primary shadow-[0_0_16px_-4px_hsl(var(--primary)/0.55)]'
									}`}
								>
									<Icon className="w-[18px] h-[18px]" />
								</motion.div>
								<div className="grid gap-0.5 min-w-0 py-0.5">
									{title && <ToastTitle className="leading-snug">{title}</ToastTitle>}
									{description && (
										<ToastDescription className="text-xs leading-relaxed">
											{description}
										</ToastDescription>
									)}
								</div>
							</div>
							{action}
						</div>
						<ToastClose />
						{/* Inset luminous countdown ribbon matching TOAST_DURATION_MS */}
						<div className="px-3.5 pb-2">
							<div className={`h-[3px] w-full rounded-full overflow-hidden ${isDestructive ? 'bg-white/15' : 'bg-foreground/10'}`}>
								<motion.div
									aria-hidden="true"
									initial={{ scaleX: 1 }}
									animate={{ scaleX: 0 }}
									transition={{ duration: TOAST_DURATION_MS / 1000, ease: 'linear' }}
									className={`h-full w-full rounded-full origin-left ${
										isDestructive
											? 'bg-gradient-to-r from-red-200 to-white/90'
											: 'bg-gradient-to-r from-primary/65 to-primary'
									}`}
								/>
							</div>
						</div>
					</Toast>
				);
			})}
			<ToastViewport />
		</ToastProvider>
	);
}

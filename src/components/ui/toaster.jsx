import {
	Toast,
	ToastClose,
	ToastDescription,
	ToastProvider,
	ToastTitle,
	ToastViewport,
} from '@/components/ui/toast';
import { useToast } from '@/components/ui/use-toast';
import { motion } from 'framer-motion';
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
						<div className="flex items-start gap-3 min-w-0">
							<motion.div
								initial={{ scale: 0.6, opacity: 0 }}
								animate={{ scale: 1, opacity: 1 }}
								transition={{ type: 'spring', stiffness: 460, damping: 24 }}
								className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
									isDestructive
										? 'bg-white/15 text-destructive-foreground'
										: 'bg-primary/12 text-primary'
								}`}
							>
								<Icon className="w-4 h-4" />
							</motion.div>
							<div className="grid gap-0.5 min-w-0">
								{title && <ToastTitle>{title}</ToastTitle>}
								{description && (
									<ToastDescription>{description}</ToastDescription>
								)}
							</div>
						</div>
						{action}
						<ToastClose />
						{/* Smooth countdown bar matching TOAST_DURATION_MS */}
						<motion.div
							aria-hidden="true"
							initial={{ scaleX: 1 }}
							animate={{ scaleX: 0 }}
							transition={{ duration: TOAST_DURATION_MS / 1000, ease: 'linear' }}
							className={`absolute bottom-0 left-0 right-0 h-0.5 origin-left ${
								isDestructive ? 'bg-white/45' : 'bg-primary/55'
							}`}
						/>
					</Toast>
				);
			})}
			<ToastViewport />
		</ToastProvider>
	);
}

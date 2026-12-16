import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, BellOff, X, CheckCheck, ChevronRight } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
} from '@/components/ui/dropdown-menu';
import { useNotifications } from '@/hooks/useNotifications';

const TONES = {
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  blue: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
};

const NotificationBell = () => {
  const navigate = useNavigate();
  const { notifications, count, dismiss, clearAll, muted, toggleMute } = useNotifications();
  const prevCount = useRef(count);
  const [ringKey, setRingKey] = useState(0);

  // Ring the bell briefly when new alerts arrive during a shift.
  useEffect(() => {
    if (count > prevCount.current) {
      setRingKey((k) => k + 1);
    }
    prevCount.current = count;
  }, [count]);

  const open = (notification) => {
    navigate(notification.to);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <motion.button
          whileTap={{ scale: 0.92 }}
          aria-label={count > 0 ? `${count} alert${count === 1 ? '' : 's'}` : 'Alerts'}
          className="relative shrink-0 w-11 h-11 rounded-full bg-card border border-border shadow-sm flex items-center justify-center transition-colors hover:border-primary/40"
        >
          <motion.span
            key={ringKey}
            animate={ringKey > 0 ? { rotate: [0, -14, 14, -9, 7, 0] } : { rotate: 0 }}
            transition={{ duration: 0.45 }}
            className="inline-flex"
          >
            <Bell className="w-5 h-5 text-foreground" />
          </motion.span>
          <AnimatePresence>
            {count > 0 && (
              <motion.span
                key={count > 9 ? '9+' : count}
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.4, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold flex items-center justify-center tabular-nums shadow-sm"
              >
                {count > 9 ? '9+' : count}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-[320px] p-0">
        <div className="flex items-center justify-between px-3 py-2 border-b border-border">
          <p className="text-sm font-bold">Alerts{count > 0 ? ` (${count})` : ''}</p>
          <div className="flex items-center gap-1">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={toggleMute}
              aria-label={muted ? 'Unmute alert sound' : 'Mute alert sound'}
              title={muted ? 'Sound off' : 'Sound on'}
              className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={muted ? 'muted' : 'unmuted'}
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ duration: 0.14 }}
                >
                  {muted ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                </motion.span>
              </AnimatePresence>
            </motion.button>
            {count > 0 && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={clearAll}
                className="tap-safe h-9 px-2.5 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-muted flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Clear
              </motion.button>
            )}
          </div>
        </div>

        {count === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="px-4 py-8 text-center"
          >
            <Bell className="w-8 h-8 mx-auto text-primary/40 mb-2" />
            <p className="text-sm font-medium">All clear</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Bill requests and takeaway updates land here.
            </p>
          </motion.div>
        ) : (
          <div className="max-h-[320px] overflow-y-auto custom-scrollbar divide-y divide-border">
            <AnimatePresence initial={false}>
              {notifications.map((notification) => (
                <motion.div
                  key={notification.id}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-center"
                >
                  <button
                    onClick={() => open(notification)}
                    className="flex-1 min-w-0 text-left px-3 py-2.5 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${TONES[notification.tone] || TONES.blue}`}>
                        {notification.title}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-1">{notification.body}</p>
                  </button>
                  <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  <button
                    onClick={(event) => { event.stopPropagation(); dismiss(notification.id); }}
                    aria-label={`Dismiss ${notification.title}`}
                    className="tap-safe w-9 h-9 mx-1 shrink-0 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default NotificationBell;

import React from 'react';
import { useNavigate } from 'react-router-dom';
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

  const open = (notification) => {
    navigate(notification.to);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label={count > 0 ? `${count} alert${count === 1 ? '' : 's'}` : 'Alerts'}
          className="relative shrink-0 w-11 h-11 rounded-full bg-card border border-border shadow-sm flex items-center justify-center active:scale-95 transition-transform"
        >
          <Bell className="w-5 h-5 text-foreground" />
          {count > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold flex items-center justify-center tabular-nums">
              {count > 9 ? '9+' : count}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-[320px] p-0">
        <div className="flex items-center justify-between px-3 py-2 border-b border-border">
          <p className="text-sm font-bold">Alerts{count > 0 ? ` (${count})` : ''}</p>
          <div className="flex items-center gap-1">
            <button
              onClick={toggleMute}
              aria-label={muted ? 'Unmute alert sound' : 'Mute alert sound'}
              title={muted ? 'Sound off' : 'Sound on'}
              className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted"
            >
              {muted ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            </button>
            {count > 0 && (
              <button
                onClick={clearAll}
                className="tap-safe h-9 px-2.5 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-muted flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Clear
              </button>
            )}
          </div>
        </div>

        {count === 0 ? (
          <div className="px-4 py-8 text-center">
            <Bell className="w-8 h-8 mx-auto text-primary/40 mb-2" />
            <p className="text-sm font-medium">All clear</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Bill requests and takeaway updates land here.
            </p>
          </div>
        ) : (
          <div className="max-h-[320px] overflow-y-auto custom-scrollbar divide-y divide-border">
            {notifications.map((notification) => (
              <div key={notification.id} className="flex items-center">
                <button
                  onClick={() => open(notification)}
                  className="flex-1 min-w-0 text-left px-3 py-2.5 hover:bg-muted/50"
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
              </div>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default NotificationBell;

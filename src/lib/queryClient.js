import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep cached floor/menu data fresh for 25s while realtime channels
      // handle instant cross-terminal invalidations.
      staleTime: 25 * 1000,
      gcTime: 15 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: true,
    },
  },
});

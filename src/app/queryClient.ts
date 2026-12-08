import { QueryClient } from "@tanstack/react-query";

// Commands are local and fast: no network retries, no refetch on focus.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 },
    mutations: { retry: false },
  },
});

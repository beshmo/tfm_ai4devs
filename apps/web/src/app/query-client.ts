import { QueryClient } from "@tanstack/react-query";

/**
 * Queries and mutations fail at once, so that the error is shown: no automatic
 * retries ("Reintentar" is explicit) and no pause while the browser is offline.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: "always" },
      mutations: { networkMode: "always" },
    },
  });
}

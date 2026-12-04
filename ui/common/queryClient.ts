import { QueryClient } from "@tanstack/react-query";

import { isClientHttpError } from "./httpClient";

const QUERY_CLIENT_RETRY_DELAY = 3000;
const QUERY_CLIENT_RETRY_ATTEMPTS = 1;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Un refus de l'API (404, 400…) ne changera pas en réessayant : seule une erreur serveur ou réseau est rejouée.
      retry: (failureCount, error) => !isClientHttpError(error) && failureCount < QUERY_CLIENT_RETRY_ATTEMPTS,
      retryDelay: QUERY_CLIENT_RETRY_DELAY, // retry failing requests after 3 seconds
      refetchOnWindowFocus: false, // see https://react-query.tanstack.com/guides/important-defaults
      refetchOnReconnect: false,
    },
  },
});

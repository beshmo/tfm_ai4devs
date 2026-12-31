import { createApiClient } from "../api";
import { createQueryClient } from "./query-client";

/** The single QueryClient and HTTP client of the application. */
export const queryClient = createQueryClient();
export const apiClient = createApiClient({ queryClient });

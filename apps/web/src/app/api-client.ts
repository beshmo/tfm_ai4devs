import { QueryClient } from "@tanstack/react-query";
import { createApiClient } from "../api";

/** The single QueryClient and HTTP client of the application. */
export const queryClient = new QueryClient();
export const apiClient = createApiClient({ queryClient });

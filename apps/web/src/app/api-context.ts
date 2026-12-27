import { createContext, useContext } from "react";
import type { ApiClient } from "../api";

/** The HTTP client of the application, provided by `App` (and by each test). */
export const ApiClientContext = createContext<ApiClient | null>(null);

export function useApiClient(): ApiClient {
  const apiClient = useContext(ApiClientContext);
  if (!apiClient) throw new Error("ApiClientContext is not provided");
  return apiClient;
}

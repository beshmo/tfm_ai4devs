import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./api-client";

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <main />
    </QueryClientProvider>
  );
}

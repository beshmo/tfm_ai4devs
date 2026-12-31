import { createContext, useContext } from "react";

/** Only plain text is accepted, so that no `message` of the API slips through. */
export interface Toaster {
  showSuccess(text: string): void;
  showError(text: string): void;
}

export const ToastContext = createContext<Toaster | null>(null);

export function useToast(): Toaster {
  const toaster = useContext(ToastContext);
  if (!toaster) throw new Error("ToastHost is not mounted");
  return toaster;
}

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { messages } from "../messages";
import { ToastContext, type Toaster } from "./use-toast";

const SUCCESS_DURATION_MS = 5000;

interface Toast {
  id: number;
  kind: "success" | "error";
  text: string;
}

/**
 * Shows the latest message of an action. The message lives here, so it goes away
 * with the host: a late answer cannot reach the host of the next session.
 */
export function ToastHost({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const lastId = useRef(0);
  const zoneRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const toaster = useMemo<Toaster>(() => {
    const show = (kind: Toast["kind"], text: string) => {
      lastId.current += 1;
      setToast({ id: lastId.current, kind, text });
    };
    return {
      showSuccess: (text) => show("success", text),
      showError: (text) => show("error", text),
    };
  }, []);

  const dismiss = useCallback(() => {
    // The button is about to disappear: the focus must not be lost with it.
    if (document.activeElement === closeRef.current) zoneRef.current?.focus();
    setToast(null);
  }, []);

  useEffect(() => {
    if (toast?.kind !== "success") return;
    const timer = setTimeout(dismiss, SUCCESS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);

  return (
    <ToastContext value={toaster}>
      <div
        ref={zoneRef}
        tabIndex={-1}
        className={toast ? "toasts toasts-open" : "toasts"}
      >
        {/* Both regions always exist: a region added with its text is not announced.
            The key makes a repeated text a new node, announced again. */}
        <div role="status">
          {toast?.kind === "success" && <p key={toast.id}>{toast.text}</p>}
        </div>
        <div role="alert" className="error">
          {toast?.kind === "error" && <p key={toast.id}>{toast.text}</p>}
        </div>
        {toast && (
          <button ref={closeRef} type="button" onClick={dismiss}>
            {messages.close}
          </button>
        )}
      </div>
      {children}
    </ToastContext>
  );
}

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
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
export function ToastHost({
  contentRef,
  children,
}: {
  /** Takes the focus of "Cerrar" when there is no control to go back to. */
  contentRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const [toast, setToast] = useState<Toast | null>(null);
  const lastId = useRef(0);
  // Where the focus was before it reached "Cerrar".
  const originRef = useRef<HTMLElement | null>(null);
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
    const hasFocus = () => document.activeElement === closeRef.current;
    if (hasFocus()) {
      // A control that is gone does not take the focus.
      originRef.current?.focus();
      if (hasFocus()) contentRef.current?.focus();
    }
    originRef.current = null;
    setToast(null);
  }, [contentRef]);

  useEffect(() => {
    if (toast?.kind !== "success") return;
    const timer = setTimeout(dismiss, SUCCESS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);

  return (
    <ToastContext value={toaster}>
      <div className={toast ? "toasts toasts-open" : "toasts"}>
        {/* Both regions always exist: a region added with its text is not announced.
            The key makes a repeated text a new node, announced again. */}
        <div role="status">
          {toast?.kind === "success" && <p key={toast.id}>{toast.text}</p>}
        </div>
        <div role="alert" className="error">
          {toast?.kind === "error" && <p key={toast.id}>{toast.text}</p>}
        </div>
        {toast && (
          <button
            ref={closeRef}
            type="button"
            onFocus={(event) => {
              const origin = event.relatedTarget;
              if (origin instanceof HTMLElement) originRef.current = origin;
            }}
            onClick={dismiss}
          >
            {messages.close}
          </button>
        )}
      </div>
      {children}
    </ToastContext>
  );
}

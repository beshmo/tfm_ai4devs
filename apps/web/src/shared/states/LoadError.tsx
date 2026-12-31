import { useRef, type RefObject } from "react";
import { useFocusFallback } from "../focus/use-focus-fallback";
import { messages } from "../messages";

export interface LoadErrorProps {
  onRetry(): void;
  /** Takes the focus if the button goes away while having it. */
  focusFallbackRef: RefObject<HTMLElement | null>;
  message?: string;
  /** A retry is in flight. The button is not disabled, so it keeps the focus. */
  busy?: boolean;
  /** Changing it inserts the alert again, so that it is announced again. */
  attempt?: number;
}

export function LoadError({
  onRetry,
  focusFallbackRef,
  message = messages.loadFailed,
  busy,
  attempt,
}: LoadErrorProps) {
  const retryRef = useRef<HTMLButtonElement>(null);
  useFocusFallback(retryRef, focusFallbackRef);

  return (
    <>
      <p key={attempt} role="alert" className="error">
        {message}
      </p>
      <button
        ref={retryRef}
        type="button"
        aria-disabled={busy || undefined}
        onClick={onRetry}
      >
        {messages.retry}
      </button>
    </>
  );
}

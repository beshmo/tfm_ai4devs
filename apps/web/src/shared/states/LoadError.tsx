import { messages } from "../messages";

export interface LoadErrorProps {
  onRetry(): void;
  message?: string;
  /** A retry is in flight. The button is not disabled, so it keeps the focus. */
  busy?: boolean;
  /** Changing it inserts the alert again, so that it is announced again. */
  attempt?: number;
}

export function LoadError({
  onRetry,
  message = messages.loadFailed,
  busy,
  attempt,
}: LoadErrorProps) {
  return (
    <>
      <p key={attempt} role="alert" className="error">
        {message}
      </p>
      <button type="button" aria-disabled={busy || undefined} onClick={onRetry}>
        {messages.retry}
      </button>
    </>
  );
}

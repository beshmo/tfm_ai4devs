import { messages } from "../messages";

export interface LoadErrorProps {
  onRetry(): void;
  message?: string;
}

export function LoadError({
  onRetry,
  message = messages.loadFailed,
}: LoadErrorProps) {
  return (
    <>
      <p role="alert" className="error">
        {message}
      </p>
      <button type="button" onClick={onRetry}>
        {messages.retry}
      </button>
    </>
  );
}

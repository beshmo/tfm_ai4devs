import { messages } from "../messages";

export function LoadingState() {
  return <p role="status">{messages.loading}</p>;
}

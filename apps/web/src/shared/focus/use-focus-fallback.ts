import { useLayoutEffect, type RefObject } from "react";

/**
 * When the element of `ref` goes away with the focus inside, the focus moves to
 * `fallbackRef` instead of being lost. A focus that is elsewhere does not move.
 */
export function useFocusFallback(
  ref: RefObject<HTMLElement | null>,
  fallbackRef: RefObject<HTMLElement | null>,
): void {
  // A layout effect: its cleanup runs before React takes the node out of the DOM.
  useLayoutEffect(() => {
    const element = ref.current;
    return () => {
      if (element?.contains(document.activeElement)) {
        // Read now on purpose: the fallback may be an ancestor, whose ref is not
        // attached yet when the effect runs.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        fallbackRef.current?.focus();
      }
    };
  }, [ref, fallbackRef]);
}

import { useLayoutEffect, useRef, useState } from "react";

/**
 * A form that takes the place of the button that opens it. On closing, the focus
 * goes back to that button, unless the user had already taken it elsewhere.
 */
export function useInlineForm() {
  const [isOpen, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const restoreFocus = useRef(false);

  // The button is mounted again in the render that closes the form.
  useLayoutEffect(() => {
    if (isOpen || !restoreFocus.current) return;
    restoreFocus.current = false;
    openerRef.current?.focus();
  }, [isOpen]);

  return {
    isOpen,
    openerRef,
    formRef,
    open: () => setOpen(true),
    close: () => {
      restoreFocus.current =
        formRef.current?.contains(document.activeElement) ?? false;
      setOpen(false);
    },
  };
}

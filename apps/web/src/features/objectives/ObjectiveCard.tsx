import type { Objective } from "@diario/shared/contracts";
import { useRef, type RefObject } from "react";
import { useFocusFallback } from "../../shared/focus/use-focus-fallback";
import { messages } from "./messages";
import { ObjectiveForm } from "./ObjectiveForm";
import { useInlineForm } from "./use-inline-form";

export interface ObjectiveCardProps {
  objective: Objective;
  /** Takes the focus if the card goes away while having it. */
  focusFallbackRef: RefObject<HTMLElement | null>;
}

export function ObjectiveCard({
  objective,
  focusFallbackRef,
}: ObjectiveCardProps) {
  const { title, description, measurement, archived, counts } = objective;
  const cardRef = useRef<HTMLLIElement>(null);
  const { isOpen, openerRef, formRef, open, close } = useInlineForm();
  // The objective may be gone, as after a `404`, with the form that was saving.
  useFocusFallback(cardRef, focusFallbackRef);

  return (
    <li ref={cardRef}>
      {isOpen ? (
        <ObjectiveForm
          objective={objective}
          name={messages.editName(title)}
          formRef={formRef}
          onClose={close}
        />
      ) : (
        <>
          <h3 className="objective-text">{title}</h3>
          {archived && <p className="objective-badge">{messages.archived}</p>}
          {description && <p className="objective-text">{description}</p>}
          {measurement && (
            <dl>
              <dt>{messages.measurementLabel}</dt>
              <dd className="objective-text">{measurement}</dd>
            </dl>
          )}
          <p>{messages.counts(counts)}</p>
          <button
            ref={openerRef}
            type="button"
            aria-label={messages.editName(title)}
            onClick={open}
          >
            {messages.edit}
          </button>
        </>
      )}
    </li>
  );
}

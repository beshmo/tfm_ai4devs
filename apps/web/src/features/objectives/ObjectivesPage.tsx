import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { objectivesQuery } from "../../api";
import { useApiClient } from "../../app/api-context";
import { QueryView } from "../../shared/states";
import { messages } from "./messages";
import { ObjectiveForm } from "./ObjectiveForm";
import { ObjectiveList } from "./ObjectiveList";
import { useInlineForm } from "./use-inline-form";

export function ObjectivesPage() {
  const query = useQuery(objectivesQuery(useApiClient()));
  const { isOpen, openerRef, formRef, open, close } = useInlineForm();
  const headingRef = useRef<HTMLHeadingElement>(null);

  return (
    <>
      <h2 ref={headingRef} tabIndex={-1}>
        {messages.title}
      </h2>
      {/* Outside the view: it is there while loading, on error and when empty. */}
      {isOpen ? (
        <ObjectiveForm
          name={messages.newFormName}
          formRef={formRef}
          onClose={close}
        />
      ) : (
        <button ref={openerRef} type="button" onClick={open}>
          {messages.newObjective}
        </button>
      )}
      <QueryView
        query={query}
        isEmpty={(objectives) => objectives.length === 0}
        emptyText={messages.empty}
        label={messages.listLabel}
      >
        {(objectives) => (
          <ObjectiveList
            objectives={objectives}
            focusFallbackRef={headingRef}
          />
        )}
      </QueryView>
    </>
  );
}

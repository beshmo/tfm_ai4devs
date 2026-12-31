import type { Objective } from "@diario/shared/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import { createObjective, reloadObjectives, updateObjective } from "../../api";
import { useApiClient } from "../../app/api-context";
import { useToast } from "../../shared/feedback";
import { messages } from "./messages";
import {
  FIELD_NAMES,
  changedFields,
  describeSaveError,
  formValues,
  validateObjective,
  type FieldErrors,
  type FieldName,
} from "./objective-form";

export interface ObjectiveFormProps {
  /** The edited objective; without it, the form creates one. */
  objective?: Objective;
  name: string;
  formRef: RefObject<HTMLFormElement | null>;
  onClose(): void;
}

const FIELD_LABELS: Record<FieldName, string> = {
  title: messages.titleLabel,
  description: messages.descriptionLabel,
  measurement: messages.measurementLabel,
};

function focusFirstField(form: HTMLFormElement, errors: FieldErrors) {
  const field = FIELD_NAMES.find((name) => errors[name]);
  if (field) (form.elements.namedItem(field) as HTMLElement | null)?.focus();
}

export function ObjectiveForm({
  objective,
  name,
  formRef,
  onClose,
}: ObjectiveFormProps) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const id = useId();
  // Copied on opening: a reload does not change what is being written.
  const [initial] = useState(() => formValues(objective));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  // The message may be replaced by the one of another form: it stays here too.
  const [failure, setFailure] = useState<string>();
  // Counted so that a repeated error is a new node, announced again.
  const [attempt, setAttempt] = useState(0);
  // A ref, not the state: two submissions may happen before the next render.
  const inFlight = useRef(false);
  const attempted = useRef(new Set<FieldName>());
  const editing = objective !== undefined;

  // These options also run when the form is no longer mounted.
  const mutation = useMutation({
    mutationFn: (send: () => Promise<void>) => send(),
    onSuccess: () => toast.showSuccess(messages.saved),
    onError: (error) =>
      toast.showError(describeSaveError(error, { editing }).message),
    // Also after a failure: it may have been saved. Pending until reloaded.
    onSettled: () => reloadObjectives(queryClient),
  });
  const saving = mutation.isPending;

  // The focus was there before the message of the failure, which may cover it:
  // scrolled into view again, with the room that app.css leaves for the message.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (failure && formRef.current?.contains(focused)) {
      // Missing in jsdom.
      focused?.scrollIntoView?.({ block: "nearest" });
    }
  }, [failure, formRef]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;

    const { errors: invalid, data } = validateObjective(values);
    setErrors(invalid);
    setFailure(undefined);
    setAttempt((previous) => previous + 1);
    if (!data) return focusFirstField(form, invalid);

    let send: () => Promise<void>;
    if (objective) {
      const body = changedFields(initial, data, attempted.current);
      if (!body) return onClose();
      for (const field of FIELD_NAMES) {
        if (body[field] !== undefined) attempted.current.add(field);
      }
      send = () => updateObjective(apiClient, objective.id, body);
    } else {
      send = () => createObjective(apiClient, data);
    }

    inFlight.current = true;
    mutation.mutate(send, {
      onSuccess: onClose,
      onError: (error) => {
        inFlight.current = false;
        const { message, fields } = describeSaveError(error, { editing });
        setErrors(fields);
        setFailure(message);
        if (form.contains(document.activeElement)) {
          focusFirstField(form, fields);
        }
      },
    });
  }

  function renderField(field: FieldName) {
    const invalid = errors[field] !== undefined;
    const errorId = `${id}-${field}-error`;
    const props = {
      id: `${id}-${field}`,
      name: field,
      value: values[field],
      readOnly: saving,
      onChange: (event: { target: { value: string } }) => {
        const { value } = event.target;
        setValues((previous) => ({ ...previous, [field]: value }));
      },
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? errorId : undefined,
    };
    return (
      <>
        <label htmlFor={props.id}>{FIELD_LABELS[field]}</label>
        {field === "title" ? (
          <input {...props} type="text" autoFocus />
        ) : (
          <textarea {...props} rows={3} />
        )}
        {invalid && (
          // An alert, because focusing the field says nothing if it already had it.
          <p key={attempt} id={errorId} role="alert" className="field-error">
            {errors[field]}
          </p>
        )}
      </>
    );
  }

  return (
    // noValidate: native messages follow the browser language, not ours.
    <form
      ref={formRef}
      className="objective-form"
      aria-label={name}
      noValidate
      onSubmit={handleSubmit}
    >
      {renderField("title")}
      {renderField("description")}
      {renderField("measurement")}
      {/* Not an alert: the message of the failure has already announced it. */}
      {failure && <p className="field-error">{failure}</p>}
      <div className="objective-form-actions">
        {/* aria-disabled instead of disabled, which would drop the focus. */}
        <button type="submit" aria-disabled={saving || undefined}>
          {saving ? messages.saving : messages.save}
        </button>
        <button
          type="button"
          aria-disabled={saving || undefined}
          onClick={() => {
            // A save that was sent cannot be taken back.
            if (!inFlight.current) onClose();
          }}
        >
          {messages.cancel}
        </button>
      </div>
    </form>
  );
}

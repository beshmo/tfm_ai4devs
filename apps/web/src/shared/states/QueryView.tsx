import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";
import { LoadError } from "./LoadError";
import { LoadingState } from "./LoadingState";

export interface QueryViewProps<T> {
  query: UseQueryResult<T>;
  isEmpty(data: T): boolean;
  emptyText: string;
  children(data: T): ReactNode;
}

/**
 * Chooses between loading, load error, empty and data. "Empty" is shown only when
 * the last load succeeded without items.
 */
export function QueryView<T>({
  query,
  isEmpty,
  emptyText,
  children,
}: QueryViewProps<T>) {
  // Two presses in a row send a single request.
  const retry = () => void query.refetch({ cancelRefetch: false });

  if (query.data === undefined) {
    return query.isError ? <LoadError onRetry={retry} /> : <LoadingState />;
  }

  // Data of a failed reload is kept. Both have a fixed position, so that the
  // notice does not mount the data again and lose what was typed in it.
  const empty = isEmpty(query.data);
  return (
    <>
      {query.isError && <LoadError onRetry={retry} />}
      {!empty && children(query.data)}
      {empty && !query.isError && <EmptyState text={emptyText} />}
    </>
  );
}

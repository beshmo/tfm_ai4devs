import type { Objective } from "@diario/shared/contracts";
import type { RefObject } from "react";
import { ObjectiveCard } from "./ObjectiveCard";

export function ObjectiveList({
  objectives,
  focusFallbackRef,
}: {
  objectives: Objective[];
  focusFallbackRef: RefObject<HTMLElement | null>;
}) {
  return (
    // The role is explicit: Safari removes it from a list without bullets.
    <ul role="list" className="objectives">
      {objectives.map((objective) => (
        <ObjectiveCard
          key={objective.id}
          objective={objective}
          focusFallbackRef={focusFallbackRef}
        />
      ))}
    </ul>
  );
}

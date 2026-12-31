import {
  ObjectiveListSchema,
  type CreateObjectiveRequest,
  type UpdateObjectiveRequest,
} from "@diario/shared/contracts";
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { ApiClient } from "./client";

const OBJECTIVES_KEY = ["objectives"] as const;

/** All the objectives, archived ones included, as the API orders them. */
export function objectivesQuery(client: ApiClient) {
  return queryOptions({
    queryKey: OBJECTIVES_KEY,
    // A 200 that does not match the contract is a load error, not a broken card.
    queryFn: async ({ signal }) =>
      ObjectiveListSchema.parse(await client.request("/objectives", { signal }))
        .items,
  });
}

// The answers of the writes are not read: the list is loaded again, and rejecting
// one would report as failed something that was saved.
export async function createObjective(
  client: ApiClient,
  body: CreateObjectiveRequest,
): Promise<void> {
  await client.request("/objectives", { method: "POST", body });
}

export async function updateObjective(
  client: ApiClient,
  id: string,
  body: UpdateObjectiveRequest,
): Promise<void> {
  await client.request(`/objectives/${id}`, { method: "PATCH", body });
}

/** Call it after every save, also a failed one: it may have been stored (#52). */
export async function reloadObjectives(
  queryClient: QueryClient,
): Promise<void> {
  // A pending first load, maybe older than the save, would be reused otherwise.
  await queryClient.cancelQueries({ queryKey: OBJECTIVES_KEY });
  await queryClient.invalidateQueries({ queryKey: OBJECTIVES_KEY });
}

import { InvalidObjectiveError } from "../../domain/objective/objective";
import { ResourceNotFoundError } from "../shared/errors";
import { InMemoryObjectiveRepository } from "../../../test/support/in-memory-objective-repository";
import { UpdateObjective } from "./update-objective";

describe("UpdateObjective", () => {
  let repository: InMemoryObjectiveRepository;
  let updateObjective: UpdateObjective;
  let id: string;

  beforeEach(async () => {
    repository = new InMemoryObjectiveRepository();
    updateObjective = new UpdateObjective(repository);
    ({ id } = await repository.create("id-demo", {
      title: "Title",
      description: "Description",
      measurement: "Measurement",
    }));
  });

  it("passes the user and only the present fields, normalised", async () => {
    const objective = await updateObjective.execute({
      userId: "id-demo",
      objectiveId: id,
      changes: { title: " New ", description: "  " },
    });

    expect(repository.updated).toStrictEqual([
      { userId: "id-demo", id, changes: { title: "New", description: null } },
    ]);
    expect(objective).toMatchObject({
      title: "New",
      description: null,
      measurement: "Measurement",
    });
  });

  it.each([{ title: " " }, {}])(
    "does not call the repository with %j",
    async (changes) => {
      await expect(
        updateObjective.execute({
          userId: "id-demo",
          objectiveId: id,
          changes,
        }),
      ).rejects.toThrow(InvalidObjectiveError);
      expect(repository.updated).toEqual([]);
    },
  );

  it("fails the same way for a foreign and a missing objective", async () => {
    const attempt = (userId: string, objectiveId: string) =>
      updateObjective
        .execute({ userId, objectiveId, changes: { title: "New" } })
        .catch((error: unknown) => error);

    const foreign = await attempt("id-demo2", id);
    const missing = await attempt(
      "id-demo2",
      "00000000-0000-4000-8000-999999999999",
    );

    expect(foreign).toBeInstanceOf(ResourceNotFoundError);
    expect(missing).toBeInstanceOf(ResourceNotFoundError);
    expect((foreign as Error).message).toBe((missing as Error).message);
    expect(repository.rows[0].title).toBe("Title");
  });
});

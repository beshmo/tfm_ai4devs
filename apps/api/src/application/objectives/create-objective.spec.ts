import { InvalidObjectiveError } from "../../domain/objective/objective";
import { CreateObjective } from "./create-objective";
import { InMemoryObjectiveRepository } from "../../../test/support/in-memory-objective-repository";

describe("CreateObjective", () => {
  let repository: InMemoryObjectiveRepository;
  let createObjective: CreateObjective;

  beforeEach(() => {
    repository = new InMemoryObjectiveRepository();
    createObjective = new CreateObjective(repository);
  });

  it("stores the normalised texts for the given user", async () => {
    await createObjective.execute({
      userId: "id-demo",
      data: { title: "  Title \n", description: "", measurement: " m " },
    });

    expect(repository.created).toStrictEqual([
      {
        userId: "id-demo",
        data: { title: "Title", description: null, measurement: "m" },
      },
    ]);
  });

  it("returns what the repository created", async () => {
    const objective = await createObjective.execute({
      userId: "id-demo",
      data: { title: "Title" },
    });

    expect(objective).toEqual({
      id: expect.any(String),
      title: "Title",
      description: null,
      measurement: null,
      archived: false,
      counts: { tasks: 0, completed: 0, achievements: 0 },
    });
  });

  it("does not call the repository with a blank title", async () => {
    await expect(
      createObjective.execute({ userId: "id-demo", data: { title: " \t" } }),
    ).rejects.toThrow(InvalidObjectiveError);
    expect(repository.created).toEqual([]);
  });
});

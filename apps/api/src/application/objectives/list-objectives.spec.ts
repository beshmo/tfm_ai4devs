import { InMemoryObjectiveRepository } from "../../../test/support/in-memory-objective-repository";
import { ListObjectives } from "./list-objectives";

describe("ListObjectives", () => {
  let repository: InMemoryObjectiveRepository;
  let listObjectives: ListObjectives;

  const create = (userId: string, title: string) =>
    repository.create(userId, {
      title,
      description: null,
      measurement: null,
    });

  beforeEach(() => {
    repository = new InMemoryObjectiveRepository();
    listObjectives = new ListObjectives(repository);
  });

  it("returns only the user's objectives, in the repository order", async () => {
    const first = await create("id-demo", "B");
    await create("id-demo2", "Foreign");
    const second = await create("id-demo", "A");

    const objectives = await listObjectives.execute({ userId: "id-demo" });

    expect(objectives).toStrictEqual([first, second]);
  });

  it("returns an empty list to a user without objectives", async () => {
    await create("id-demo2", "Foreign");

    expect(await listObjectives.execute({ userId: "id-demo" })).toEqual([]);
  });
});

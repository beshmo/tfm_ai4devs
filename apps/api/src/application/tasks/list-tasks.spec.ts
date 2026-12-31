import { InMemoryTaskRepository } from "../../../test/support/in-memory-task-repository";
import { ListTasks } from "./list-tasks";

describe("ListTasks", () => {
  let repository: InMemoryTaskRepository;
  let listTasks: ListTasks;

  const listedTitles = async (userId: string) =>
    (await listTasks.execute({ userId })).map((task) => task.title);

  beforeEach(() => {
    repository = new InMemoryTaskRepository();
    listTasks = new ListTasks(repository);
  });

  it("returns only the user's tasks, ordered by activity", async () => {
    repository.addTask("id-demo", { number: 1, title: "Without entries" });
    repository.addTask("id-demo", { number: 2, title: "Older" });
    repository.addTask("id-demo2", { number: 1, title: "Foreign" });
    repository.addTask("id-demo", { number: 3, title: "Newer" });
    repository.addEntry("id-demo", "2026-03-01", 2);
    repository.addEntry("id-demo", "2026-03-22", 3);
    repository.addEntry("id-demo2", "2026-03-30", 1);

    expect(await listedTitles("id-demo")).toEqual([
      "Newer",
      "Older",
      "Without entries",
    ]);
  });

  it("returns an empty list to a user without tasks", async () => {
    repository.addTask("id-demo2", { number: 1, title: "Foreign" });

    expect(await listTasks.execute({ userId: "id-demo" })).toEqual([]);
  });
});

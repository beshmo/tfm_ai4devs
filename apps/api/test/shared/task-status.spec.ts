import { TASK_STATUSES } from "@diario/shared/kernel";

describe("TaskStatus", () => {
  it("has exactly the three statuses of a task", () => {
    expect(TASK_STATUSES).toEqual(["IN_PROGRESS", "PAUSED", "COMPLETED"]);
  });
});

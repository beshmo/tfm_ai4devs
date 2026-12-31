import { CalendarDate } from "@diario/shared/kernel";
import { TaskCode } from "./task-code";
import { compareByActivity } from "./task-with-activity";

const task = (number: number, lastActivityOn: string | null = null) => ({
  code: TaskCode.fromNumber(number),
  lastActivityOn: lastActivityOn ? CalendarDate.fromIso(lastActivityOn) : null,
});

const sorted = (...tasks: ReturnType<typeof task>[]) =>
  [...tasks].sort(compareByActivity).map((t) => t.code.toString());

describe("compareByActivity", () => {
  it("puts the most recent activity first", () => {
    expect(
      sorted(
        task(1, "2026-03-18"),
        task(2, "2026-03-20"),
        task(3, "2026-03-22"),
      ),
    ).toEqual(["T-003", "T-002", "T-001"]);
  });

  it("orders the same last activity by number", () => {
    expect(sorted(task(9, "2026-03-15"), task(5, "2026-03-15"))).toEqual([
      "T-005",
      "T-009",
    ]);
  });

  it("puts the tasks without entries last, by number", () => {
    expect(
      sorted(task(10), task(9, "2026-03-15"), task(8), task(5, "2026-01-01")),
    ).toEqual(["T-009", "T-005", "T-008", "T-010"]);
  });

  it.each([["2026-03-15"], [null]])(
    "puts T-999 before T-1000 with the last activity %s",
    (date) => {
      expect(sorted(task(1000, date), task(999, date))).toEqual([
        "T-999",
        "T-1000",
      ]);
    },
  );
});

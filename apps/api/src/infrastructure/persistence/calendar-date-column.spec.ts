import { spawnSync } from "node:child_process";
import path from "node:path";

const DAYS = ["2026-01-01", "2026-03-29", "2026-12-31", "2028-02-29"];

describe("toCalendarDate", () => {
  // A child process: the time zone of this one is already fixed.
  it.each(["America/Los_Angeles", "UTC", "Pacific/Kiritimati"])(
    "keeps the day of a date column with TZ=%s",
    (timeZone) => {
      const script = `
        const { toCalendarDate } = require("./src/infrastructure/persistence/calendar-date-column");
        // Prisma gives a date column as midnight UTC.
        const days = ${JSON.stringify(DAYS)};
        process.stdout.write(
          days.map((day) => String(toCalendarDate(new Date(day + "T00:00:00.000Z")))).join(" "),
        );
      `;
      const run = spawnSync(
        process.execPath,
        ["--require", "tsx/cjs", "-e", script],
        {
          cwd: path.resolve(__dirname, "../../.."),
          env: { ...process.env, TZ: timeZone },
          encoding: "utf8",
        },
      );

      expect(run.stderr).toBe("");
      expect(run.stdout).toBe(DAYS.join(" "));
    },
  );
});

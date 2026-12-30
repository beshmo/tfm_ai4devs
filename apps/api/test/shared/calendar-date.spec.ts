import { spawnSync } from "node:child_process";
import path from "node:path";
import { CalendarDate, InvalidCalendarDateError } from "@diario/shared/kernel";

const date = (text: string) => CalendarDate.fromIso(text);

describe("CalendarDate", () => {
  describe("format", () => {
    it.each([
      "2026-11-23",
      "2028-02-29",
      "2000-02-29",
      "0001-01-01",
      "9999-12-31",
    ])("accepts %s and writes it back unchanged", (text) => {
      expect(date(text).toString()).toBe(text);
      expect(JSON.stringify({ on: date(text) })).toBe(`{"on":"${text}"}`);
    });

    it.each([
      "2026-02-29",
      "1900-02-29",
      "2026-04-31",
      "2026-13-01",
      "2026-00-10",
      "2026-01-00",
      "0000-01-01",
    ])("rejects %s, which does not exist", (text) => {
      expect(() => date(text)).toThrow(InvalidCalendarDateError);
    });

    it.each([
      "",
      "2026-1-5",
      "20260105",
      " 2026-01-05",
      "2026-01-05T00:00:00Z",
      "2026-01-05\n",
      "+2026-01-05",
      "２０２６-01-05",
    ])("rejects the format %j", (text) => {
      expect(() => date(text)).toThrow(InvalidCalendarDateError);
    });

    it.each([
      ["an array", ["2026-01-01"]],
      ["an object with toString", { toString: () => "2026-01-01" }],
      ["a number", 20260101],
      ["null", null],
      ["undefined", undefined],
    ])("rejects %s, which is not a string", (_case, value) => {
      expect(() => date(value as unknown as string)).toThrow(
        InvalidCalendarDateError,
      );
    });

    it("does not repeat the received value in the error", () => {
      expect(() => date("secret-text")).toThrow(InvalidCalendarDateError);
      try {
        date("secret-text");
      } catch (error) {
        expect((error as Error).message).not.toContain("secret-text");
      }
    });

    it("is immutable", () => {
      expect(Object.isFrozen(date("2026-01-05"))).toBe(true);
    });
  });

  describe("comparison", () => {
    it("orders two dates", () => {
      expect(date("2026-09-30").compareTo(date("2026-10-01"))).toBeLessThan(0);
      expect(date("2026-10-01").compareTo(date("2026-09-30"))).toBeGreaterThan(
        0,
      );
      expect(date("2026-10-01").compareTo(date("2026-10-01"))).toBe(0);
    });

    it("is equal only to a date with the same text", () => {
      expect(date("2026-09-30").equals(date("2026-09-30"))).toBe(true);
      expect(date("2026-09-30").equals(date("2026-10-01"))).toBe(false);
    });

    it.each([
      ["2026-12-31", "2027-01-01", 1],
      ["2028-02-28", "2028-03-01", 2],
      ["2027-01-01", "2026-12-31", -1],
      ["2027-02-28", "2027-03-01", 1],
      ["2000-01-01", "2400-01-01", 146097],
      ["0099-12-31", "0100-01-01", 1],
    ])("counts the days from %s to %s as %i", (from, to, days) => {
      expect(date(to).daysSince(date(from))).toBe(days);
    });
  });

  describe("independence from the time zone and the clock", () => {
    it("never uses Date", () => {
      const RealDate = global.Date;
      global.Date = function () {
        throw new Error("Date must not be used");
      } as unknown as DateConstructor;
      try {
        expect(date("2026-03-30").daysSince(date("2026-03-28"))).toBe(2);
        expect(date("2026-03-28").compareTo(date("2026-03-30"))).toBeLessThan(
          0,
        );
        expect(date("2026-03-28").toString()).toBe("2026-03-28");
      } finally {
        global.Date = RealDate;
      }
    });

    it.each(["Europe/Madrid", "UTC"])(
      "gives the same result across a clock change with TZ=%s",
      (timeZone) => {
        const script = `
          const { CalendarDate } = require("@diario/shared/kernel");
          const from = CalendarDate.fromIso("2026-03-28");
          const to = CalendarDate.fromIso("2026-03-30");
          process.stdout.write(
            [to.daysSince(from), from.compareTo(to) < 0, String(to)].join(" "),
          );
        `;
        const run = spawnSync(process.execPath, ["-e", script], {
          cwd: path.resolve(__dirname, "../.."),
          env: { ...process.env, TZ: timeZone },
          encoding: "utf8",
        });

        expect(run.stderr).toBe("");
        expect(run.stdout).toBe("2 true 2026-03-30");
      },
    );
  });
});

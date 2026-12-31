import { CalendarDate } from "@diario/shared/kernel";
import { localToday } from "./local-date";

describe("localToday", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  function at(timeZone: string, instant: string): CalendarDate {
    vi.stubEnv("TZ", timeZone);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(instant) });
    return localToday();
  }

  it.each([
    ["ahead of", "Pacific/Auckland", "2026-11-23T12:00:00Z", "2026-11-24"],
    ["behind", "America/Los_Angeles", "2026-11-23T03:00:00Z", "2026-11-22"],
  ])(
    "gives the local date in a zone %s UTC",
    (_side, timeZone, instant, expected) => {
      expect(at(timeZone, instant).toString()).toBe(expected);
    },
  );

  it("pads a one-digit month and day with a zero", () => {
    expect(at("Europe/Madrid", "2027-03-05T12:00:00Z").toString()).toBe(
      "2027-03-05",
    );
  });

  it("returns a CalendarDate", () => {
    expect(at("Europe/Madrid", "2026-11-23T12:00:00Z")).toBeInstanceOf(
      CalendarDate,
    );
  });
});

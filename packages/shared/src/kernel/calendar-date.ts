/** The text is not a real `YYYY-MM-DD` calendar date. The message never repeats it. */
export class InvalidCalendarDateError extends Error {
  constructor() {
    super("Not a valid calendar date (expected YYYY-MM-DD)");
    this.name = "InvalidCalendarDateError";
  }
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const isLeapYear = (year: number): boolean =>
  year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * Days since a fixed origin in the proleptic Gregorian calendar. Counting years from
 * March leaves the leap day at the end of the year, so month lengths follow a formula.
 */
function dayNumber(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const monthFromMarch = (month + 9) % 12;
  return (
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) +
    Math.floor((153 * monthFromMarch + 2) / 5) +
    day
  );
}

/**
 * A calendar date without time or time zone (RNF-4), immutable. It uses integer
 * arithmetic only: never `Date`, so no time zone or clock can change a result.
 */
export class CalendarDate {
  private constructor(
    private readonly iso: string,
    private readonly days: number,
  ) {
    Object.freeze(this);
  }

  /** Accepts only `YYYY-MM-DD` dates that exist, from year 0001 to 9999. */
  static fromIso(text: string): CalendarDate {
    // `exec` would turn another value, such as an array, into text and accept it.
    if (typeof text !== "string") throw new InvalidCalendarDateError();
    const match = ISO_DATE.exec(text);
    if (!match) throw new InvalidCalendarDateError();
    const [year, month, day] = match.slice(1).map(Number);
    // Year 0 does not exist in the PostgreSQL `date` type.
    if (
      year < 1 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > daysInMonth(year, month)
    ) {
      throw new InvalidCalendarDateError();
    }
    return new CalendarDate(text, dayNumber(year, month, day));
  }

  /** Negative, zero or positive: this date is before, equal to or after `other`. */
  compareTo(other: CalendarDate): number {
    return Math.sign(this.days - other.days);
  }

  equals(other: CalendarDate): boolean {
    return this.days === other.days;
  }

  /** Signed number of days from `other` to this date. */
  daysSince(other: CalendarDate): number {
    return this.days - other.days;
  }

  toString(): string {
    return this.iso;
  }

  toJSON(): string {
    return this.iso;
  }
}

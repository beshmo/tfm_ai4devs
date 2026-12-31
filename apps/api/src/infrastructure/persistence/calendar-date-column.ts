import { CalendarDate } from "@diario/shared/kernel";

/**
 * The day of a `date` column, which Prisma gives as midnight UTC. `toISOString()`
 * is always UTC; local methods such as `getDate()` would give the previous day
 * west of UTC. This is the only place that converts these columns.
 */
export function toCalendarDate(date: Date): CalendarDate {
  return CalendarDate.fromIso(date.toISOString().slice(0, 10));
}

import { CalendarDate } from "@diario/shared/kernel";

/**
 * Today in the time zone of the browser. Not `toISOString`, which gives the UTC
 * date. It reads the clock on every call: the app may stay open past midnight.
 */
export function localToday(): CalendarDate {
  const now = new Date();
  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return CalendarDate.fromIso(`${year}-${month}-${day}`);
}

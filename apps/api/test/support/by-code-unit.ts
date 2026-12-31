/**
 * Compares by UTF-16 code unit, whatever the locale. For lowercase UUIDs it is
 * the order PostgreSQL gives to the `uuid` type.
 */
export const byCodeUnit = (a: string, b: string) =>
  Number(a > b) - Number(a < b);

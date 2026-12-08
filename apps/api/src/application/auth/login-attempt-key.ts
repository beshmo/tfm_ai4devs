/**
 * Key of the failed-attempt count: the normalised username.
 * It takes no client address on purpose, so changing IP does not evade the limit.
 */
export function loginAttemptKey(username: string): string {
  return username.trim().toLowerCase();
}

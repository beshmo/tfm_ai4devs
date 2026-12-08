export interface PasswordHasher {
  /**
   * With `hash = null` (unknown user) it still performs a full verification
   * and returns `false`, so the response time does not reveal the user.
   */
  verify(password: string, hash: string | null): Promise<boolean>;
}

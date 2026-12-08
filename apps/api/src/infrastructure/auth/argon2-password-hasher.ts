import * as argon2 from "argon2";
import type { PasswordHasher } from "../../domain/user/password-hasher";

type VerifyFn = (hash: string, password: string) => Promise<boolean>;

/** Verifies Argon2id hashes, the ones the seed stores (default `argon2` parameters). */
export class Argon2PasswordHasher implements PasswordHasher {
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly verifyFn: VerifyFn = argon2.verify) {}

  async verify(password: string, hash: string | null): Promise<boolean> {
    if (hash === null) {
      // Same cost as a real check, so an unknown user cannot be told by timing.
      await this.verifyFn(await this.getDummyHash(), password);
      return false;
    }
    try {
      return await this.verifyFn(hash, password);
    } catch {
      return false;
    }
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= argon2.hash(`dummy-${Date.now()}-${Math.random()}`, {
      type: argon2.argon2id,
    });
    return this.dummyHash;
  }
}

import * as argon2 from "argon2";
import type { PasswordHasher } from "../../domain/user/password-hasher";

type VerifyFn = (hash: string, password: string) => Promise<boolean>;
type HashFn = () => Promise<string>;

const hashDummy: HashFn = () =>
  argon2.hash(`dummy-${Date.now()}-${Math.random()}`, {
    type: argon2.argon2id,
  });

/** Verifies Argon2id hashes, the ones the seed stores (default `argon2` parameters). */
export class Argon2PasswordHasher implements PasswordHasher {
  private dummyHash: string | undefined;

  constructor(
    private readonly verifyFn: VerifyFn = argon2.verify,
    private readonly hashFn: HashFn = hashDummy,
  ) {}

  /**
   * Generates the dummy hash up front, so the first unknown user costs the same as
   * any other. If it fails, startup fails: the module awaits this before serving.
   */
  async init(): Promise<void> {
    await this.getDummyHash();
  }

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

  /** Only a successful value is stored, so a failure is retried on the next call. */
  private async getDummyHash(): Promise<string> {
    this.dummyHash ??= await this.hashFn();
    return this.dummyHash;
  }
}

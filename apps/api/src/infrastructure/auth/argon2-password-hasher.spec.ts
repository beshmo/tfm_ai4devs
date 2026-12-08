import { Argon2PasswordHasher } from "./argon2-password-hasher";

describe("Argon2PasswordHasher dummy hash", () => {
  const dummy = "$argon2id$dummy";

  it("generates the dummy hash in init() and not again on verify", async () => {
    const hashFn = jest.fn(async () => dummy);
    const verifyFn = jest.fn(async () => false);
    const hasher = new Argon2PasswordHasher(verifyFn, hashFn);

    await hasher.init();
    await hasher.verify("pw", null);
    await hasher.verify("pw", null);

    expect(hashFn).toHaveBeenCalledTimes(1);
    expect(verifyFn).toHaveBeenCalledTimes(2);
    expect(verifyFn).toHaveBeenCalledWith(dummy, "pw");
  });

  it("makes init() fail when the hash cannot be generated", async () => {
    const hashFn = jest.fn().mockRejectedValue(new Error("no memory"));
    const hasher = new Argon2PasswordHasher(async () => false, hashFn);

    await expect(hasher.init()).rejects.toThrow("no memory");
  });

  it("retries on the next call after a failed generation instead of keeping the rejection", async () => {
    const hashFn = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValue(dummy);
    const verifyFn = jest.fn(async () => false);
    const hasher = new Argon2PasswordHasher(verifyFn, hashFn);

    await expect(hasher.verify("pw", null)).rejects.toThrow("transient");
    await expect(hasher.verify("pw", null)).resolves.toBe(false);

    expect(hashFn).toHaveBeenCalledTimes(2);
  });
});

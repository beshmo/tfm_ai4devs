/**
 * The stable code of a task (RF-15): `T-` and its number with at least three digits.
 * Immutable. It does not read codes: no route receives one yet.
 */
export class TaskCode {
  private constructor(private readonly number: number) {
    Object.freeze(this);
  }

  static fromNumber(number: number): TaskCode {
    if (!Number.isInteger(number) || number < 1) {
      throw new RangeError("A task number must be a positive integer");
    }
    return new TaskCode(number);
  }

  /** Compares the numbers: as text, `T-1000` would go before `T-999`. */
  compareTo(other: TaskCode): number {
    return Math.sign(this.number - other.number);
  }

  toString(): string {
    return `T-${String(this.number).padStart(3, "0")}`;
  }
}

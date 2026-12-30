/**
 * The record does not exist for this user. A foreign and a missing record are the
 * same case, so the message is fixed (D-8).
 */
export class ResourceNotFoundError extends Error {
  constructor() {
    super("Resource not found");
    this.name = "ResourceNotFoundError";
  }
}

import type { SessionHandle } from "./session-handle";

export class Logout {
  async execute(command: { session: SessionHandle }): Promise<void> {
    await command.session.destroy();
  }
}

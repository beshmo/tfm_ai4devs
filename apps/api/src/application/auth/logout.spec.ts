import { Logout } from "./logout";
import type { SessionHandle } from "./session-handle";

describe("Logout", () => {
  it("destroys the session once", async () => {
    let destroyed = 0;
    const session: SessionHandle = {
      establish: async () => {},
      destroy: async () => {
        destroyed += 1;
      },
    };

    await new Logout().execute({ session });

    expect(destroyed).toBe(1);
  });
});

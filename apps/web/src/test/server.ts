import { setupServer } from "msw/node";

/** Fake API of the component tests: each test declares its handlers with `server.use`. */
export const server = setupServer();

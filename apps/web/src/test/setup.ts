import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { server } from "./server";

const unhandled: string[] = [];

beforeAll(() => {
  server.listen({
    onUnhandledFrame({ frame, defaults }) {
      // MSW types `frame.data` as unknown; this app only speaks HTTP.
      const { request } = frame.data as { request: Request };
      unhandled.push(`${request.method} ${request.url}`);
      defaults.error();
    },
  });
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  // The request already failed, but the code under test may swallow that error.
  const requests = unhandled.splice(0);
  if (requests.length > 0) {
    throw new Error(`Unhandled requests: ${requests.join(", ")}`);
  }
});

afterAll(() => server.close());

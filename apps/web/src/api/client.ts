import type { QueryClient } from "@tanstack/react-query";
import { localToday } from "../shared/local-date";

const API_PREFIX = "/api";
/** A 401 here means "wrong credentials", not "session lost" (design.md, decision 3). */
const LOGIN_PATH = "/auth/login";
/** Same rule as the server: any other method is a write and needs the date. */
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
/** By segment: `/authors` is not authentication. */
const AUTH_PATH = /^\/auth(?:[/?#]|$)/;

/** Error returned by the API, following the `Error` schema of docs/api/openapi.yaml. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    /** Value of a `Retry-After` header given in seconds, if the response had one. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The request never produced an HTTP response (offline, DNS, connection reset). */
export class NetworkError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("Network request failed", options);
    this.name = "NetworkError";
  }
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

export interface ApiClient {
  request<T = unknown>(path: string, options?: RequestOptions): Promise<T>;
  /** Subscribes to the "session lost" notice; returns the unsubscribe function. */
  onSessionLost(listener: () => void): () => void;
}

export interface ApiClientDependencies {
  queryClient: QueryClient;
  fetch?: typeof fetch;
}

/** The HTTP-date form of `Retry-After` is not emitted by the API: treated as absent. */
function readRetryAfter(response: Response): number | undefined {
  const value = response.headers.get("Retry-After");
  return value !== null && /^\d+$/.test(value) ? Number(value) : undefined;
}

async function readErrorBody(
  response: Response,
): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function createApiClient({
  queryClient,
  fetch: fetchImpl = (...args) => globalThis.fetch(...args),
}: ApiClientDependencies): ApiClient {
  const listeners = new Set<() => void>();

  function handleSessionLost(): void {
    queryClient.clear();
    for (const listener of [...listeners]) listener();
  }

  async function request<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    const { method = "GET", body, signal } = options;
    const headers = new Headers({ Accept: "application/json" });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    if (!READ_METHODS.has(method.toUpperCase()) && !AUTH_PATH.test(path)) {
      headers.set("X-Client-Date", localToday().toString());
    }

    let response: Response;
    try {
      response = await fetchImpl(`${API_PREFIX}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "same-origin",
        signal,
      });
    } catch (cause) {
      throw new NetworkError({ cause });
    }

    if (response.ok) {
      if (response.status === 204) return undefined as T;
      return (await response.json()) as T;
    }

    const payload = await readErrorBody(response);
    const error = new ApiError(
      response.status,
      typeof payload.code === "string" ? payload.code : "UNKNOWN_ERROR",
      typeof payload.message === "string"
        ? payload.message
        : response.statusText,
      payload.details,
      readRetryAfter(response),
    );
    if (response.status === 401 && path !== LOGIN_PATH) handleSessionLost();
    throw error;
  }

  return {
    request,
    onSessionLost(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

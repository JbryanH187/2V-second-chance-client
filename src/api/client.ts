import { session } from "../auth/session";

/** A non-2xx answer (or a network failure, status 0) with the API's JSON error body when there is one. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: Record<string, unknown> | null;
  /** Seconds the server asked to wait (Retry-After of a 429), when it said. */
  readonly retryAfter: number | null;

  constructor(status: number, code: string, body: Record<string, unknown> | null = null, retryAfter: number | null = null) {
    super(`${status} ${code}`);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.body = body;
    this.retryAfter = retryAfter;
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }

  /** The API is limiting requests (429): nothing was wrong with the request, only the pace. */
  get isThrottled(): boolean {
    return this.status === 429;
  }

  get details(): Array<{ path: string; message: string }> {
    const d = this.body?.details;
    return Array.isArray(d) ? (d as Array<{ path: string; message: string }>) : [];
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: URLSearchParams | Record<string, string | number | undefined | null>;
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Send the Bearer token when there is one (default true). */
  auth?: boolean;
}

function isBlob(value: unknown): value is Blob {
  return typeof value === "object" && value !== null && typeof (value as Blob).arrayBuffer === "function" && typeof (value as Blob).type === "string";
}

function buildUrl(path: string, query: RequestOptions["query"]): URL {
  const url = new URL(path, window.location.origin);
  if (query instanceof URLSearchParams) {
    for (const [k, v] of query) url.searchParams.append(k, v);
  } else if (query) {
    for (const [k, v] of Object.entries(query)) if (v != null && v !== "") url.searchParams.set(k, String(v));
  }
  return url;
}

/** Retry-After as seconds. A date is the other form the header can take; anything else is unknown. */
function retryAfterSeconds(res: Response): number | null {
  const raw = res.headers.get("retry-after");
  if (!raw) return null;
  const seconds = /^\d+$/.test(raw) ? Number(raw) : Math.ceil((Date.parse(raw) - Date.now()) / 1000);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

async function readBody(res: Response): Promise<Record<string, unknown> | null> {
  if (res.status === 204) return null;
  try {
    const data: unknown = await res.json();
    return data && typeof data === "object" ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * The only place that talks to the network. Every query and mutation goes through here, so auth,
 * error typing and 401 handling live in one spot (and T9 can wrap mutations for the offline queue).
 */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", query, body, signal, headers = {}, auth = true } = options;
  const token = auth ? session.getToken() : null;
  // A Blob goes out as it is (photo upload: the raw bytes, with their own type); anything else is JSON.
  const raw = isBlob(body);
  const init: RequestInit = {
    method,
    signal: signal ?? null,
    headers: {
      Accept: "application/json",
      ...(raw ? { "Content-Type": body.type } : body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(raw ? { body } : body !== undefined ? { body: JSON.stringify(body) } : {}),
  };

  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), init);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (signal?.aborted) throw err;
    throw new ApiError(0, "network");
  }

  const data = await readBody(res);
  if (res.ok) return data as T;

  // A 401 on a request that carried a token means the session is over (expired or revoked).
  // Login itself sends no token, so a wrong password does not land here.
  if (res.status === 401 && token) session.clear({ expired: true });

  const code = typeof data?.error === "string" ? data.error : `http_${res.status}`;
  throw new ApiError(res.status, code, data, retryAfterSeconds(res));
}

export const isAbort = (err: unknown): boolean => err instanceof DOMException && err.name === "AbortError";

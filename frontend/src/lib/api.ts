import type {
  AuthConfig,
  CreateGoogleFormResponse,
  FormDefinition,
  FormSort,
  GenerateFormRequest,
  GenerateFormResponse,
  GenerationHistoryItem,
  SavedFormDetail,
  SavedForm,
  User,
  ValidationIssue,
} from "@gfa/shared";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function getValidationIssues(error: unknown): ValidationIssue[] {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return [];
  return error.details.filter(
    (item): item is ValidationIssue =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as ValidationIssue).path === "string" &&
      typeof (item as ValidationIssue).message === "string",
  );
}

/* ------------------------------------------------------------------ */
/* CSRF token management (double-submit cookie)                        */
/* ------------------------------------------------------------------ */

let csrfToken: string | null = null;
let csrfInFlight: Promise<string> | null = null;

async function requestCsrfToken(): Promise<string> {
  let response: Response;
  try {
    response = await fetch("/api/auth/csrf", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Unable to reach the server. Check your connection and try again.");
  }
  if (!response.ok) {
    throw new ApiError(response.status, "CSRF_ERROR", "Could not initialize a secure session. Please refresh the page.");
  }
  const data = (await response.json()) as { csrfToken?: string | null };
  if (!data.csrfToken) {
    throw new ApiError(500, "CSRF_ERROR", "Could not initialize a secure session. Please refresh the page.");
  }
  csrfToken = data.csrfToken;
  return data.csrfToken;
}

export function primeCsrfToken(): Promise<string> {
  if (csrfToken) return Promise.resolve(csrfToken);
  if (!csrfInFlight) {
    csrfInFlight = requestCsrfToken().finally(() => {
      csrfInFlight = null;
    });
  }
  return csrfInFlight;
}

async function refreshCsrfToken(): Promise<string> {
  csrfToken = null;
  csrfInFlight = null;
  return primeCsrfToken();
}

export function resetCsrfToken(): void {
  csrfToken = null;
  csrfInFlight = null;
}

/* ------------------------------------------------------------------ */
/* Core fetch wrapper                                                  */
/* ------------------------------------------------------------------ */

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

async function parseError(response: Response): Promise<ApiError> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON error response (e.g. proxy error page).
  }
  const body = payload as { error?: { code?: string; message?: string; details?: unknown; requestId?: string } } | null;
  const info = body?.error;
  const code = info?.code ?? `HTTP_${response.status}`;
  const message =
    info?.message ??
    (response.status === 429
      ? "Too many requests. Please slow down and try again shortly."
      : "The server rejected the request. Please try again.");
  return new ApiError(response.status, code, message, info?.details, info?.requestId);
}

async function rawFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiError(0, "NETWORK_ERROR", "Unable to reach the server. Check your connection and try again.");
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const mutating = !SAFE_METHODS.has(method);

  const baseHeaders: Record<string, string> = { Accept: "application/json" };
  let serializedBody: string | undefined;
  if (options.body !== undefined) {
    baseHeaders["Content-Type"] = "application/json";
    serializedBody = JSON.stringify(options.body);
  }

  const send = (token: string | null): Promise<Response> => {
    const headers = token ? { ...baseHeaders, "X-CSRF-Token": token } : baseHeaders;
    const init: RequestInit = {
      method,
      credentials: "include",
      headers,
      cache: "no-store",
    };
    if (serializedBody !== undefined) init.body = serializedBody;
    if (options.signal) init.signal = options.signal;
    return rawFetch(path, init);
  };

  let response: Response;
  if (mutating) {
    const token = await primeCsrfToken();
    response = await send(token);
    if (response.status === 403) {
      const error = await parseError(response);
      if (error.code === "CSRF_INVALID") {
        // The CSRF cookie may have expired or rotated: refresh the token and retry once.
        const freshToken = await refreshCsrfToken();
        response = await send(freshToken);
        if (!response.ok) {
          const retryError = await parseError(response);
          notifyUnauthorized(retryError);
          throw retryError;
        }
      } else {
        notifyUnauthorized(error);
        throw error;
      }
    } else if (!response.ok) {
      const error = await parseError(response);
      notifyUnauthorized(error);
      throw error;
    }
  } else {
    response = await send(null);
    if (!response.ok) {
      const error = await parseError(response);
      notifyUnauthorized(error);
      throw error;
    }
  }

  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(response.status, "INVALID_RESPONSE", "The server returned an unexpected response.");
  }
}

function notifyUnauthorized(error: ApiError): void {
  if (error.status === 401 && error.code === "AUTH_REQUIRED" && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("gfa:unauthorized"));
  }
}

/* ------------------------------------------------------------------ */
/* Endpoint helpers                                                    */
/* ------------------------------------------------------------------ */

export const api = {
  auth: {
    config: () => apiRequest<AuthConfig>("/api/auth/config"),
    me: () => apiRequest<{ user: User | null }>("/api/auth/me"),
    demoLogin: () => apiRequest<{ user: User }>("/api/auth/demo-login", { method: "POST" }),
    logout: () => apiRequest<{ success: boolean }>("/api/auth/logout", { method: "POST" }),
  },
  ai: {
    generate: (input: GenerateFormRequest) =>
      apiRequest<GenerateFormResponse>("/api/ai/generate", { method: "POST", body: input }),
  },
  forms: {
    list: (params: { search?: string; sort?: FormSort } = {}, signal?: AbortSignal) => {
      const query = new URLSearchParams();
      if (params.search?.trim()) query.set("search", params.search.trim());
      if (params.sort) query.set("sort", params.sort);
      const suffix = query.toString() ? `?${query.toString()}` : "";
      return apiRequest<{ forms: SavedForm[] }>(`/api/forms${suffix}`, { signal });
    },
    get: (id: string, signal?: AbortSignal) =>
      apiRequest<{ form: SavedFormDetail }>(`/api/forms/${encodeURIComponent(id)}`, { signal }),
    createDraft: (form: FormDefinition) =>
      apiRequest<{ form: SavedFormDetail }>("/api/forms", { method: "POST", body: { form } }),
    update: (
      id: string,
      patch: { title?: string; description?: string; questions?: FormDefinition["questions"] },
    ) =>
      apiRequest<{ form: SavedFormDetail }>(`/api/forms/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: patch,
      }),
    remove: (id: string) => apiRequest<void>(`/api/forms/${encodeURIComponent(id)}`, { method: "DELETE" }),
    createGoogle: (
      form: FormDefinition,
      options: { generationId?: string | null; formId?: string | null } = {},
    ) => {
      const body: { form: FormDefinition; generationId?: string; formId?: string } = { form };
      if (options.generationId) body.generationId = options.generationId;
      if (options.formId) body.formId = options.formId;
      return apiRequest<CreateGoogleFormResponse>("/api/forms/create-google", { method: "POST", body });
    },
  },
  history: {
    list: (limit = 50, signal?: AbortSignal) =>
      apiRequest<{ history: GenerationHistoryItem[] }>(`/api/history?limit=${encodeURIComponent(String(limit))}`, {
        signal,
      }),
  },
};

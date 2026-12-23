import { describe, expect, it, vi } from "vitest";
import { ApiError, api, apiRequest, primeCsrfToken, resetCsrfToken } from "../lib/api";
import { SAMPLE_FORM, apiError, createMockApi, installFetchMock, jsonResponse } from "./test-utils";

describe("api client", () => {
  it("primes the CSRF token and sends it on mutating requests only", async () => {
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/echo") {
          return jsonResponse({ ok: true, token: request.headers["x-csrf-token"] });
        }
        if (request.method === "GET" && request.url === "/api/plain") {
          return jsonResponse({ ok: true });
        }
        return undefined;
      },
    });

    await apiRequest("/api/plain");
    expect(mock.requests.filter((r) => r.url === "/api/auth/csrf")).toHaveLength(0);

    const first = await apiRequest<{ ok: boolean; token: string }>("/api/echo", { method: "POST", body: { a: 1 } });
    expect(first.token).toBeTruthy();
    expect(first.token.length).toBeGreaterThanOrEqual(32);
    expect(mock.requests.filter((r) => r.url === "/api/auth/csrf")).toHaveLength(1);
    const post = mock.requests.find((r) => r.method === "POST" && r.url === "/api/echo");
    expect(post?.headers["x-csrf-token"]).toBe(first.token);
    expect(post?.headers["content-type"]).toBe("application/json");
    expect(post?.body).toEqual({ a: 1 });

    // Second mutation reuses the cached token instead of refetching.
    await apiRequest("/api/echo", { method: "POST", body: { a: 2 } });
    expect(mock.requests.filter((r) => r.url === "/api/auth/csrf")).toHaveLength(1);
  });

  it("refreshes the CSRF token and retries once when the server reports CSRF_INVALID", async () => {
    let csrfCalls = 0;
    let postCalls = 0;
    const tokensSeen: Array<string | undefined> = [];
    installFetchMock((request) => {
      if (request.url === "/api/auth/csrf") {
        csrfCalls += 1;
        return jsonResponse({ csrfToken: `csrf-token-${csrfCalls}-0123456789abcdefghijklmnop` });
      }
      if (request.method === "POST" && request.url === "/api/things") {
        postCalls += 1;
        tokensSeen.push(request.headers["x-csrf-token"]);
        if (postCalls === 1) return apiError(403, "CSRF_INVALID", "Your session token is invalid.");
        return jsonResponse({ created: true });
      }
      return undefined;
    });

    const result = await apiRequest<{ created: boolean }>("/api/things", { method: "POST", body: {} });
    expect(result).toEqual({ created: true });
    expect(csrfCalls).toBe(2);
    expect(postCalls).toBe(2);
    expect(tokensSeen[0]).toContain("csrf-token-1");
    expect(tokensSeen[1]).toContain("csrf-token-2");
  });

  it("does not retry more than once when CSRF keeps failing", async () => {
    let postCalls = 0;
    installFetchMock((request) => {
      if (request.url === "/api/auth/csrf") {
        return jsonResponse({ csrfToken: "csrf-token-0123456789abcdefghijklmnopqrstuvwxyz" });
      }
      if (request.method === "POST" && request.url === "/api/things") {
        postCalls += 1;
        return apiError(403, "CSRF_INVALID", "Still invalid");
      }
      return undefined;
    });
    await expect(apiRequest("/api/things", { method: "POST" })).rejects.toMatchObject({ status: 403, code: "CSRF_INVALID" });
    expect(postCalls).toBe(2);
  });

  it("throws structured ApiError instances for validation and server failures", async () => {
    createMockApi({
      overrides: (request) => {
        if (request.url === "/api/bad") {
          return apiError(400, "VALIDATION_ERROR", "Please check the highlighted fields.", [
            { path: "prompt", message: "Too short" },
          ]);
        }
        if (request.url === "/api/boom") return apiError(500, "INTERNAL_ERROR", "Something went wrong on our side.");
        return undefined;
      },
    });

    await expect(apiRequest("/api/bad")).rejects.toMatchObject({
      name: "ApiError",
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Please check the highlighted fields.",
      details: [{ path: "prompt", message: "Too short" }],
    });
    const error = await apiRequest("/api/boom").catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(500);
    expect((error as ApiError).details).toBeUndefined();
  });

  it("maps network failures to a friendly NETWORK_ERROR", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    await expect(apiRequest("/api/anything")).rejects.toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });

  it("notifies listeners when a session expires (401 AUTH_REQUIRED)", async () => {
    createMockApi({
      overrides: (request) => {
        if (request.url === "/api/forms") return apiError(401, "AUTH_REQUIRED", "Please sign in to continue.");
        return undefined;
      },
    });
    const listener = vi.fn();
    window.addEventListener("gfa:unauthorized", listener);
    await expect(apiRequest("/api/forms")).rejects.toMatchObject({ status: 401, code: "AUTH_REQUIRED" });
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener("gfa:unauthorized", listener);
  });

  it("builds query strings for list endpoints and optional payload fields", async () => {
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "GET" && request.url.startsWith("/api/forms?")) return jsonResponse({ forms: [] });
        if (request.method === "GET" && request.url === "/api/forms") return jsonResponse({ forms: [] });
        if (request.method === "GET" && request.url.startsWith("/api/history?")) return jsonResponse({ history: [] });
        if (request.method === "POST" && request.url === "/api/forms/create-google") {
          return jsonResponse({ form: { id: "x" }, googleFormUrl: "http://localhost/viewform" });
        }
        return undefined;
      },
    });

    await api.forms.list();
    await api.forms.list({ search: "  feedback form ", sort: "title_asc" });
    await api.history.list(25);
    await api.forms.createGoogle(SAMPLE_FORM);
    await api.forms.createGoogle(SAMPLE_FORM, { generationId: "gen-uuid" });
    await api.forms.createGoogle(SAMPLE_FORM, { generationId: "gen-uuid", formId: "11111111-1111-4111-8111-111111111111" });

    const urls = mock.requests.map((r) => `${r.method} ${r.url}`);
    expect(urls).toContain("GET /api/forms");
    expect(urls).toContain("GET /api/forms?search=feedback+form&sort=title_asc");
    expect(urls).toContain("GET /api/history?limit=25");

    const publishBodies = mock.requests
      .filter((r) => r.url === "/api/forms/create-google")
      .map((r) => r.body as Record<string, unknown>);
    expect(publishBodies).toHaveLength(3);
    expect(publishBodies[0]).toEqual({ form: SAMPLE_FORM });
    expect(publishBodies[0]).not.toHaveProperty("generationId");
    expect(publishBodies[1]).toEqual({ form: SAMPLE_FORM, generationId: "gen-uuid" });
    expect(publishBodies[2]).toEqual({
      form: SAMPLE_FORM,
      generationId: "gen-uuid",
      formId: "11111111-1111-4111-8111-111111111111",
    });
  });

  it("shares one in-flight CSRF request between concurrent callers", async () => {
    let csrfCalls = 0;
    installFetchMock((request) => {
      if (request.url === "/api/auth/csrf") {
        csrfCalls += 1;
        return jsonResponse({ csrfToken: "shared-csrf-token-0123456789abcdefghijklmnop" });
      }
      return undefined;
    });
    resetCsrfToken();
    const [a, b] = await Promise.all([primeCsrfToken(), primeCsrfToken()]);
    expect(a).toBe(b);
    expect(csrfCalls).toBe(1);
  });
});

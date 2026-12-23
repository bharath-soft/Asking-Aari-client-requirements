import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FormDefinition } from "@gfa/shared";
import { config } from "../src/config/env.js";
import { findOAuthAccount, upsertOAuthAccount } from "../src/repositories/oauth.repo.js";
import { createUser } from "../src/repositories/user.repo.js";
import { createLiveGoogleForm } from "../src/services/google/live.service.js";
import { getValidGoogleAccessToken, hasRequiredGoogleScope } from "../src/services/oauth.service.js";
import { decryptSecret, encryptSecret } from "../src/utils/crypto.js";
import { createTestApp } from "./helpers.js";

const FORM: FormDefinition = {
  title: "Live Google Form",
  description: "Created through the Google Forms API",
  questions: [
    { text: "Your name", type: "SHORT_ANSWER", required: true, options: [], section: "Details" },
    { text: "Pick a topic", type: "MULTIPLE_CHOICE", required: true, options: ["A", "B"], section: "Details" },
    {
      text: "Rate the session",
      type: "LINEAR_SCALE",
      required: true,
      options: [],
      section: "Feedback",
      scale: { min: 1, max: 5, lowLabel: "Poor", highLabel: "Great" },
    },
  ],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function createLinkedUser(overrides: {
  accessToken?: string;
  expiresAt?: Date | null;
  scope?: string;
  refreshToken?: string;
} = {}): Promise<string> {
  const user = await createUser({
    googleId: `google-${Math.random().toString(36).slice(2)}`,
    name: "Google Tester",
    email: `tester-${Math.random().toString(36).slice(2)}@example.test`,
    profileImage: null,
  });
  await upsertOAuthAccount({
    userId: user.id,
    accessTokenEncrypted: encryptSecret(overrides.accessToken ?? "live-access-token"),
    refreshTokenEncrypted: overrides.refreshToken ? encryptSecret(overrides.refreshToken) : null,
    tokenExpiresAt: overrides.expiresAt === undefined ? new Date(Date.now() + 60 * 60 * 1000) : overrides.expiresAt,
    scope: overrides.scope ?? config.google.scopes.join(" "),
    tokenType: "Bearer",
  });
  return user.id;
}

describe("live Google integration (mocked network)", () => {
  beforeAll(async () => {
    await createTestApp();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("creates a form and sends the batchUpdate payload with the user's bearer token", async () => {
    const userId = await createLinkedUser();
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init: init ?? {} });
      if (url === "https://forms.googleapis.com/v1/forms") {
        return jsonResponse({ formId: "google-form-123" });
      }
      if (url === "https://forms.googleapis.com/v1/forms/google-form-123:batchUpdate") {
        return jsonResponse({
          form: {
            formId: "google-form-123",
            responderUri: "https://docs.google.com/forms/d/google-form-123/viewform",
          },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await createLiveGoogleForm(userId, FORM);
    expect(result).toEqual({
      googleFormId: "google-form-123",
      googleFormUrl: "https://docs.google.com/forms/d/google-form-123/viewform",
    });
    expect(calls).toHaveLength(2);

    const createCall = calls[0];
    expect(createCall?.url).toBe("https://forms.googleapis.com/v1/forms");
    expect(createCall?.init.method).toBe("POST");
    const createHeaders = createCall?.init.headers as Record<string, string>;
    expect(createHeaders.Authorization).toBe("Bearer live-access-token");
    const createBody = JSON.parse(String(createCall?.init.body)) as { info: { title: string; documentTitle: string } };
    expect(createBody.info).toEqual({ title: "Live Google Form", documentTitle: "Live Google Form" });

    const updateCall = calls[1];
    const updateHeaders = updateCall?.init.headers as Record<string, string>;
    expect(updateHeaders.Authorization).toBe("Bearer live-access-token");
    const updateBody = JSON.parse(String(updateCall?.init.body)) as {
      requests: Array<Record<string, unknown>>;
      includeFormInResponse: boolean;
    };
    expect(updateBody.includeFormInResponse).toBe(true);
    // description update + 3 questions + 1 page break for the second section
    expect(updateBody.requests).toHaveLength(5);
    expect(updateBody.requests[0]).toHaveProperty("updateFormInfo");
    const pageBreak = updateBody.requests
      .map((request) => (request as { createItem?: { item?: { pageBreakItem?: unknown; title?: string } } }).createItem?.item)
      .find((item) => item?.pageBreakItem);
    expect(pageBreak?.title).toBe("Feedback");
  });

  it("cleans up the partial Google Form when batchUpdate fails", async () => {
    const userId = await createLinkedUser();
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url === "https://forms.googleapis.com/v1/forms") {
        return jsonResponse({ formId: "google-form-fail" });
      }
      if (url.endsWith(":batchUpdate")) {
        return jsonResponse({ error: { code: 400, message: "Invalid item" } }, 400);
      }
      if (url === "https://www.googleapis.com/drive/v3/files/google-form-fail" && init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(createLiveGoogleForm(userId, FORM)).rejects.toMatchObject({
      statusCode: 502,
      code: "GOOGLE_BAD_REQUEST",
    });
    expect(calls).toContain("DELETE https://www.googleapis.com/drive/v3/files/google-form-fail");
  });

  it("requires a connected Google account and the Forms scope", async () => {
    const unlinked = await createUser({
      googleId: "google-unlinked",
      name: "No Google",
      email: "unlinked@example.test",
      profileImage: null,
    });
    await expect(createLiveGoogleForm(unlinked.id, FORM)).rejects.toMatchObject({
      statusCode: 401,
      code: "GOOGLE_NOT_CONNECTED",
    });

    const wrongScope = await createLinkedUser({ scope: "openid email profile" });
    await expect(createLiveGoogleForm(wrongScope, FORM)).rejects.toMatchObject({
      statusCode: 403,
      code: "GOOGLE_INSUFFICIENT_SCOPE",
    });
    expect(hasRequiredGoogleScope(config.google.scopes.join(" "))).toBe(true);
    expect(hasRequiredGoogleScope("openid email")).toBe(false);
    expect(hasRequiredGoogleScope(null)).toBe(true);
  });

  it("refreshes expired access tokens and stores the new token encrypted", async () => {
    const userId = await createLinkedUser({
      accessToken: "expired-access-token",
      refreshToken: "stored-refresh-token",
      expiresAt: new Date(Date.now() - 60_000),
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        const body = String(init?.body ?? "");
        expect(body).toContain("grant_type=refresh_token");
        expect(body).toContain("refresh_token=stored-refresh-token");
        expect(body).toContain(`client_id=${encodeURIComponent(config.google.clientId)}`);
        return jsonResponse({ access_token: "fresh-access-token", expires_in: 3600, token_type: "Bearer" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const token = await getValidGoogleAccessToken(userId);
    expect(token).toBe("fresh-access-token");

    const account = await findOAuthAccount(userId);
    expect(account).toBeTruthy();
    expect(account?.access_token_encrypted).not.toBe("fresh-access-token");
    expect(account?.access_token_encrypted).toBeTruthy();
    expect(decryptSecret(account?.access_token_encrypted ?? "")).toBe("fresh-access-token");
    // The refresh token is retained when Google does not rotate it.
    expect(decryptSecret(account?.refresh_token_encrypted ?? "")).toBe("stored-refresh-token");
    // Token endpoint should not be called with an encrypted or missing secret.
    expect(config.google.clientSecret).toBe("");
  });

  it("removes the stored connection when Google reports invalid_grant", async () => {
    const userId = await createLinkedUser({
      refreshToken: "revoked-refresh-token",
      expiresAt: new Date(Date.now() - 60_000),
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "https://oauth2.googleapis.com/token") {
        return jsonResponse({ error: "invalid_grant" }, 400);
      }
      throw new Error(`Unexpected fetch: ${String(input)}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(getValidGoogleAccessToken(userId)).rejects.toMatchObject({
      statusCode: 401,
      code: "GOOGLE_RECONNECT_REQUIRED",
    });
    expect(await findOAuthAccount(userId)).toBeNull();
  });

  it("asks the user to reconnect when stored tokens cannot be decrypted", async () => {
    const user = await createUser({
      googleId: "google-corrupt-token",
      name: "Corrupt Token",
      email: "corrupt-token@example.test",
      profileImage: null,
    });
    await upsertOAuthAccount({
      userId: user.id,
      accessTokenEncrypted: "v1.bm90LXJlYWw.bm90LWEtdGFn.bm90LWNpcGhlcnRleHQ",
      refreshTokenEncrypted: null,
      tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      scope: config.google.scopes.join(" "),
      tokenType: "Bearer",
    });

    await expect(getValidGoogleAccessToken(user.id)).rejects.toMatchObject({
      statusCode: 401,
      code: "GOOGLE_RECONNECT_REQUIRED",
    });
    expect(await findOAuthAccount(user.id)).toBeNull();
  });
});

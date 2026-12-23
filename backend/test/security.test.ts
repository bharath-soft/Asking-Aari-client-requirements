import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { getDb } from "../src/db/client.js";
import { sanitizeNextPath } from "../src/services/auth.service.js";
import { decryptSecret, encryptSecret, hashSessionToken } from "../src/utils/crypto.js";
import { parseAndValidateAiOutput } from "../src/services/ai/openai-provider.js";
import { createDemoSession, createTestApp } from "./helpers.js";
import { redactUrlForLog } from "../src/app.js";

describe("security primitives", () => {
  it("encrypts tokens with AES-256-GCM and detects tampering", () => {
    const plain = "ya29.super-secret-access-token";
    const first = encryptSecret(plain);
    const second = encryptSecret(plain);
    expect(first).not.toBe(second);
    expect(first).not.toContain(plain);
    expect(first.startsWith("v1.")).toBe(true);
    expect(decryptSecret(first)).toBe(plain);
    expect(decryptSecret(second)).toBe(plain);

    const parts = first.split(".");
    const data = parts[3] ?? "";
    const flipped = (data.charAt(0) === "A" ? "B" : "A") + data.slice(1);
    const tampered = [parts[0], parts[1], parts[2], flipped].join(".");
    expect(() => decryptSecret(tampered)).toThrow();
    const tag = parts[2] ?? "";
    const flippedTag = (tag.charAt(0) === "A" ? "B" : "A") + tag.slice(1);
    const badTag = [parts[0], parts[1], flippedTag, parts[3]].join(".");
    expect(() => decryptSecret(badTag)).toThrow();
    expect(() => decryptSecret("not-a-valid-payload")).toThrow();
  });

  it("sanitizes OAuth post-login redirect paths", () => {
    expect(sanitizeNextPath("/editor?draft=1")).toBe("/editor?draft=1");
    expect(sanitizeNextPath("/")).toBe("/");
    expect(sanitizeNextPath("//evil.example")).toBe("/");
    expect(sanitizeNextPath("https://evil.example")).toBe("/");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/");
    expect(sanitizeNextPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeNextPath("/ok\nInjected")).toBe("/");
    expect(sanitizeNextPath(undefined)).toBe("/");
    expect(sanitizeNextPath("x".repeat(600))).toBe("/");
  });

  it("redacts sensitive OAuth query parameters from logged request URLs", () => {
    expect(redactUrlForLog("/api/forms?sort=newest")).toBe("/api/forms?sort=newest");
    const redacted = redactUrlForLog("/api/auth/google/callback?code=secret-code&state=secret-state&scope=openid");
    expect(redacted).not.toContain("secret-code");
    expect(redacted).not.toContain("secret-state");
    expect(redacted).toContain("scope=openid");
  });

  it("validates AI output strictly and tolerates fenced JSON", () => {
    const valid = {
      title: "Test form",
      description: "Desc",
      questions: [{ text: "Name", type: "SHORT_ANSWER", required: true, options: [] }],
    };
    const fenced = "```json\n" + JSON.stringify(valid) + "\n```";
    const parsed = parseAndValidateAiOutput(fenced);
    expect(parsed.ok).toBe(true);

    const withScaleDefault = parseAndValidateAiOutput(
      JSON.stringify({
        title: "Scale",
        description: "",
        questions: [{ text: "Rate", type: "LINEAR_SCALE", required: true, options: [] }],
      }),
    );
    expect(withScaleDefault.ok).toBe(true);
    if (withScaleDefault.ok) {
      expect(withScaleDefault.form.questions[0]?.scale).toEqual({ min: 1, max: 5 });
    }

    const invalidChoice = parseAndValidateAiOutput(
      JSON.stringify({
        title: "Bad",
        description: "",
        questions: [{ text: "Pick", type: "MULTIPLE_CHOICE", required: true, options: ["one"] }],
      }),
    );
    expect(invalidChoice.ok).toBe(false);

    expect(parseAndValidateAiOutput("not json at all").ok).toBe(false);
    expect(parseAndValidateAiOutput("[]").ok).toBe(false);
    expect(parseAndValidateAiOutput(JSON.stringify({ ...valid, extra: true })).ok).toBe(false);
  });
});

describe("security integration", () => {
  let app: Express;

  beforeAll(async () => {
    app = await createTestApp();
  });

  it("rejects mutating requests from disallowed origins even with a valid CSRF token", async () => {
    const csrfResponse = await request(app).get("/api/auth/csrf").expect(200);
    const csrf = csrfResponse.body.csrfToken as string;
    const setCookie = csrfResponse.headers["set-cookie"] as unknown as string[];
    const cookiePair = (setCookie.find((cookie) => cookie.startsWith("csrf_token=")) ?? "").split(";")[0] ?? "";

    const evil = await request(app)
      .post("/api/auth/demo-login")
      .set("Origin", "http://evil.example")
      .set("Cookie", cookiePair)
      .set("x-csrf-token", csrf)
      .send({})
      .expect(403);
    expect(evil.body.error.code).toBe("ORIGIN_NOT_ALLOWED");

    const allowed = await request(app)
      .post("/api/auth/demo-login")
      .set("Origin", "http://localhost:5173")
      .set("Cookie", cookiePair)
      .set("x-csrf-token", csrf)
      .send({})
      .expect(200);
    expect(allowed.body.user.email).toBe("demo@local.test");
  });

  it("stores only hashed session tokens and deletes sessions on logout", async () => {
    const agent = request.agent(app);
    const csrfResponse = await agent.get("/api/auth/csrf").expect(200);
    const csrf = csrfResponse.body.csrfToken as string;
    const login = await agent.post("/api/auth/demo-login").set("x-csrf-token", csrf).expect(200);
    const cookies = login.headers["set-cookie"] as unknown as string[];
    const sessionCookie = cookies.find((cookie) => cookie.startsWith("gfa_session=")) ?? "";
    const rawToken = decodeURIComponent(sessionCookie.split(";")[0]?.split("=")[1] ?? "");
    expect(rawToken.length).toBeGreaterThan(20);

    const db = await getDb();
    const rows = await db.query<{ token_hash: string }>("SELECT token_hash FROM sessions");
    expect(rows.rows.some((row) => row.token_hash === rawToken)).toBe(false);
    expect(rows.rows.some((row) => row.token_hash === hashSessionToken(rawToken))).toBe(true);

    // Missing CSRF header on authenticated mutations is rejected.
    const missingHeader = await agent.post("/api/forms").send({ form: {} });
    expect(missingHeader.status).toBe(403);
    expect(missingHeader.body.error.code).toBe("CSRF_INVALID");

    await agent.post("/api/auth/logout").set("x-csrf-token", csrf).expect(200);
    const after = await db.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM sessions WHERE token_hash = $1",
      [hashSessionToken(rawToken)],
    );
    expect(Number(after.rows[0]?.count ?? 0)).toBe(0);
    expect(login.body.user.email).toBe("demo@local.test");
  });

  it("handles OAuth start and state validation safely when Google OAuth is not configured", async () => {
    const start = await request(app).get("/api/auth/google").expect(302);
    expect(start.headers.location).toBe("http://localhost:5173/login?error=google_not_configured");

    const denied = await request(app).get("/api/auth/google/callback?error=access_denied").expect(302);
    expect(denied.headers.location).toBe("http://localhost:5173/login?error=google_denied");

    const badState = await request(app)
      .get("/api/auth/google/callback?code=abc&state=wrong-state")
      .set("Cookie", "gfa_oauth_state=expected-state")
      .expect(302);
    expect(badState.headers.location).toBe("http://localhost:5173/login?error=oauth_state");

    const missingStateCookie = await request(app)
      .get("/api/auth/google/callback?code=abc&state=some-state")
      .expect(302);
    expect(missingStateCookie.headers.location).toBe("http://localhost:5173/login?error=oauth_state");
  });

  it("returns structured errors for unknown routes, malformed JSON and oversized payloads", async () => {
    const unknown = await request(app).get("/api/does-not-exist").expect(404);
    expect(unknown.body.error.code).toBe("NOT_FOUND");

    const session = await createDemoSession(app);
    const malformed = await session.agent
      .post("/api/forms")
      .set("x-csrf-token", session.csrf)
      .set("Content-Type", "application/json")
      .send("{not valid json")
      .expect(400);
    expect(malformed.body.error.code).toBe("INVALID_JSON");

    const huge = await session.agent
      .post("/api/ai/generate")
      .set("x-csrf-token", session.csrf)
      .send({ prompt: "a".repeat(300 * 1024) })
      .expect(413);
    expect(huge.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("does not expose stack traces or internal error details in production-style responses", async () => {
    const session = await createDemoSession(app);
    const response = await session.agent
      .post("/api/forms")
      .set("x-csrf-token", session.csrf)
      .send({ form: { title: "X", description: "", questions: [] } })
      .expect(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(response.body)).not.toContain("stack");
    expect(response.body.error.requestId).toBeTruthy();
  });
});

import request from "supertest";
import type { Express } from "express";
import type { User } from "@gfa/shared";
import { createApp } from "../src/app.js";
import { resetDatabase } from "../src/db/bootstrap.js";

export async function createTestApp(): Promise<Express> {
  const app = await createApp();
  await resetDatabase();
  return app;
}

export interface DemoSession {
  agent: ReturnType<typeof request.agent>;
  csrf: string;
  user: User;
}

export async function createDemoSession(app: Express): Promise<DemoSession> {
  const agent = request.agent(app);
  const csrfResponse = await agent.get("/api/auth/csrf").expect(200);
  const csrf = csrfResponse.body.csrfToken as string;
  expectCsrf(csrf);
  const loginResponse = await agent.post("/api/auth/demo-login").set("x-csrf-token", csrf);
  if (loginResponse.status !== 200) {
    throw new Error(`Demo login failed with status ${loginResponse.status}: ${JSON.stringify(loginResponse.body)}`);
  }
  return { agent, csrf, user: loginResponse.body.user as User };
}

export interface DirectSession {
  user: User;
  userId: string;
  cookie: string;
  csrf: string;
  sessionToken: string;
}

/** Creates a second authenticated user directly (no second demo account exists). */
export async function createExtraUserSession(app: Express): Promise<DirectSession> {
  const { createUser } = await import("../src/repositories/user.repo.js");
  const { createSession } = await import("../src/repositories/session.repo.js");
  const { randomToken, hashSessionToken } = await import("../src/utils/crypto.js");
  const userRow = await createUser({
    googleId: "google-extra-user",
    name: "Extra User",
    email: "extra@example.test",
    profileImage: null,
  });
  const sessionToken = randomToken(32);
  await createSession(hashSessionToken(sessionToken), userRow.id, new Date(Date.now() + 60 * 60 * 1000));
  const csrfResponse = await request(app).get("/api/auth/csrf").expect(200);
  const csrf = csrfResponse.body.csrfToken as string;
  expectCsrf(csrf);
  return {
    user: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      profileImage: userRow.profile_image,
      createdAt: new Date(userRow.created_at).toISOString(),
      updatedAt: new Date(userRow.updated_at).toISOString(),
    },
    userId: userRow.id,
    cookie: `gfa_session=${sessionToken}; csrf_token=${csrf}`,
    csrf,
    sessionToken,
  };
}

function expectCsrf(token: string): void {
  if (!token || token.length < 32) throw new Error("CSRF token was not issued");
}

export const STUDENT_PROMPT =
  "Create a student feedback form for college students with student name, department, year, 10 teaching-quality questions rated on a 5-point scale, and a paragraph suggestion question. Make important questions required.";

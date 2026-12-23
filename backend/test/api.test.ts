import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import {
  createDemoSession,
  createExtraUserSession,
  createTestApp,
  STUDENT_PROMPT,
  type DemoSession,
  type DirectSession,
} from "./helpers.js";

const MINIMAL_FORM = {
  title: "Minimal draft",
  description: "Draft description",
  questions: [{ text: "Your name?", type: "SHORT_ANSWER", required: true, options: [] }],
};

describe("API integration", () => {
  let app: Express;
  let demo: DemoSession;
  let extra: DirectSession;

  beforeAll(async () => {
    app = await createTestApp();
    demo = await createDemoSession(app);
    extra = await createExtraUserSession(app);
  });

  it("reports health and auth/integration configuration", async () => {
    const health = await request(app).get("/api/health").expect(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.database).toBe("up");
    expect(health.body.googleIntegrationMode).toBe("mock");
    expect(health.body.aiProvider).toBe("mock");

    const config = await request(app).get("/api/auth/config").expect(200);
    expect(config.body).toMatchObject({
      googleEnabled: false,
      demoEnabled: true,
      demoAuthEnabled: true,
      integrationMode: "mock",
    });
  });

  it("enforces authentication on protected endpoints", async () => {
    const forms = await request(app).get("/api/forms").expect(401);
    expect(forms.body.error.code).toBe("AUTH_REQUIRED");
    await request(app).get("/api/history").expect(401);
    const me = await request(app).get("/api/auth/me").expect(200);
    expect(me.body.user).toBeNull();
  });

  it("issues CSRF cookies and rejects mutations without a matching token", async () => {
    const csrfResponse = await request(app).get("/api/auth/csrf").expect(200);
    const csrfToken = csrfResponse.body.csrfToken as string;
    expect(csrfToken.length).toBeGreaterThanOrEqual(32);
    const setCookie = csrfResponse.headers["set-cookie"] as unknown as string[];
    const csrfCookie = setCookie.find((cookie) => cookie.startsWith("csrf_token="));
    expect(csrfCookie).toBeTruthy();
    const cookiePair = (csrfCookie ?? "").split(";")[0] ?? "";

    // No header at all
    const missing = await request(app)
      .post("/api/auth/demo-login")
      .set("Cookie", cookiePair)
      .send({})
      .expect(403);
    expect(missing.body.error.code).toBe("CSRF_INVALID");

    // Cookie present but header mismatched
    const mismatch = await request(app)
      .post("/api/auth/demo-login")
      .set("Cookie", cookiePair)
      .set("x-csrf-token", "A".repeat(43))
      .send({})
      .expect(403);
    expect(mismatch.body.error.code).toBe("CSRF_INVALID");

    // Valid double-submit token succeeds and sets an HttpOnly session cookie.
    const login = await request(app)
      .post("/api/auth/demo-login")
      .set("Cookie", cookiePair)
      .set("x-csrf-token", csrfToken)
      .send({})
      .expect(200);
    expect(login.body.user).toMatchObject({ name: "Demo User", email: "demo@local.test" });
    const loginCookies = login.headers["set-cookie"] as unknown as string[];
    const sessionCookie = loginCookies.find((cookie) => cookie.startsWith("gfa_session="));
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Lax/i);
    expect(sessionCookie).not.toContain(login.body.user.id);
  });

  it("authenticates the demo session and returns the current user", async () => {
    const me = await demo.agent.get("/api/auth/me").expect(200);
    expect(me.body.user).toMatchObject({ id: demo.user.id, email: "demo@local.test" });
    expect(me.body.user).not.toHaveProperty("google_id");
    expect(me.body.user).not.toHaveProperty("token_hash");
  });

  it("generates a student feedback form and records generation history", async () => {
    const response = await demo.agent
      .post("/api/ai/generate")
      .set("x-csrf-token", demo.csrf)
      .send({ prompt: STUDENT_PROMPT })
      .expect(200);
    expect(response.body.provider).toBe("mock");
    expect(response.body.model).toContain("local-template-engine");
    expect(response.body.generationId).toMatch(/^[0-9a-f-]{36}$/);
    const form = response.body.form;
    expect(form.title).toBe("Student Feedback Form");
    expect(form.questions).toHaveLength(14);
    expect(form.questions.filter((question: { type: string }) => question.type === "LINEAR_SCALE")).toHaveLength(10);
    expect(form.questions.filter((question: { required: boolean }) => question.required)).toHaveLength(13);

    const history = await demo.agent.get("/api/history").expect(200);
    expect(history.body.history).toHaveLength(1);
    expect(history.body.history[0].id).toBe(response.body.generationId);
    expect(history.body.history[0].prompt).toBe(STUDENT_PROMPT);
    expect(history.body.history[0].generatedFormData.questions).toHaveLength(14);

    const item = await demo.agent.get(`/api/history/${response.body.generationId}`).expect(200);
    expect(item.body.item.generatedFormData.title).toBe("Student Feedback Form");

    // History is private to its owner.
    await request(app).get(`/api/history/${response.body.generationId}`).set("Cookie", extra.cookie).expect(404);
    const extraHistory = await request(app).get("/api/history").set("Cookie", extra.cookie).expect(200);
    expect(extraHistory.body.history).toEqual([]);
  });

  it("validates AI generation input", async () => {
    const short = await demo.agent.post("/api/ai/generate").set("x-csrf-token", demo.csrf).send({ prompt: "hi" }).expect(400);
    expect(short.body.error.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(short.body.error.details)).toBe(true);

    const longPrompt = "a".repeat(4001);
    await demo.agent.post("/api/ai/generate").set("x-csrf-token", demo.csrf).send({ prompt: longPrompt }).expect(400);
    await demo.agent.post("/api/ai/generate").set("x-csrf-token", demo.csrf).send({}).expect(400);
    await demo.agent
      .post("/api/ai/generate")
      .set("x-csrf-token", demo.csrf)
      .send({ prompt: STUDENT_PROMPT, options: { questionCount: 999 } })
      .expect(400);
    await demo.agent
      .post("/api/ai/generate")
      .set("x-csrf-token", demo.csrf)
      .send({ prompt: STUDENT_PROMPT, unknownField: true })
      .expect(400);
  });

  it("supports draft form CRUD with validation and search", async () => {
    const created = await demo.agent
      .post("/api/forms")
      .set("x-csrf-token", demo.csrf)
      .send({ form: MINIMAL_FORM })
      .expect(201);
    const formId = created.body.form.id as string;
    expect(created.body.form).toMatchObject({
      title: "Minimal draft",
      status: "draft",
      questionCount: 1,
      googleFormId: null,
      googleFormUrl: null,
    });
    expect(created.body.form.questions).toHaveLength(1);
    expect(created.body.form.questions[0]).toMatchObject({
      questionText: "Your name?",
      questionType: "SHORT_ANSWER",
      required: true,
      orderIndex: 0,
    });

    const list = await demo.agent.get("/api/forms").expect(200);
    expect(list.body.forms.some((form: { id: string }) => form.id === formId)).toBe(true);
    const searched = await demo.agent.get("/api/forms?search=Minimal").expect(200);
    expect(searched.body.forms.map((form: { id: string }) => form.id)).toContain(formId);
    const noMatch = await demo.agent.get("/api/forms?search=doesnotexist").expect(200);
    expect(noMatch.body.forms).toEqual([]);
    await demo.agent.get("/api/forms?sort=invalid").expect(400);

    const detail = await demo.agent.get(`/api/forms/${formId}`).expect(200);
    expect(detail.body.form.title).toBe("Minimal draft");

    const updated = await demo.agent
      .patch(`/api/forms/${formId}`)
      .set("x-csrf-token", demo.csrf)
      .send({
        title: "Updated draft",
        questions: [
          { text: "Pick one", type: "MULTIPLE_CHOICE", required: true, options: ["A", "B"] },
          { text: "Rate us", type: "LINEAR_SCALE", required: false, options: [] },
        ],
      })
      .expect(200);
    expect(updated.body.form.title).toBe("Updated draft");
    expect(updated.body.form.questionCount).toBe(2);
    expect(updated.body.form.questions[1].scale).toEqual({ min: 1, max: 5 });

    // Validation errors
    await demo.agent.patch(`/api/forms/${formId}`).set("x-csrf-token", demo.csrf).send({}).expect(400);
    await demo.agent
      .patch(`/api/forms/${formId}`)
      .set("x-csrf-token", demo.csrf)
      .send({ questions: [{ text: "Bad choice", type: "MULTIPLE_CHOICE", required: true, options: ["Only one"] }] })
      .expect(400);
    await demo.agent.post("/api/forms").set("x-csrf-token", demo.csrf).send({ form: MINIMAL_FORM, extra: 1 }).expect(400);
    await demo.agent.get("/api/forms/not-a-uuid").expect(400);

    const removed = await demo.agent.delete(`/api/forms/${formId}`).set("x-csrf-token", demo.csrf);
    expect(removed.status).toBe(204);
    await demo.agent.get(`/api/forms/${formId}`).expect(404);
    await demo.agent.delete(`/api/forms/${formId}`).set("x-csrf-token", demo.csrf).expect(404);
  });

  it("prevents one user from reading, updating or deleting another user's forms", async () => {
    const created = await demo.agent
      .post("/api/forms")
      .set("x-csrf-token", demo.csrf)
      .send({ form: { ...MINIMAL_FORM, title: "Private form" } })
      .expect(201);
    const formId = created.body.form.id as string;

    await request(app).get(`/api/forms/${formId}`).set("Cookie", extra.cookie).expect(404);
    await request(app)
      .patch(`/api/forms/${formId}`)
      .set("Cookie", extra.cookie)
      .set("x-csrf-token", extra.csrf)
      .send({ title: "Hijacked" })
      .expect(404);
    await request(app)
      .delete(`/api/forms/${formId}`)
      .set("Cookie", extra.cookie)
      .set("x-csrf-token", extra.csrf)
      .expect(404);

    const extraList = await request(app).get("/api/forms").set("Cookie", extra.cookie).expect(200);
    expect(extraList.body.forms.some((form: { id: string }) => form.id === formId)).toBe(false);

    // Still intact for the owner.
    const ownerDetail = await demo.agent.get(`/api/forms/${formId}`).expect(200);
    expect(ownerDetail.body.form.title).toBe("Private form");
  });

  it("creates a mock Google Form, stores it and serves a public preview page", async () => {
    const generated = await demo.agent
      .post("/api/ai/generate")
      .set("x-csrf-token", demo.csrf)
      .send({ prompt: STUDENT_PROMPT })
      .expect(200);
    const form = generated.body.form;
    const generationId = generated.body.generationId as string;

    const created = await demo.agent
      .post("/api/forms/create-google")
      .set("x-csrf-token", demo.csrf)
      .send({ form, generationId })
      .expect(201);
    const saved = created.body.form;
    expect(saved.status).toBe("created");
    expect(saved.googleFormId).toMatch(/^mockform-[0-9a-f-]{36}$/);
    expect(saved.googleFormUrl).toContain(`/api/mock-google/forms/${saved.googleFormId}/viewform`);
    expect(created.body.googleFormUrl).toBe(saved.googleFormUrl);
    expect(saved.questions).toHaveLength(14);
    expect(saved.questions.filter((question: { required: boolean }) => question.required)).toHaveLength(13);
    expect(saved.questions[0].section).toBe("Student Details");
    expect(saved.questions[3].questionType).toBe("LINEAR_SCALE");

    // Persisted and visible in the dashboard list
    const list = await demo.agent.get("/api/forms").expect(200);
    const listed = list.body.forms.find((item: { id: string }) => item.id === saved.id);
    expect(listed).toMatchObject({ status: "created", googleFormId: saved.googleFormId, questionCount: 14 });

    // Preview page is public (no auth cookie), escaped and structured.
    const previewPath = new URL(saved.googleFormUrl).pathname;
    const viewer = await request(app).get(previewPath).expect(200);
    expect(viewer.headers["content-type"]).toContain("text/html");
    expect(viewer.headers["content-security-policy"]).toContain("script-src 'unsafe-inline'");
    expect(viewer.headers["x-robots-tag"]).toContain("noindex");
    const html = viewer.text;
    expect(html).toContain("Student Feedback Form");
    expect(html).toContain("Demo preview");
    expect(html).toContain("Student Details");
    expect(html).toContain("Teaching &amp; Learning");
    expect(html).toContain("Suggestions");
    expect(html).toContain("The teacher explains concepts clearly.");
    expect(html).toContain("<form id=\"mock-google-form\"");
    expect(html).not.toContain("novalidate");
    expect((html.match(/<span class="req" aria-hidden="true">\*<\/span>/g) ?? []).length).toBe(13);
    expect((html.match(/aria-required="true"/g) ?? []).length).toBeGreaterThanOrEqual(13);
    expect((html.match(/data-question-type="LINEAR_SCALE"/g) ?? []).length).toBe(10);

    // Unknown previews return a friendly 404 page.
    const missing = await request(app)
      .get("/api/mock-google/forms/mockform-00000000-0000-0000-0000-000000000000/viewform")
      .expect(404);
    expect(missing.text).toContain("Form not found");
    await request(app).get("/api/mock-google/forms/not-a-form/viewform").expect(404);

    // Deleting the form removes the preview.
    await demo.agent.delete(`/api/forms/${saved.id}`).set("x-csrf-token", demo.csrf).expect(204);
    await request(app).get(previewPath).expect(404);
  });

  it("publishes a saved draft in place instead of creating a duplicate", async () => {
    const generated = await demo.agent
      .post("/api/ai/generate")
      .set("x-csrf-token", demo.csrf)
      .send({ prompt: STUDENT_PROMPT })
      .expect(200);
    const draftResponse = await demo.agent
      .post("/api/forms")
      .set("x-csrf-token", demo.csrf)
      .send({ form: generated.body.form })
      .expect(201);
    const draftId = draftResponse.body.form.id as string;
    const before = await demo.agent.get("/api/forms").expect(200);

    const revised = { ...generated.body.form, title: "Revised Feedback Form" };
    const published = await demo.agent
      .post("/api/forms/create-google")
      .set("x-csrf-token", demo.csrf)
      .send({ form: revised, formId: draftId })
      .expect(201);

    expect(published.body.form.id).toBe(draftId);
    expect(published.body.form).toMatchObject({ title: "Revised Feedback Form", status: "created" });
    expect(published.body.form.googleFormId).toMatch(/^mockform-/);
    expect(published.body.form.googleFormUrl).toBe(published.body.googleFormUrl);
    expect(published.body.form.questions).toHaveLength(14);

    // The saved row was updated in place: no duplicate draft remains.
    const after = await demo.agent.get("/api/forms").expect(200);
    expect(after.body.forms).toHaveLength(before.body.forms.length);
    expect(after.body.forms.filter((item: { title: string }) => item.title === "Revised Feedback Form")).toHaveLength(1);
    const viewer = await request(app).get(new URL(published.body.googleFormUrl).pathname).expect(200);
    expect(viewer.text).toContain("Revised Feedback Form");

    // Republishing the same record replaces the link again without adding rows.
    const republished = await demo.agent
      .post("/api/forms/create-google")
      .set("x-csrf-token", demo.csrf)
      .send({ form: revised, formId: draftId })
      .expect(201);
    expect(republished.body.form.id).toBe(draftId);
    expect(republished.body.form.googleFormId).not.toBe(published.body.form.googleFormId);
    const afterRepublish = await demo.agent.get("/api/forms").expect(200);
    expect(afterRepublish.body.forms).toHaveLength(before.body.forms.length);
    const staleViewer = await request(app).get(new URL(published.body.googleFormUrl).pathname).expect(404);
    expect(staleViewer.text).toContain("Form not found");

    // Another user cannot publish (or overwrite) someone else's form id.
    const extraBefore = await request(app).get("/api/forms").set("Cookie", extra.cookie).expect(200);
    const hijack = await request(app)
      .post("/api/forms/create-google")
      .set("Cookie", extra.cookie)
      .set("x-csrf-token", extra.csrf)
      .send({ form: MINIMAL_FORM, formId: draftId })
      .expect(404);
    expect(hijack.body.error.code).toBe("NOT_FOUND");
    const extraAfter = await request(app).get("/api/forms").set("Cookie", extra.cookie).expect(200);
    expect(extraAfter.body.forms).toHaveLength(extraBefore.body.forms.length);
  });

  it("validates create-google requests and generation ownership", async () => {
    const generation = await demo.agent
      .post("/api/ai/generate")
      .set("x-csrf-token", demo.csrf)
      .send({ prompt: STUDENT_PROMPT })
      .expect(200);

    // Another user cannot reference someone else's generation.
    const stolen = await request(app)
      .post("/api/forms/create-google")
      .set("Cookie", extra.cookie)
      .set("x-csrf-token", extra.csrf)
      .send({ form: generation.body.form, generationId: generation.body.generationId })
      .expect(400);
    expect(stolen.body.error.code).toBe("INVALID_GENERATION");

    // Invalid form definitions are rejected before reaching Google.
    const invalid = await demo.agent
      .post("/api/forms/create-google")
      .set("x-csrf-token", demo.csrf)
      .send({
        form: {
          title: "Bad form",
          description: "",
          questions: [{ text: "Choose", type: "DROPDOWN", required: true, options: ["Only"] }],
        },
      })
      .expect(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");

    // A different user can still create their own form without a generation id.
    const created = await request(app)
      .post("/api/forms/create-google")
      .set("Cookie", extra.cookie)
      .set("x-csrf-token", extra.csrf)
      .send({
        form: {
          title: "Extra user's form",
          description: "",
          questions: [{ text: "Feedback", type: "PARAGRAPH", required: false, options: [] }],
        },
      })
      .expect(201);
    expect(created.body.form.status).toBe("created");

    // The owner of a form is the only one who can read it via the API.
    const ownerView = await request(app)
      .get(`/api/forms/${created.body.form.id}`)
      .set("Cookie", extra.cookie)
      .expect(200);
    expect(ownerView.body.form.title).toBe("Extra user's form");
    await demo.agent.get(`/api/forms/${created.body.form.id}`).expect(404);
  });

  it("logs out by deleting the server-side session and clearing the cookie", async () => {
    const fresh = await createDemoSession(app);
    const logout = await fresh.agent.post("/api/auth/logout").set("x-csrf-token", fresh.csrf).expect(200);
    expect(logout.body).toEqual({ success: true });
    const me = await fresh.agent.get("/api/auth/me").expect(200);
    expect(me.body.user).toBeNull();
    const afterLogout = await fresh.agent
      .post("/api/forms")
      .set("x-csrf-token", fresh.csrf)
      .send({ form: MINIMAL_FORM })
      .expect(401);
    expect(afterLogout.body.error.code).toBe("AUTH_REQUIRED");
  });
});

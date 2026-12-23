import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import type { AuthConfig, FormDefinition, SavedForm, SavedFormDetail, User } from "@gfa/shared";
import { App } from "../App";
import { AuthProvider } from "../contexts/AuthContext";
import { DraftProvider } from "../contexts/DraftContext";
import { ToastProvider } from "../contexts/ToastContext";
import type { EditorDraft } from "../lib/draft";

/** Renders the full app (router + providers) at the given route for integration tests. */
export function renderApp(initialEntries: string[] = ["/"]) {
  return render(
    <MemoryRouter initialEntries={initialEntries} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthProvider>
          <DraftProvider>
            <App />
          </DraftProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

export const CSRF_TOKEN = "test-csrf-token-0123456789abcdefghijklmnopqrstuvwxyz";

export const DEMO_USER: User = {
  id: "u1",
  name: "Demo User",
  email: "demo@local.test",
  profileImage: null,
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-01-01T10:00:00.000Z",
};

export interface MockRequest {
  url: string;
  method: string;
  body: unknown;
  headers: Record<string, string>;
  signal?: AbortSignal | null;
}

export type MockHandler = (request: MockRequest) => Response | Promise<Response | undefined> | undefined;

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function apiError(status: number, code: string, message: string, details?: unknown): Response {
  return jsonResponse({ error: { code, message, ...(details !== undefined ? { details } : {}), requestId: "test-request" } }, status);
}

function normalizeHeaders(headers: HeadersInit | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers) return result;
  new Headers(headers).forEach((value, key) => {
    result[key.toLowerCase()] = value;
  });
  return result;
}

export function installFetchMock(handler: MockHandler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const response = await handler({
      url,
      method,
      body,
      headers: normalizeHeaders(init?.headers),
      signal: init?.signal,
    });
    if (!response) throw new Error(`Unhandled fetch in test: ${method} ${url}`);
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export interface MockApiOptions {
  user?: User | null;
  config?: Partial<AuthConfig>;
  overrides?: MockHandler;
}

export function createMockApi(options: MockApiOptions = {}) {
  const user = options.user === undefined ? DEMO_USER : options.user;
  const config: AuthConfig = {
    googleEnabled: false,
    demoEnabled: true,
    demoAuthEnabled: true,
    integrationMode: "mock",
    ...options.config,
  };
  const requests: MockRequest[] = [];
  const fetchMock = installFetchMock(async (request) => {
    requests.push(request);
    if (request.method === "GET" && request.url === "/api/auth/config") return jsonResponse(config);
    if (request.method === "GET" && request.url === "/api/auth/csrf") return jsonResponse({ csrfToken: CSRF_TOKEN });
    if (request.method === "GET" && request.url === "/api/auth/me") return jsonResponse({ user });
    if (options.overrides) {
      const response = await options.overrides(request);
      if (response) return response;
    }
    return apiError(404, "NOT_FOUND", `No mock handler for ${request.method} ${request.url}`);
  });
  return { requests, config, user: options.user === undefined ? DEMO_USER : options.user, fetchMock };
}

export function seedDraft(draft: EditorDraft, userId = DEMO_USER.id): void {
  window.localStorage.setItem(`gfa_editor_draft_v1:${userId}`, JSON.stringify(draft));
}

export function readStoredDraft(userId = DEMO_USER.id): EditorDraft | null {
  const raw = window.localStorage.getItem(`gfa_editor_draft_v1:${userId}`);
  return raw ? (JSON.parse(raw) as EditorDraft) : null;
}

export const SAMPLE_FORM: FormDefinition = {
  title: "Student Feedback Form",
  description: "Help us improve the course.",
  questions: [
    { text: "Student Name", type: "SHORT_ANSWER", required: true, options: [], section: "Student Details" },
    {
      text: "Department",
      type: "DROPDOWN",
      required: true,
      options: ["Computer Science", "Electronics", "Mechanical"],
      section: "Student Details",
    },
    {
      text: "The teacher explains concepts clearly.",
      type: "LINEAR_SCALE",
      required: true,
      options: [],
      section: "Teaching & Learning",
      scale: { min: 1, max: 5 },
    },
    { text: "Any suggestions?", type: "PARAGRAPH", required: false, options: [], section: "Suggestions" },
  ],
};

export const SEEDED_DRAFT: EditorDraft = {
  formId: null,
  generationId: null,
  title: "Seeded Survey",
  description: "A seeded working copy.",
  googleFormUrl: null,
  status: null,
  questions: [
    {
      clientId: "q1",
      text: "Your name",
      type: "SHORT_ANSWER",
      required: true,
      options: [],
      section: "Details",
      scale: { min: 1, max: 5 },
    },
    {
      clientId: "q2",
      text: "Rate the session",
      type: "LINEAR_SCALE",
      required: false,
      options: [],
      section: "Feedback",
      scale: { min: 1, max: 10, lowLabel: "Poor", highLabel: "Great" },
    },
    {
      clientId: "q3",
      text: "Pick a topic",
      type: "MULTIPLE_CHOICE",
      required: true,
      options: ["Alpha", "Beta"],
      section: "Feedback",
      scale: { min: 1, max: 5 },
    },
  ],
};

export function toSavedFormDetail(form: FormDefinition, overrides: Partial<SavedFormDetail> = {}): SavedFormDetail {
  const id = overrides.id ?? "11111111-1111-4111-8111-111111111111";
  const now = "2026-02-01T09:30:00.000Z";
  const status = overrides.status ?? "draft";
  return {
    id,
    title: form.title,
    description: form.description,
    googleFormId: overrides.googleFormId ?? null,
    googleFormUrl: overrides.googleFormUrl ?? null,
    status,
    questionCount: form.questions.length,
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    ...overrides,
    questions:
      overrides.questions ??
      form.questions.map((question, index) => ({
        id: `00000000-0000-4000-8000-0000000000${String(index + 10)}`,
        formId: id,
        questionText: question.text,
        questionType: question.type,
        required: question.required,
        options: question.options,
        orderIndex: index,
        section: question.section ?? null,
        scale: question.type === "LINEAR_SCALE" ? (question.scale ?? { min: 1, max: 5 }) : null,
      })),
  };
}

export function makeSavedForm(overrides: Partial<SavedForm> & { title: string }): SavedForm {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    description: "Description",
    googleFormId: null,
    googleFormUrl: null,
    status: "draft",
    questionCount: 5,
    createdAt: "2026-02-01T09:30:00.000Z",
    updatedAt: "2026-02-02T11:00:00.000Z",
    ...overrides,
  };
}

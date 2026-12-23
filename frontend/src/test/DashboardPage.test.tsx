import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SavedForm } from "@gfa/shared";
import {
  DEMO_USER,
  SEEDED_DRAFT,
  apiError,
  createMockApi,
  jsonResponse,
  makeSavedForm,
  readStoredDraft,
  renderApp,
  seedDraft,
} from "./test-utils";

const FORMS: SavedForm[] = [
  makeSavedForm({
    id: "f1",
    title: "Student Feedback Form",
    description: "Course and teaching feedback",
    status: "created",
    questionCount: 14,
    googleFormId: "mockform-1",
    googleFormUrl: "http://localhost:4000/api/mock-google/forms/mockform-1/viewform",
    updatedAt: "2026-02-03T10:00:00.000Z",
  }),
  makeSavedForm({
    id: "f2",
    title: "Science Quiz",
    description: "General knowledge quiz for school students",
    status: "draft",
    questionCount: 13,
    updatedAt: "2026-02-02T10:00:00.000Z",
  }),
];

const HISTORY = [
  { id: "h1", prompt: "Create a student feedback form", generatedFormData: { title: "Student Feedback Form", description: "", questions: [] }, createdAt: "2026-02-01T10:00:00.000Z" },
  { id: "h2", prompt: "Create a science quiz", generatedFormData: { title: "Science Quiz", description: "", questions: [] }, createdAt: "2026-02-01T09:00:00.000Z" },
  { id: "h3", prompt: "Create an event form", generatedFormData: { title: "Event Registration", description: "", questions: [] }, createdAt: "2026-02-01T08:00:00.000Z" },
];

function serveForms(request: { method: string; url: string }) {
  if (request.method === "GET" && request.url.startsWith("/api/forms")) {
    const url = new URL(request.url, "http://localhost");
    const search = url.searchParams.get("search")?.toLowerCase();
    const sort = url.searchParams.get("sort") ?? "newest";
    let result = FORMS.filter(
      (form) =>
        !search ||
        form.title.toLowerCase().includes(search) ||
        form.description.toLowerCase().includes(search),
    );
    if (sort === "oldest") result = [...result].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    if (sort === "title_asc") result = [...result].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "title_desc") result = [...result].sort((a, b) => b.title.localeCompare(a.title));
    return jsonResponse({ forms: result });
  }
  if (request.method === "GET" && request.url.startsWith("/api/history")) {
    return jsonResponse({ history: HISTORY });
  }
  return undefined;
}

describe("DashboardPage", () => {
  it("shows stats, the saved forms and the AI generation count", async () => {
    createMockApi({ overrides: serveForms });
    renderApp(["/"]);

    expect(await screen.findByRole("heading", { name: "Your forms" })).toBeInTheDocument();
    expect(await screen.findAllByText("Student Feedback Form")).not.toHaveLength(0);
    expect(screen.getAllByText("Science Quiz")).not.toHaveLength(0);
    expect(screen.getByText("Welcome back, Demo")).toBeInTheDocument();

    const statsGrid = screen.getByText("Forms").closest("div.grid") as HTMLElement;
    const formsCard = within(statsGrid).getByText("Forms").closest(".card") as HTMLElement;
    const publishedCard = within(statsGrid).getByText("Published").closest(".card") as HTMLElement;
    const draftsCard = within(statsGrid).getByText("Drafts").closest(".card") as HTMLElement;
    const historyCard = within(statsGrid).getByText("AI generations").closest(".card") as HTMLElement;

    await waitFor(() => {
      expect(within(formsCard).getByText("2")).toBeInTheDocument();
      expect(within(publishedCard).getByText("1")).toBeInTheDocument();
      expect(within(draftsCard).getByText("1")).toBeInTheDocument();
      expect(within(historyCard).getByText("3")).toBeInTheDocument();
    });

    // Published forms expose their link in the desktop table.
    const openLink = screen.getByRole("link", { name: "Open Student Feedback Form preview" });
    expect(openLink).toHaveAttribute("href", "http://localhost:4000/api/mock-google/forms/mockform-1/viewform");
    expect(openLink).toHaveAttribute("target", "_blank");
    // A draft that was never published has no open/copy controls.
    expect(screen.queryByRole("link", { name: /Open Science Quiz/ })).not.toBeInTheDocument();
  });

  it("searches on the server after a debounce and sorts by title", async () => {
    const mock = createMockApi({ overrides: serveForms });
    const user = userEvent.setup();
    renderApp(["/"]);

    await screen.findAllByText("Student Feedback Form");
    const search = screen.getByRole("searchbox", { name: "Search forms" });
    await user.type(search, "quiz");

    await waitFor(
      () => {
        expect(screen.queryByText("Student Feedback Form")).not.toBeInTheDocument();
      },
      { timeout: 2500 },
    );
    expect(screen.getAllByText("Science Quiz").length).toBeGreaterThan(0);
    expect(mock.requests.some((request) => request.url === "/api/forms?search=quiz&sort=newest")).toBe(true);

    const sort = screen.getByLabelText("Sort forms");
    await user.selectOptions(sort, "title_asc");
    await waitFor(() => {
      expect(mock.requests.some((request) => request.url === "/api/forms?search=quiz&sort=title_asc")).toBe(true);
    });

    // Clearing the search shows everything again.
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(await screen.findAllByText("Student Feedback Form")).not.toHaveLength(0);
  });

  it("shows a no-results state when a search matches nothing", async () => {
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "GET" && request.url.startsWith("/api/forms")) {
          const url = new URL(request.url, "http://localhost");
          const search = url.searchParams.get("search");
          return jsonResponse({ forms: search ? [] : FORMS });
        }
        if (request.method === "GET" && request.url.startsWith("/api/history")) {
          return jsonResponse({ history: HISTORY });
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderApp(["/"]);
    await screen.findAllByText("Student Feedback Form");

    await user.type(screen.getByRole("searchbox", { name: "Search forms" }), "zzzz");
    expect(await screen.findByText("No forms match “zzzz”", {}, { timeout: 2500 })).toBeInTheDocument();
    expect(mock.requests.some((request) => request.url === "/api/forms?search=zzzz&sort=newest")).toBe(true);
  });

  it("deletes a form after confirmation and updates the stats", async () => {
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "DELETE" && request.url === "/api/forms/f2") {
          return new Response(null, { status: 204 });
        }
        return serveForms(request);
      },
    });
    const user = userEvent.setup();
    renderApp(["/"]);

    await screen.findAllByText("Science Quiz");
    await user.click(screen.getAllByRole("button", { name: "Delete Science Quiz" })[0] as HTMLElement);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Delete this form?")).toBeInTheDocument();
    expect(within(dialog).getByText(/permanently removed from this app/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Delete form" }));

    await waitFor(() => {
      expect(screen.queryByText("Science Quiz")).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const deleteCall = mock.requests.find((request) => request.method === "DELETE");
    expect(deleteCall?.url).toBe("/api/forms/f2");
    expect(deleteCall?.headers["x-csrf-token"]).toBeTruthy();

    const formsCard = screen.getByText("Forms").closest(".card") as HTMLElement;
    const draftsCard = screen.getByText("Drafts").closest(".card") as HTMLElement;
    await waitFor(() => {
      expect(within(formsCard).getByText("1")).toBeInTheDocument();
      expect(within(draftsCard).getByText("0")).toBeInTheDocument();
    });
  });

  it("cancelling the delete dialog keeps the form", async () => {
    const mock = createMockApi({ overrides: serveForms });
    const user = userEvent.setup();
    renderApp(["/"]);

    await screen.findAllByText("Science Quiz");
    await user.click(screen.getAllByRole("button", { name: "Delete Science Quiz" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByText("Science Quiz").length).toBeGreaterThan(0);
    expect(mock.requests.some((request) => request.method === "DELETE")).toBe(false);
  });

  it("shows the empty state with a call to action when there are no forms", async () => {
    createMockApi({
      overrides: (request) => {
        if (request.method === "GET" && request.url.startsWith("/api/forms")) return jsonResponse({ forms: [] });
        if (request.method === "GET" && request.url.startsWith("/api/history")) return jsonResponse({ history: [] });
        return undefined;
      },
    });
    renderApp(["/"]);

    expect(await screen.findByText("Create your first form with AI")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Generate a form/i })).toBeInTheDocument();
  });

  it("recovers from a loading error using the retry button", async () => {
    let calls = 0;
    createMockApi({
      overrides: (request) => {
        if (request.method === "GET" && request.url.startsWith("/api/forms")) {
          calls += 1;
          if (calls === 1) return apiError(500, "INTERNAL_ERROR", "Something went wrong on our side.");
          return jsonResponse({ forms: FORMS });
        }
        if (request.method === "GET" && request.url.startsWith("/api/history")) return jsonResponse({ history: HISTORY });
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderApp(["/"]);

    expect(await screen.findByText("Couldn't load your forms.")).toBeInTheDocument();
    expect(screen.getByText(/Something went wrong on our side\./)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findAllByText("Student Feedback Form")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Couldn't load your forms.")).not.toBeInTheDocument();
  });

  it("signs out, clears the stored working draft and returns to login", async () => {
    createMockApi({
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/auth/logout") {
          return jsonResponse({ success: true });
        }
        return serveForms(request);
      },
    });
    seedDraft(SEEDED_DRAFT, DEMO_USER.id);
    window.sessionStorage.setItem("gfa_generator_prompt_v1", "A reused prompt");
    const user = userEvent.setup();
    renderApp(["/"]);

    await screen.findAllByText("Student Feedback Form");
    expect(readStoredDraft(DEMO_USER.id)).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("heading", { name: "Sign in to get started" })).toBeInTheDocument();
    expect(readStoredDraft(DEMO_USER.id)).toBeNull();
    expect(window.sessionStorage.getItem("gfa_generator_prompt_v1")).toBeNull();
  });

  it("keeps the working draft across a session expiry and restores it after signing back in", async () => {
    let expired = false;
    createMockApi({
      overrides: (request) => {
        if (request.method === "GET" && request.url.startsWith("/api/forms") && !expired) {
          expired = true;
          return apiError(401, "AUTH_REQUIRED", "Please sign in to continue.");
        }
        if (request.method === "POST" && request.url === "/api/auth/demo-login") {
          return jsonResponse({ user: DEMO_USER });
        }
        return serveForms(request);
      },
    });
    seedDraft(SEEDED_DRAFT, DEMO_USER.id);
    const user = userEvent.setup();
    renderApp(["/"]);

    // The 401 sends the user back to sign-in, but unsaved work is not thrown away.
    expect(await screen.findByRole("heading", { name: "Sign in to get started" })).toBeInTheDocument();
    expect(readStoredDraft(DEMO_USER.id)).not.toBeNull();

    await user.click(screen.getByRole("button", { name: /Continue with demo account/i }));
    expect(await screen.findByRole("heading", { name: "Your forms" })).toBeInTheDocument();
    expect(readStoredDraft(DEMO_USER.id)).not.toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  SAMPLE_FORM,
  SEEDED_DRAFT,
  apiError,
  createMockApi,
  jsonResponse,
  readStoredDraft,
  renderApp,
  seedDraft,
  toSavedFormDetail,
} from "./test-utils";
import { toFormDefinition } from "../lib/draft";

const SEEDED_PAYLOAD = toFormDefinition(SEEDED_DRAFT);

async function openSeededEditor(draft = SEEDED_DRAFT) {
  seedDraft(draft);
  renderApp(["/editor"]);
  expect(await screen.findByDisplayValue(draft.title)).toBeInTheDocument();
}

describe("EditorPage", () => {
  it("opens the stored working draft with a live preview and all question types", async () => {
    createMockApi();
    await openSeededEditor();

    expect(screen.getByLabelText("Question 1 text")).toHaveValue("Your name");
    expect(screen.getByLabelText("Question 2 text")).toHaveValue("Rate the session");
    expect(screen.getByLabelText("Question 3 text")).toHaveValue("Pick a topic");
    expect(screen.getByLabelText("Question 1 type")).toHaveValue("SHORT_ANSWER");
    expect(screen.getByLabelText("Question 2 type")).toHaveValue("LINEAR_SCALE");
    expect(screen.getByLabelText("Question 3 type")).toHaveValue("MULTIPLE_CHOICE");
    expect(screen.getByText("New draft")).toBeInTheDocument();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();

    const preview = screen.getByLabelText("Form preview");
    expect(within(preview).getByRole("heading", { name: "Seeded Survey" })).toBeInTheDocument();
    expect(within(preview).getByText("A seeded working copy.")).toBeInTheDocument();
    expect(within(preview).getByRole("heading", { name: /^Details/ })).toBeInTheDocument();
    expect(within(preview).getByRole("heading", { name: /^Feedback/ })).toBeInTheDocument();
    expect(within(preview).getByText("Rate the session")).toBeInTheDocument();
    expect(within(preview).getByText("Poor")).toBeInTheDocument();
    expect(within(preview).getByText("Great")).toBeInTheDocument();
    expect(within(preview).getByText("Alpha")).toBeInTheDocument();
    expect(within(preview).getAllByLabelText("required")).toHaveLength(2);
  });

  it("adds a checkbox question, edits its options, adds and removes options, and updates the preview", async () => {
    createMockApi();
    const user = userEvent.setup();
    await openSeededEditor();

    await user.click(screen.getByRole("button", { name: "Add question" }));
    const menu = await screen.findByRole("menu", { name: "Question types" });
    await user.click(within(menu).getByRole("menuitem", { name: /Checkboxes/ }));

    const question4 = await screen.findByLabelText("Question 4 text");
    expect(question4).toHaveFocus();

    await user.type(question4, "Which facilities do you use?");
    const option1 = screen.getByLabelText("Option 1 for question 4");
    const option2 = screen.getByLabelText("Option 2 for question 4");
    await user.clear(option1);
    await user.type(option1, "Library");
    await user.clear(option2);
    await user.type(option2, "Sports ground");

    const question4Card = question4.closest("div[id^='question-']") as HTMLElement;
    await user.click(within(question4Card).getByRole("button", { name: "Add option" }));
    const option3 = screen.getByLabelText("Option 3 for question 4");
    expect(option3).toHaveValue("Option 3");
    await user.clear(option3);
    await user.type(option3, "Hostel");

    const preview = screen.getByLabelText("Form preview");
    expect(within(preview).getByText("Which facilities do you use?")).toBeInTheDocument();
    expect(within(preview).getByText("Library")).toBeInTheDocument();
    expect(within(preview).getByText("Sports ground")).toBeInTheDocument();
    expect(within(preview).getByText("Hostel")).toBeInTheDocument();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    expect(within(question4Card).getByText("3 / 50 options")).toBeInTheDocument();

    await user.click(within(question4Card).getByRole("button", { name: "Remove option 3 from question 4" }));
    expect(screen.queryByText("Hostel")).not.toBeInTheDocument();
    expect(within(question4Card).getByText("2 / 50 options")).toBeInTheDocument();
  });

  it("reorders, duplicates, toggles required, deletes and changes question types", async () => {
    createMockApi();
    const user = userEvent.setup();
    await openSeededEditor();

    // Reorder using the accessible arrow buttons.
    expect(screen.getByRole("button", { name: "Move question 1 up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move question 3 down" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Drag to reorder question 2" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Move question 1 down" }));
    expect(screen.getByLabelText("Question 1 text")).toHaveValue("Rate the session");
    expect(screen.getByLabelText("Question 2 text")).toHaveValue("Your name");
    await user.click(screen.getByRole("button", { name: "Move question 2 up" }));
    expect(screen.getByLabelText("Question 1 text")).toHaveValue("Your name");

    // Duplicate inserts a copy right after the source and focuses it.
    await user.click(screen.getByRole("button", { name: "Duplicate question 3" }));
    expect(screen.getByLabelText("Question 4 text")).toHaveValue("Pick a topic");
    expect(screen.getByLabelText("Option 1 for question 4")).toHaveValue("Alpha");
    expect(screen.getByLabelText("Question 4 text")).toHaveFocus();

    // Required toggle updates both the switch and the preview asterisks.
    const requiredSwitch = screen.getByRole("switch", { name: "Question 2 required" });
    expect(requiredSwitch).toHaveAttribute("aria-checked", "false");
    await user.click(requiredSwitch);
    expect(requiredSwitch).toHaveAttribute("aria-checked", "true");
    const preview = screen.getByLabelText("Form preview");
    expect(within(preview).getAllByLabelText("required")).toHaveLength(4);

    // Deleting removes the duplicate.
    await user.click(screen.getByRole("button", { name: "Delete question 4" }));
    expect(screen.queryByLabelText("Question 4 text")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Delete question/ })).toHaveLength(3);

    // Changing the type provisions type-specific controls and preview.
    expect(within(preview).getByText("Short answer text")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Question 1 type"), "LINEAR_SCALE");
    expect(screen.getByLabelText("Question 1 type")).toHaveValue("LINEAR_SCALE");
    expect(within(preview).queryByText("Short answer text")).not.toBeInTheDocument();
    const question1Card = screen.getByLabelText("Question 1 type").closest("div[id^='question-']") as HTMLElement;
    await user.type(within(question1Card).getByLabelText(/^Low label/), "Needs work");
    await user.type(within(question1Card).getByLabelText(/^High label/), "Outstanding");
    expect(within(preview).getByText("Needs work")).toBeInTheDocument();
    expect(within(preview).getByText("Outstanding")).toBeInTheDocument();

    // Switching to a choice type seeds default options.
    await user.selectOptions(screen.getByLabelText("Question 1 type"), "MULTIPLE_CHOICE");
    expect(screen.getByLabelText("Option 1 for question 1")).toHaveValue("Option 1");
    expect(screen.getByLabelText("Option 2 for question 1")).toHaveValue("Option 2");
  });

  it("validates before saving, shows field errors, then creates a draft once fixed", async () => {
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/forms") {
          return jsonResponse({
            form: toSavedFormDetail(SAMPLE_FORM, { id: "created-form-id", title: "Updated Survey", status: "draft" }),
          });
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    await openSeededEditor();

    const titleInput = screen.getByDisplayValue("Seeded Survey");
    await user.clear(titleInput);
    await user.clear(screen.getByLabelText("Question 1 text"));
    const option2 = screen.getByLabelText("Option 2 for question 3");
    await user.clear(option2);
    await user.type(option2, "alpha");

    await user.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByText("Please fix 3 issues before saving or publishing")).toBeInTheDocument();
    expect(screen.getByText("Form title is required")).toBeInTheDocument();
    expect(screen.getByText("Question text is required")).toBeInTheDocument();
    expect(screen.getByText("Duplicate option")).toBeInTheDocument();
    expect(titleInput).toHaveAttribute("aria-invalid", "true");
    expect(titleInput.closest("[data-editor-error='true']")).not.toBeNull();
    const summary = screen.getByText("Please fix 3 issues before saving or publishing").closest("[role='alert']") as HTMLElement;
    expect(summary.textContent).toContain("Form title — Form title is required");
    expect(summary.textContent).toContain("Question 1 (question text) — Question text is required");
    expect(summary.textContent).toContain("Question 3 (option 2) — Duplicate option");
    expect(mock.requests.some((request) => request.method === "POST")).toBe(false);

    // Fix the issues and save.
    await user.type(titleInput, "Updated Survey");
    await user.type(screen.getByLabelText("Question 1 text"), "Your full name");
    await user.clear(screen.getByLabelText("Option 2 for question 3"));
    await user.type(screen.getByLabelText("Option 2 for question 3"), "Beta");

    await user.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByText("Draft saved. You can find it on your dashboard.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Save changes" })).toBeInTheDocument();
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(screen.getByText("Draft saved")).toBeInTheDocument();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    expect(screen.queryByText(/Please fix \d+ issues/)).not.toBeInTheDocument();

    const post = mock.requests.find((request) => request.method === "POST" && request.url === "/api/forms");
    const expected = toFormDefinition({
      ...SEEDED_DRAFT,
      title: "Updated Survey",
      questions: [
        { ...SEEDED_DRAFT.questions[0]!, text: "Your full name" },
        SEEDED_DRAFT.questions[1]!,
        { ...SEEDED_DRAFT.questions[2]!, options: ["Alpha", "Beta"] },
      ],
    });
    expect(post?.body).toEqual({ form: expected });
    expect(post?.headers["x-csrf-token"]).toBeTruthy();
  });

  it("publishes to the demo Google preview, shows the success dialog and keeps the published state", async () => {
    const url = "http://localhost:4000/api/mock-google/forms/mockform-123/viewform";
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/forms/create-google") {
          return jsonResponse({
            form: toSavedFormDetail(SEEDED_PAYLOAD, {
              id: "pub-id",
              title: "Seeded Survey",
              status: "created",
              googleFormId: "mockform-123",
              googleFormUrl: url,
            }),
            googleFormUrl: url,
          });
        }
        if (request.method === "GET" && request.url.startsWith("/api/forms")) return jsonResponse({ forms: [] });
        if (request.method === "GET" && request.url.startsWith("/api/history")) return jsonResponse({ history: [] });
        return undefined;
      },
    });
    const user = userEvent.setup();
    seedDraft({ ...SEEDED_DRAFT, generationId: "gen-abc" });
    renderApp(["/editor"]);
    await screen.findByDisplayValue("Seeded Survey");

    await user.click(screen.getByRole("button", { name: "Create Google Form" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Demo Google Form created")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Published form link")).toHaveValue(url);
    const openLink = within(dialog).getByRole("link", { name: /Open preview/i });
    expect(openLink).toHaveAttribute("href", url);
    expect(openLink).toHaveAttribute("target", "_blank");

    const publishCall = mock.requests.find((request) => request.url === "/api/forms/create-google");
    expect(publishCall?.body).toEqual({ form: SEEDED_PAYLOAD, generationId: "gen-abc" });

    await user.click(within(dialog).getByRole("button", { name: /Continue editing/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Published")).toBeInTheDocument();
    const stickyLink = screen.getByRole("link", { name: "Open preview" });
    expect(stickyLink).toHaveAttribute("href", url);
  });

  it("republishes a saved draft in place by sending its formId", async () => {
    const savedId = "22222222-2222-4222-8222-222222222222";
    const url = "http://localhost:4000/api/mock-google/forms/mockform-republished/viewform";
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/forms/create-google") {
          return jsonResponse({
            form: toSavedFormDetail(SEEDED_PAYLOAD, {
              id: savedId,
              title: "Seeded Survey",
              status: "created",
              googleFormId: "mockform-republished",
              googleFormUrl: url,
            }),
            googleFormUrl: url,
          });
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    seedDraft({ ...SEEDED_DRAFT, formId: savedId, status: "draft" });
    renderApp(["/editor"]);
    await screen.findByDisplayValue("Seeded Survey");
    expect(screen.getByText("Draft saved")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Create Google Form" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Published form link")).toHaveValue(url);

    const publishCall = mock.requests.find((request) => request.url === "/api/forms/create-google");
    expect(publishCall?.body).toEqual({ form: SEEDED_PAYLOAD, formId: savedId });
    await user.click(within(dialog).getByRole("button", { name: /Continue editing/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.queryByText("Draft saved")).not.toBeInTheDocument();
  });

  it("explains Google authorization failures during publish and offers a reconnect link", async () => {
    const mock = createMockApi({
      config: { integrationMode: "live" },
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/forms/create-google") {
          return apiError(403, "GOOGLE_NOT_CONNECTED", "Connect your Google account to publish forms.");
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    await openSeededEditor();

    const publishButton = screen.getByRole("button", { name: "Publish to Google Forms" });
    await user.click(publishButton);

    expect(await screen.findByText("Google Forms couldn't create your form")).toBeInTheDocument();
    expect(screen.getAllByText("Connect your Google account to publish forms.").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Reconnect Google" })).toHaveAttribute("href", "/api/auth/google?next=%2Feditor");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // The draft is intact.
    expect(screen.getByDisplayValue("Seeded Survey")).toBeInTheDocument();
    expect(mock.requests.filter((request) => request.url === "/api/forms/create-google")).toHaveLength(1);
  });

  it("loads an existing saved form from the query string and updates it with PATCH", async () => {
    const detail = toSavedFormDetail(SAMPLE_FORM, {
      id: "form-abc",
      title: "Student Feedback Form",
      status: "created",
      googleFormId: "mockform-abc",
      googleFormUrl: "http://localhost:4000/api/mock-google/forms/mockform-abc/viewform",
    });
    const mock = createMockApi({
      config: { integrationMode: "live" },
      overrides: (request) => {
        if (request.method === "GET" && request.url === "/api/forms/form-abc") {
          return jsonResponse({ form: detail });
        }
        if (request.method === "PATCH" && request.url === "/api/forms/form-abc") {
          const body = request.body as { title: string; description: string; questions: typeof SAMPLE_FORM.questions };
          return jsonResponse({ form: { ...detail, ...body, updatedAt: "2026-02-04T10:00:00.000Z" } });
        }
        return undefined;
      },
    });
    // A different working draft exists; loading a saved form must replace it.
    seedDraft(SEEDED_DRAFT);
    const user = userEvent.setup();
    renderApp(["/editor?formId=form-abc"]);

    const titleInput = await screen.findByDisplayValue("Student Feedback Form");
    expect(screen.getByLabelText("Question 1 text")).toHaveValue("Student Name");
    expect(screen.getByLabelText("Question 4 text")).toHaveValue("Any suggestions?");
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open in Google Forms" })).toHaveAttribute(
      "href",
      "http://localhost:4000/api/mock-google/forms/mockform-abc/viewform",
    );
    await waitFor(() => {
      expect(readStoredDraft()?.title).toBe("Student Feedback Form");
    });

    await user.clear(titleInput);
    await user.type(titleInput, "Student Feedback Form (Updated)");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Changes saved.")).toBeInTheDocument();
    const patch = mock.requests.find((request) => request.method === "PATCH");
    expect(patch?.url).toBe("/api/forms/form-abc");
    expect(patch?.body).toEqual({
      title: "Student Feedback Form (Updated)",
      description: SAMPLE_FORM.description,
      questions: SAMPLE_FORM.questions,
    });
    await waitFor(() => {
      expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    });
  });

  it("shows a friendly error for a missing saved form and can start a fresh draft", async () => {
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "GET" && request.url === "/api/forms/missing-form") {
          return apiError(404, "NOT_FOUND", "Form not found.");
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderApp(["/editor?formId=missing-form"]);

    expect(await screen.findByRole("heading", { name: "We couldn't open that form" })).toBeInTheDocument();
    expect(screen.getByText("This form doesn't exist anymore. It may have been deleted.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Back to dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Try again/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Start a new form/i }));
    expect(await screen.findByDisplayValue("Untitled form")).toBeInTheDocument();
    expect(screen.getByLabelText("Question 1 text")).toHaveValue("");
    expect(mock.requests.filter((request) => request.url.includes("/api/forms/missing-form"))).toHaveLength(1);
  });
});

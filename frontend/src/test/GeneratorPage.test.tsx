import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FORM_TEMPLATE_MAP } from "@gfa/shared";
import { SAMPLE_FORM, apiError, createMockApi, jsonResponse, renderApp } from "./test-utils";

describe("GeneratorPage", () => {
  it("requires a meaningful prompt before calling the API", async () => {
    const mock = createMockApi();
    const user = userEvent.setup();
    renderApp(["/generate"]);

    expect(await screen.findByRole("heading", { name: "What form do you need?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Generate form$/i }));

    expect(await screen.findByText(/Please describe the form you want to create \(at least 10 characters\)/i)).toBeInTheDocument();
    expect(mock.requests.some((request) => request.url === "/api/ai/generate")).toBe(false);
  });

  it("generates a form from a template prompt and opens the result in the editor", async () => {
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/ai/generate") {
          return jsonResponse({ form: SAMPLE_FORM, generationId: "gen-123", provider: "mock", model: "builtin-template-engine" });
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderApp(["/generate"]);

    await screen.findByRole("heading", { name: "What form do you need?" });
    await user.click(screen.getByRole("button", { name: /^Student Feedback/ }));

    const template = FORM_TEMPLATE_MAP.student_feedback;
    const promptInput = screen.getByLabelText("Describe your form");
    expect(promptInput).toHaveValue(template.defaultPrompt);
    expect(screen.getByRole("button", { name: "Clear selected template" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Generate form$/i }));

    // Navigates to the editor with the generated draft loaded.
    expect(await screen.findByDisplayValue("Student Feedback Form")).toBeInTheDocument();
    const generateCall = mock.requests.find((request) => request.url === "/api/ai/generate");
    expect(generateCall?.body).toEqual({
      prompt: template.defaultPrompt,
      options: { template: "student_feedback" },
    });
    const preview = screen.getByLabelText("Form preview");
    expect(within(preview).getByRole("heading", { name: "Student Feedback Form" })).toBeInTheDocument();
    // In mock provider mode the editor explains where the draft came from.
    expect(screen.getByText("Your draft was generated with the built-in template engine")).toBeInTheDocument();
  });

  it("sends all configured advanced options and question type constraints", async () => {
    const mock = createMockApi({
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/ai/generate") {
          return jsonResponse({ form: SAMPLE_FORM, generationId: "gen-456", provider: "openai", model: "gpt-4o-mini" });
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderApp(["/generate"]);

    await screen.findByRole("heading", { name: "What form do you need?" });
    const prompt = "Create a customer feedback survey for a neighbourhood retail store";
    await user.type(screen.getByLabelText("Describe your form"), prompt);

    await user.click(screen.getByRole("button", { name: /Advanced options/ }));
    await user.type(screen.getByLabelText("Language"), "Tamil");
    await user.type(screen.getByLabelText("Number of questions"), "8");
    await user.type(screen.getByLabelText("Sections"), "2");
    await user.type(screen.getByLabelText("Required questions (%)"), "80");
    await user.type(screen.getByLabelText("Audience"), "Local shoppers");
    await user.selectOptions(screen.getByLabelText("Detail level"), "detailed");
    await user.type(screen.getByLabelText(/Categories \/ topics/), "Staff service, Product quality");
    await user.click(screen.getByRole("button", { name: "Multiple choice" }));
    await user.click(screen.getByRole("button", { name: "Checkboxes" }));

    expect(screen.getByRole("button", { name: "Multiple choice" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Checkboxes" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("8 set")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Generate form$/i }));

    expect(await screen.findByDisplayValue("Student Feedback Form")).toBeInTheDocument();
    const generateCall = mock.requests.find((request) => request.url === "/api/ai/generate");
    expect(generateCall?.body).toEqual({
      prompt,
      options: {
        language: "Tamil",
        questionCount: 8,
        sections: 2,
        requiredPercentage: 80,
        audience: "Local shoppers",
        complexity: "detailed",
        categories: ["Staff service", "Product quality"],
        questionTypes: ["MULTIPLE_CHOICE", "CHECKBOX"],
      },
    });
    // Provider name comes from the response and the editor banner reflects it.
    expect(screen.getByText("Generated with gpt-4o-mini")).toBeInTheDocument();
  });

  it("opens advanced options and blocks generation when a numeric override is out of range", async () => {
    const mock = createMockApi();
    const user = userEvent.setup();
    renderApp(["/generate"]);

    await screen.findByRole("heading", { name: "What form do you need?" });
    await user.type(screen.getByLabelText("Describe your form"), "Create an event registration form for a workshop");
    await user.click(screen.getByRole("button", { name: /Advanced options/ }));
    const countInput = screen.getByLabelText("Number of questions");
    // Bypass the browser's native number constraints by pasting/direct input.
    await user.type(countInput, "99");
    await user.click(screen.getByRole("button", { name: /^Generate form$/i }));

    expect(await screen.findByText("Question count must be a whole number between 1 and 50.")).toBeInTheDocument();
    expect(screen.getByLabelText("Number of questions")).toBeInTheDocument();
    expect(mock.requests.some((request) => request.url === "/api/ai/generate")).toBe(false);
  });

  it("surfaces API failures without losing the prompt", async () => {
    createMockApi({
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/ai/generate") {
          return apiError(429, "RATE_LIMITED", "You're generating forms too quickly. Please wait a moment and try again.");
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderApp(["/generate"]);

    await screen.findByRole("heading", { name: "What form do you need?" });
    const prompt = "Create a short parent-teacher meeting feedback form for parents";
    await user.type(screen.getByLabelText("Describe your form"), prompt);
    await user.click(screen.getByRole("button", { name: /^Generate form$/i }));

    expect(await screen.findByText("We couldn't generate your form")).toBeInTheDocument();
    expect(screen.getByText("You're generating forms too quickly. Please wait a moment and try again.")).toBeInTheDocument();
    expect(screen.getByLabelText("Describe your form")).toHaveValue(prompt);
    // Still on the generator page, with the button re-enabled.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Generate form$/i })).toBeEnabled();
    });
  });

  it("clears selections and restores the prompt from session storage on return", async () => {
    createMockApi();
    window.sessionStorage.setItem("gfa_generator_prompt_v1", "Reuse this saved prompt for a new quiz");
    const user = userEvent.setup();
    renderApp(["/generate"]);

    const promptInput = await screen.findByLabelText("Describe your form");
    expect(promptInput).toHaveValue("Reuse this saved prompt for a new quiz");
    await user.click(screen.getByRole("button", { name: /^Quiz / }));
    expect(promptInput).toHaveValue(FORM_TEMPLATE_MAP.quiz.defaultPrompt);

    await user.click(screen.getByRole("button", { name: /Start over/i }));
    expect(promptInput).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Clear selected template" })).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem("gfa_generator_prompt_v1")).toBe("");
  });
});

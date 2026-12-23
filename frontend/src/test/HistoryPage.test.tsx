import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GenerationHistoryItem } from "@gfa/shared";
import { SAMPLE_FORM, apiError, createMockApi, jsonResponse, renderApp } from "./test-utils";

const QUIZ_FORM = {
  title: "Science Quiz",
  description: "A short quiz for school students.",
  questions: [
    { text: "What planet is known as the Red Planet?", type: "MULTIPLE_CHOICE" as const, required: true, options: ["Venus", "Mars", "Jupiter"], section: "Space" },
    { text: "Name one source of renewable energy.", type: "SHORT_ANSWER" as const, required: true, options: [], section: "Energy" },
  ],
};

const HISTORY: GenerationHistoryItem[] = [
  {
    id: "gen-1",
    prompt: "Create a student feedback form for college students with rating questions",
    generatedFormData: SAMPLE_FORM,
    createdAt: "2026-02-02T10:00:00.000Z",
  },
  {
    id: "gen-2",
    prompt: "Create a science quiz for school students",
    generatedFormData: QUIZ_FORM,
    createdAt: "2026-02-01T10:00:00.000Z",
  },
];

function historyApi(items: GenerationHistoryItem[] = HISTORY) {
  return createMockApi({
    overrides: (request) => {
      if (request.method === "GET" && request.url.startsWith("/api/history")) {
        return jsonResponse({ history: items });
      }
      return undefined;
    },
  });
}

describe("HistoryPage", () => {
  it("renders generation history with prompts and expands question details", async () => {
    historyApi();
    const user = userEvent.setup();
    renderApp(["/history"]);

    expect(await screen.findByRole("heading", { name: "Generation history" })).toBeInTheDocument();
    expect(await screen.findByText("Science Quiz")).toBeInTheDocument();
    expect(screen.getByText("Student Feedback Form")).toBeInTheDocument();
    expect(screen.getByText(HISTORY[0]!.prompt)).toBeInTheDocument();
    expect(screen.getByText("2 generations · newest first")).toBeInTheDocument();

    // Details are hidden until expanded.
    expect(screen.queryByText("What planet is known as the Red Planet?")).not.toBeInTheDocument();
    const viewButtons = screen.getAllByRole("button", { name: /View questions/i });
    await user.click(viewButtons[1] as HTMLElement);

    expect(await screen.findByText("What planet is known as the Red Planet?")).toBeInTheDocument();
    expect(screen.getByText("Venus · Mars · Jupiter")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Hide questions/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Hide questions/i }));
    expect(screen.queryByText("What planet is known as the Red Planet?")).not.toBeInTheDocument();
  });

  it("reuses a prompt by pre-filling the generator", async () => {
    historyApi();
    const user = userEvent.setup();
    renderApp(["/history"]);

    await screen.findByText("Science Quiz");
    const reuseButtons = screen.getAllByRole("button", { name: /Reuse prompt/i });
    await user.click(reuseButtons[1] as HTMLElement);

    expect(await screen.findByRole("heading", { name: "What form do you need?" })).toBeInTheDocument();
    expect(screen.getByLabelText("Describe your form")).toHaveValue("Create a science quiz for school students");
  });

  it("opens a past generation back in the editor", async () => {
    historyApi();
    const user = userEvent.setup();
    renderApp(["/history"]);

    await screen.findByText("Science Quiz");
    const openButtons = screen.getAllByRole("button", { name: /Open in editor/i });
    await user.click(openButtons[1] as HTMLElement);

    expect(await screen.findByDisplayValue("Science Quiz")).toBeInTheDocument();
    const preview = screen.getByLabelText("Form preview");
    expect(within(preview).getByText("What planet is known as the Red Planet?")).toBeInTheDocument();
    expect(within(preview).getByText("Name one source of renewable energy.")).toBeInTheDocument();
  });

  it("shows an empty state with a link to the generator", async () => {
    historyApi([]);
    renderApp(["/history"]);

    expect(await screen.findByText("No generations yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Generate your first form/i })).toHaveAttribute("href", "/generate");
  });

  it("shows an error state and reloads when retried", async () => {
    let calls = 0;
    createMockApi({
      overrides: (request) => {
        if (request.method === "GET" && request.url.startsWith("/api/history")) {
          calls += 1;
          if (calls === 1) return apiError(500, "INTERNAL_ERROR", "History is temporarily unavailable.");
          return jsonResponse({ history: HISTORY });
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderApp(["/history"]);

    expect(await screen.findByText("History is temporarily unavailable.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Science Quiz")).toBeInTheDocument();
    expect(screen.queryByText("History is temporarily unavailable.")).not.toBeInTheDocument();
  });
});

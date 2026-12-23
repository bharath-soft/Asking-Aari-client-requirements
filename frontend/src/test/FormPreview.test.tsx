import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { FormDefinition } from "@gfa/shared";
import { FormPreview } from "../components/FormPreview";

const FULL_FORM: FormDefinition = {
  title: "Parent-Teacher Meeting Feedback",
  description: "Share your experience so we can improve our next meeting.",
  questions: [
    { text: "Your name", type: "SHORT_ANSWER", required: true, options: [], section: "About You" },
    { text: "Tell us more", type: "PARAGRAPH", required: false, options: [], section: "About You" },
    { text: "Meeting date", type: "DATE", required: true, options: [], section: "About You" },
    {
      text: "Which class is your child in?",
      type: "DROPDOWN",
      required: true,
      options: ["Grade 6", "Grade 7", "Grade 8"],
      section: "Feedback",
    },
    {
      text: "How clear was the communication?",
      type: "MULTIPLE_CHOICE",
      required: true,
      options: ["Very clear", "Somewhat clear", "Not clear"],
      section: "Feedback",
    },
    {
      text: "Which topics should we cover next?",
      type: "CHECKBOX",
      required: false,
      options: ["Reading", "Mathematics"],
      section: "Feedback",
    },
    {
      text: "Rate the overall session",
      type: "LINEAR_SCALE",
      required: true,
      options: [],
      section: "Feedback",
      scale: { min: 1, max: 5, lowLabel: "Poor", highLabel: "Excellent" },
    },
  ],
};

describe("FormPreview", () => {
  it("renders the title, description and required notice", () => {
    render(<FormPreview form={FULL_FORM} />);
    const preview = screen.getByLabelText("Form preview");

    expect(within(preview).getByRole("heading", { name: "Parent-Teacher Meeting Feedback" })).toBeInTheDocument();
    expect(within(preview).getByText("Share your experience so we can improve our next meeting.")).toBeInTheDocument();
    expect(within(preview).getByText("* Indicates required question")).toBeInTheDocument();
  });

  it("groups consecutive questions that share a section and numbers them globally", () => {
    render(<FormPreview form={FULL_FORM} />);
    const preview = screen.getByLabelText("Form preview");

    expect(within(preview).getByRole("heading", { name: /About You/ })).toBeInTheDocument();
    expect(within(preview).getByRole("heading", { name: /^Feedback/ })).toBeInTheDocument();
    expect(within(preview).getAllByRole("heading", { level: 4 })).toHaveLength(2);

    // Every question is rendered once, in order.
    const labels = ["Your name", "Tell us more", "Meeting date", "Which class is your child in?", "How clear was the communication?", "Which topics should we cover next?", "Rate the overall session"];
    const nodes = labels.map((label) => within(preview).getByText(label));
    for (let index = 1; index < nodes.length; index += 1) {
      const previous = nodes[index - 1] as HTMLElement;
      const current = nodes[index] as HTMLElement;
      expect(previous.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("renders inputs appropriate to each question type", () => {
    render(<FormPreview form={FULL_FORM} />);
    const preview = screen.getByLabelText("Form preview");

    expect(within(preview).getByText("Short answer text")).toBeInTheDocument();
    expect(within(preview).getByText("Long answer text")).toBeInTheDocument();
    expect(within(preview).getByText("Month, day, year")).toBeInTheDocument();

    // Dropdown shows the first option as the selected placeholder.
    expect(within(preview).getByText("Grade 6")).toBeInTheDocument();
    // Multiple choice and checkbox options are all visible.
    expect(within(preview).getByText("Very clear")).toBeInTheDocument();
    expect(within(preview).getByText("Reading")).toBeInTheDocument();

    // Linear scale shows the end labels; values 1–5 are rendered next to each step.
    expect(within(preview).getByText("Poor")).toBeInTheDocument();
    expect(within(preview).getByText("Excellent")).toBeInTheDocument();
    expect(within(preview).getAllByText("1").length).toBeGreaterThanOrEqual(2);
  });

  it("marks required questions with an asterisk only when required", () => {
    render(<FormPreview form={FULL_FORM} />);
    const preview = screen.getByLabelText("Form preview");
    // 5 of the 7 questions are required.
    expect(within(preview).getAllByLabelText("required")).toHaveLength(5);
  });

  it("handles an empty or incomplete form gracefully", () => {
    render(
      <FormPreview
        form={{
          title: "",
          description: "",
          questions: [{ text: "", type: "SHORT_ANSWER", required: false, options: [] }],
        }}
      />,
    );
    const preview = screen.getByLabelText("Form preview");
    expect(within(preview).getByRole("heading", { name: "Untitled form" })).toBeInTheDocument();
    expect(within(preview).getByText("Untitled question")).toBeInTheDocument();
    expect(within(preview).queryByText("* Indicates required question")).not.toBeInTheDocument();
  });

  it("shows a hint when there are no questions", () => {
    render(<FormPreview form={{ title: "Empty", description: "", questions: [] }} />);
    expect(screen.getByText("Add a question to see it in the preview.")).toBeInTheDocument();
  });
});

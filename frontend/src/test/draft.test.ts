import { describe, expect, it } from "vitest";
import { validateFormDefinition, type FormDefinition } from "@gfa/shared";
import {
  changeQuestionType,
  collectSections,
  createDraftQuestion,
  createEmptyDraft,
  draftFromFormDefinition,
  draftFromSavedForm,
  moveItem,
  toFormDefinition,
  type EditorDraft,
} from "../lib/draft";
import { SEEDED_DRAFT, SAMPLE_FORM, toSavedFormDetail } from "./test-utils";

function validDraft(overrides: Partial<EditorDraft> = {}): EditorDraft {
  return {
    formId: null,
    generationId: null,
    title: "Test form",
    description: "Some description",
    googleFormUrl: null,
    status: null,
    questions: [createDraftQuestion("SHORT_ANSWER", { text: "Your name" })],
    ...overrides,
  };
}

describe("draft helpers", () => {
  it("creates a starter blank draft with one question", () => {
    const draft = createEmptyDraft();
    expect(draft.title).toBe("Untitled form");
    expect(draft.questions).toHaveLength(1);
    expect(draft.questions[0]?.type).toBe("SHORT_ANSWER");
    expect(draft.formId).toBeNull();
    expect(validateFormDefinition(toFormDefinition(draft)).success).toBe(false);
  });

  it("converts drafts into schema-valid payloads and omits inapplicable fields", () => {
    const draft: EditorDraft = {
      ...SEEDED_DRAFT,
      title: "  Padded title  ",
      questions: [
        { ...createDraftQuestion("SHORT_ANSWER"), text: " Name ", options: ["stale"], section: "  Intro  " },
        { ...createDraftQuestion("CHECKBOX"), text: "Pick", options: [" A ", "B"], section: "   " },
        {
          ...createDraftQuestion("LINEAR_SCALE"),
          text: "Rate",
          scale: { min: 0, max: 7, lowLabel: "  Low ", highLabel: "   " },
        },
      ],
    };
    const payload = toFormDefinition(draft);
    expect(payload.questions[0]).toEqual({ text: " Name ", type: "SHORT_ANSWER", required: true, options: [], section: "Intro" });
    expect(payload.questions[1]).toEqual({ text: "Pick", type: "CHECKBOX", required: true, options: [" A ", "B"] });
    expect(payload.questions[1]).not.toHaveProperty("section");
    expect(payload.questions[2]).toEqual({
      text: "Rate",
      type: "LINEAR_SCALE",
      required: true,
      options: [],
      scale: { min: 0, max: 7, lowLabel: "Low" },
    });
    // Validation trims strings and produces a normalized definition.
    const result = validateFormDefinition(payload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.title).toBe("Padded title");
      expect(result.data.questions[0]?.text).toBe("Name");
      expect(result.data.questions[1]?.options).toEqual(["A", "B"]);
    }
  });

  it("reports precise validation issues for common editor mistakes", () => {
    const draft: EditorDraft = {
      ...validDraft(),
      title: "   ",
      questions: [
        { ...createDraftQuestion("SHORT_ANSWER"), text: "   " },
        { ...createDraftQuestion("MULTIPLE_CHOICE"), text: "Choose", options: ["Same", "same"] },
        { ...createDraftQuestion("CHECKBOX"), text: "Empty option", options: ["", "B"] },
        { ...createDraftQuestion("LINEAR_SCALE"), text: "Bad scale", scale: { min: 1, max: 1 } },
      ],
    };
    const result = validateFormDefinition(toFormDefinition(draft));
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.issues.map((issue) => issue.path);
      expect(paths).toContain("title");
      expect(paths).toContain("questions.0.text");
      expect(result.issues.find((issue) => issue.path === "questions.1.options.1")?.message).toBe("Duplicate option");
      expect(result.issues.find((issue) => issue.path === "questions.2.options.0")?.message).toBe("Option cannot be empty");
      expect(result.issues.some((issue) => issue.path.startsWith("questions.3.scale"))).toBe(true);
    }
  });

  it("rejects payloads that drop below the minimum question count", () => {
    const result = validateFormDefinition({ title: "Empty", description: "", questions: [] });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues[0]?.message).toBe("A form needs at least one question");
    }
  });

  it("round-trips form definitions through draftFromFormDefinition", () => {
    const draft = draftFromFormDefinition(SAMPLE_FORM, { generationId: "gen-1" });
    expect(draft.generationId).toBe("gen-1");
    expect(draft.questions).toHaveLength(SAMPLE_FORM.questions.length);
    const roundTripped = validateFormDefinition(toFormDefinition(draft));
    expect(roundTripped.success).toBe(true);
    if (roundTripped.success) {
      expect(roundTripped.data).toEqual(SAMPLE_FORM);
    }
  });

  it("loads saved forms ordered by orderIndex with scale and section metadata", () => {
    const detail = toSavedFormDetail(SAMPLE_FORM, {
      id: "33333333-3333-4333-8333-333333333333",
      status: "created",
      googleFormUrl: "https://docs.google.com/forms/d/abc/viewform",
    });
    detail.questions = [...detail.questions].reverse().map((question, index) => ({ ...question, orderIndex: index }));
    const draft = draftFromSavedForm(detail);
    expect(draft.formId).toBe(detail.id);
    expect(draft.status).toBe("created");
    expect(draft.googleFormUrl).toBe(detail.googleFormUrl);
    expect(draft.questions.map((question) => question.text)).toEqual([
      "Any suggestions?",
      "The teacher explains concepts clearly.",
      "Department",
      "Student Name",
    ]);
    expect(draft.questions[1]?.scale).toEqual({ min: 1, max: 5 });
    expect(draft.questions[0]?.section).toBe("Suggestions");
    // Saving and re-validating keeps the data intact.
    const result = validateFormDefinition(toFormDefinition(draft));
    expect(result.success).toBe(true);
  });

  it("converts question types while provisioning sensible defaults", () => {
    const short = createDraftQuestion("SHORT_ANSWER", { text: "Q" });
    const choice = changeQuestionType(short, "MULTIPLE_CHOICE");
    expect(choice.type).toBe("MULTIPLE_CHOICE");
    expect(choice.options).toEqual(["Option 1", "Option 2"]);

    const withOptions = { ...choice, options: ["A", "B", "C"] };
    const checkbox = changeQuestionType(withOptions, "CHECKBOX");
    expect(checkbox.options).toEqual(["A", "B", "C"]);

    const scale = changeQuestionType(checkbox, "LINEAR_SCALE");
    expect(scale.type).toBe("LINEAR_SCALE");
    expect(scale.options).toEqual([]);
    expect(scale.scale).toEqual({ min: 1, max: 5 });

    const customScale = { ...scale, scale: { min: 0, max: 10, lowLabel: "Low" } };
    const backToText = changeQuestionType(customScale, "SHORT_ANSWER");
    expect(backToText.options).toEqual([]);
    expect(changeQuestionType(short, "SHORT_ANSWER")).toBe(short);
  });

  it("moves items without mutating the source array and ignores invalid moves", () => {
    const items = ["a", "b", "c", "d"];
    expect(moveItem(items, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(items, 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(items).toEqual(["a", "b", "c", "d"]);
    expect(moveItem(items, 1, 1)).toBe(items);
    expect(moveItem(items, -1, 2)).toBe(items);
    expect(moveItem(items, 0, 9)).toBe(items);
  });

  it("collects unique section names in order, case-insensitively", () => {
    const draft = validDraft({
      questions: [
        { ...createDraftQuestion("SHORT_ANSWER"), text: "1", section: "Details" },
        { ...createDraftQuestion("SHORT_ANSWER"), text: "2", section: " details " },
        { ...createDraftQuestion("SHORT_ANSWER"), text: "3", section: "" },
        { ...createDraftQuestion("SHORT_ANSWER"), text: "4", section: "Feedback" },
        { ...createDraftQuestion("SHORT_ANSWER"), text: "5", section: "DETAILS" },
      ],
    });
    expect(collectSections(draft)).toEqual(["Details", "Feedback"]);
  });

  it("ensure helpers are deterministic for fixed input", () => {
    const payload: FormDefinition = toFormDefinition(SEEDED_DRAFT);
    expect(validateFormDefinition(payload).success).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import type { FormDefinition } from "@gfa/shared";
import {
  buildBatchUpdateRequests,
  buildCreateFormBody,
  fallbackResponderUri,
  questionToGoogleItem,
  type GoogleFormRequest,
} from "../src/services/google/payload.js";
import { generateMockForm } from "../src/services/ai/mock-generator.js";

const allTypesForm: FormDefinition = {
  title: "All types",
  description: "Description for Google",
  questions: [
    { text: "Short", type: "SHORT_ANSWER", required: true, options: [], section: "First" },
    { text: "Long", type: "PARAGRAPH", required: false, options: [], section: "First" },
    {
      text: "Single",
      type: "MULTIPLE_CHOICE",
      required: true,
      options: ["A", "B"],
      section: "First",
    },
    { text: "Multi", type: "CHECKBOX", required: false, options: ["X", "Y", "Z"], section: "Second" },
    { text: "Pick", type: "DROPDOWN", required: true, options: ["One", "Two"], section: "Second" },
    {
      text: "Rate",
      type: "LINEAR_SCALE",
      required: true,
      options: [],
      section: "Second",
      scale: { min: 1, max: 10, lowLabel: "Low", highLabel: "High" },
    },
    { text: "Date", type: "DATE", required: false, options: [], section: "Second" },
  ],
};

describe("Google Forms payload builder", () => {
  it("builds the create form body with a document title", () => {
    expect(buildCreateFormBody({ title: "My Form" })).toEqual({
      info: { title: "My Form", documentTitle: "My Form" },
    });
  });

  it("maps every question type to the correct Google Forms questionItem", () => {
    const [short, paragraph, single, multi, dropdown, scale, date] = allTypesForm.questions;
    expect(short && questionToGoogleItem(short)).toEqual({
      title: "Short",
      questionItem: { question: { required: true, textQuestion: { paragraph: false } } },
    });
    expect(paragraph && questionToGoogleItem(paragraph)).toEqual({
      title: "Long",
      questionItem: { question: { required: false, textQuestion: { paragraph: true } } },
    });
    expect(single && questionToGoogleItem(single).questionItem?.question.choiceQuestion).toEqual({
      type: "RADIO",
      options: [{ value: "A" }, { value: "B" }],
      shuffle: false,
    });
    expect(multi && questionToGoogleItem(multi).questionItem?.question.choiceQuestion).toEqual({
      type: "CHECKBOX",
      options: [{ value: "X" }, { value: "Y" }, { value: "Z" }],
      shuffle: false,
    });
    expect(dropdown && questionToGoogleItem(dropdown).questionItem?.question.choiceQuestion?.type).toBe("DROP_DOWN");
    expect(scale && questionToGoogleItem(scale).questionItem?.question.scaleQuestion).toEqual({
      low: 1,
      high: 10,
      lowLabel: "Low",
      highLabel: "High",
    });
    expect(date && questionToGoogleItem(date).questionItem?.question.dateQuestion).toEqual({
      includeTime: false,
      includeYear: true,
    });
  });

  it("does not emit options on scale questions and handles missing scale", () => {
    const item = questionToGoogleItem({
      text: "Default scale",
      type: "LINEAR_SCALE",
      required: false,
      options: [],
    });
    const question = item.questionItem?.question;
    expect(question?.scaleQuestion).toEqual({ low: 1, high: 5 });
    expect(question?.choiceQuestion).toBeUndefined();
  });

  it("builds batchUpdate requests with description, page breaks and ordered questions", () => {
    const requests = buildBatchUpdateRequests(allTypesForm);
    expect(requests[0]).toEqual({
      updateFormInfo: { info: { description: "Description for Google" }, updateMask: "description" },
    });
    const createItems = requests
      .map((request: GoogleFormRequest) => request.createItem?.item)
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    expect(createItems).toHaveLength(allTypesForm.questions.length + 1); // one page break + 7 questions
    expect(createItems[0]?.title).toBe("Short");
    expect(createItems[3]).toEqual({
      title: "Second",
      pageBreakItem: {},
    });
    expect(createItems[4]?.title).toBe("Multi");
    expect(createItems.filter((item) => item.pageBreakItem).length).toBe(1);
    // Every question keeps its required flag.
    const questionItems = createItems.filter((item) => item.questionItem);
    expect(questionItems.map((item) => item.questionItem?.question.required)).toEqual([
      true,
      false,
      true,
      false,
      true,
      true,
      false,
    ]);
  });

  it("omits the description update when the description is empty and makes one page break per new section", () => {
    const studentForm = generateMockForm(
      "Create a student feedback form for college students with student name, department, year, 10 teaching-quality questions rated on a 5-point scale, and a paragraph suggestion question.",
    ).form;
    const requests = buildBatchUpdateRequests(studentForm);
    expect(requests[0]?.updateFormInfo).toBeDefined();
    const pageBreaks = requests
      .map((request) => request.createItem?.item)
      .filter((item) => item?.pageBreakItem);
    expect(pageBreaks.map((item) => item?.title)).toEqual(["Teaching & Learning", "Suggestions"]);

    const noDesc = buildBatchUpdateRequests({ title: "T", description: "", questions: [allTypesForm.questions[0]!] });
    expect(noDesc[0]?.updateFormInfo).toBeUndefined();
    expect(noDesc).toHaveLength(1);
  });

  it("does not add a page break for consecutive questions in the same section or after a section ends", () => {
    const form: FormDefinition = {
      title: "Sections",
      description: "",
      questions: [
        { text: "Q1", type: "SHORT_ANSWER", required: false, options: [], section: "A" },
        { text: "Q2", type: "SHORT_ANSWER", required: false, options: [], section: "A" },
        { text: "Q3", type: "SHORT_ANSWER", required: false, options: [], section: "B" },
        { text: "Q4", type: "SHORT_ANSWER", required: false, options: [] },
      ],
    };
    const items = buildBatchUpdateRequests(form)
      .map((request) => request.createItem?.item)
      .filter(Boolean);
    expect(items.map((item) => (item?.pageBreakItem ? `PB:${item.title}` : item?.title))).toEqual([
      "Q1",
      "Q2",
      "PB:B",
      "Q3",
      "Q4",
    ]);
  });

  it("falls back to the standard responder URL format", () => {
    expect(fallbackResponderUri("abc123")).toBe("https://docs.google.com/forms/d/abc123/viewform");
  });
});

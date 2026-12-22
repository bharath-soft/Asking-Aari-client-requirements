import type { FormDefinition, FormQuestion } from "@gfa/shared";

export interface GoogleChoiceOption {
  value: string;
}

export interface GoogleQuestion {
  required?: boolean;
  choiceQuestion?: {
    type: "RADIO" | "CHECKBOX" | "DROP_DOWN";
    options: GoogleChoiceOption[];
    shuffle?: boolean;
  };
  textQuestion?: { paragraph?: boolean };
  scaleQuestion?: { low: number; high: number; lowLabel?: string; highLabel?: string };
  dateQuestion?: { includeTime?: boolean; includeYear?: boolean };
}

export interface GoogleItem {
  title?: string;
  description?: string;
  questionItem?: { question: GoogleQuestion };
  pageBreakItem?: Record<string, never>;
}

export interface GoogleFormRequest {
  createItem?: { item: GoogleItem };
  updateFormInfo?: { info: { title?: string; description?: string }; updateMask: string };
  updateSettings?: { settings: { quizSettings?: { isQuiz?: boolean } }; updateMask: string };
}

export interface GoogleFormResource {
  formId?: string;
  info?: { title?: string; description?: string; documentTitle?: string };
  responderUri?: string;
  revisionId?: string;
  items?: GoogleItem[];
}

/** Request body for forms.create. Title is the only required field. */
export function buildCreateFormBody(form: Pick<FormDefinition, "title">): { info: { title: string; documentTitle: string } } {
  return { info: { title: form.title, documentTitle: form.title } };
}

/** Converts one FormQuestion into a Google Forms API Item. */
export function questionToGoogleItem(question: FormQuestion): GoogleItem {
  const base: GoogleQuestion = { required: question.required };
  switch (question.type) {
    case "SHORT_ANSWER":
      base.textQuestion = { paragraph: false };
      break;
    case "PARAGRAPH":
      base.textQuestion = { paragraph: true };
      break;
    case "MULTIPLE_CHOICE":
      base.choiceQuestion = {
        type: "RADIO",
        options: question.options.map((value) => ({ value })),
        shuffle: false,
      };
      break;
    case "CHECKBOX":
      base.choiceQuestion = {
        type: "CHECKBOX",
        options: question.options.map((value) => ({ value })),
        shuffle: false,
      };
      break;
    case "DROPDOWN":
      base.choiceQuestion = {
        type: "DROP_DOWN",
        options: question.options.map((value) => ({ value })),
        shuffle: false,
      };
      break;
    case "LINEAR_SCALE": {
      const scale = question.scale ?? { min: 1, max: 5 };
      base.scaleQuestion = { low: scale.min, high: scale.max };
      if (scale.lowLabel) base.scaleQuestion.lowLabel = scale.lowLabel;
      if (scale.highLabel) base.scaleQuestion.highLabel = scale.highLabel;
      break;
    }
    case "DATE":
      base.dateQuestion = { includeTime: false, includeYear: true };
      break;
  }
  return {
    title: question.text,
    questionItem: { question: base },
  };
}

/**
 * Builds the batchUpdate requests that populate a freshly created (empty) Google Form:
 * 1. form description, 2. page breaks for later sections, 3. questions appended in order.
 *
 * Note: Google Forms API does not support conditional branching or question-level
 * descriptions in the same way the UI does, so only structure supported by the API is emitted.
 */
export function buildBatchUpdateRequests(form: FormDefinition): GoogleFormRequest[] {
  const requests: GoogleFormRequest[] = [];

  if (form.description.trim().length > 0) {
    requests.push({
      updateFormInfo: {
        info: { description: form.description },
        updateMask: "description",
      },
    });
  }

  let currentSection: string | null = form.questions[0]?.section ?? null;
  form.questions.forEach((question, index) => {
    if (index > 0) {
      const section = question.section ?? null;
      if (section && section !== currentSection) {
        requests.push({
          createItem: {
            item: {
              title: section,
              pageBreakItem: {},
            },
          },
        });
        currentSection = section;
      } else if (!section && currentSection) {
        currentSection = null;
      }
    }
    requests.push({ createItem: { item: questionToGoogleItem(question) } });
  });

  return requests;
}

export function fallbackResponderUri(formId: string): string {
  return `https://docs.google.com/forms/d/${encodeURIComponent(formId)}/viewform`;
}

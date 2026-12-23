import { z } from "zod";

export const QUESTION_TYPES = [
  "SHORT_ANSWER",
  "PARAGRAPH",
  "MULTIPLE_CHOICE",
  "CHECKBOX",
  "DROPDOWN",
  "LINEAR_SCALE",
  "DATE",
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export const CHOICE_QUESTION_TYPES = ["MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN"] as const;

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  SHORT_ANSWER: "Short answer",
  PARAGRAPH: "Paragraph",
  MULTIPLE_CHOICE: "Multiple choice",
  CHECKBOX: "Checkboxes",
  DROPDOWN: "Dropdown",
  LINEAR_SCALE: "Linear scale",
  DATE: "Date",
};

export function isChoiceType(type: QuestionType): boolean {
  return (CHOICE_QUESTION_TYPES as readonly string[]).includes(type);
}

export const MAX_QUESTIONS = 100;
export const MAX_OPTIONS = 50;
export const MAX_SECTIONS = 20;

export const scaleSchema = z
  .object({
    min: z.number().int().min(0).max(1),
    max: z.number().int().min(2).max(10),
    lowLabel: z.string().trim().max(80).optional(),
    highLabel: z.string().trim().max(80).optional(),
  })
  .strict()
  .superRefine((scale, ctx) => {
    if (scale.max <= scale.min) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["max"],
        message: "Scale maximum must be greater than the minimum",
      });
    }
  });

export const questionSchema = z
  .object({
    text: z.string().trim().min(1, "Question text is required").max(500, "Question text must be 500 characters or fewer"),
    type: z.enum(QUESTION_TYPES),
    required: z.boolean(),
    options: z
      .array(z.string().trim().min(1, "Option cannot be empty").max(200, "Option must be 200 characters or fewer"))
      .max(MAX_OPTIONS, `A question can have at most ${MAX_OPTIONS} options`)
      .default([]),
    section: z.string().trim().min(1).max(100, "Section name must be 100 characters or fewer").optional(),
    scale: scaleSchema.optional(),
  })
  .strict()
  .superRefine((question, ctx) => {
    if (isChoiceType(question.type)) {
      if (question.options.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["options"],
          message: "Choice questions need at least two options",
        });
      }
      const seen = new Set<string>();
      question.options.forEach((option, index) => {
        const key = option.trim().toLowerCase();
        if (seen.has(key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["options", index],
            message: "Duplicate option",
          });
        }
        seen.add(key);
      });
      if (question.scale) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scale"],
          message: "Scale settings are only allowed for linear scale questions",
        });
      }
    } else if (question.type === "LINEAR_SCALE") {
      if (question.options.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["options"],
          message: "Linear scale questions must not have options; use scale settings instead",
        });
      }
    } else {
      if (question.options.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["options"],
          message: `Options are not allowed for ${QUESTION_TYPE_LABELS[question.type]} questions`,
        });
      }
      if (question.scale) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scale"],
          message: "Scale settings are only allowed for linear scale questions",
        });
      }
    }
  });

export const formDefinitionSchema = z
  .object({
    title: z.string().trim().min(1, "Form title is required").max(200, "Title must be 200 characters or fewer"),
    description: z.string().trim().max(2000, "Description must be 2000 characters or fewer").default(""),
    questions: z
      .array(questionSchema)
      .min(1, "A form needs at least one question")
      .max(MAX_QUESTIONS, `A form can have at most ${MAX_QUESTIONS} questions`),
  })
  .strict()
  .superRefine((form, ctx) => {
    const sections = new Set<string>();
    form.questions.forEach((question) => {
      if (question.section) sections.add(question.section.trim().toLowerCase());
    });
    if (sections.size > MAX_SECTIONS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["questions"],
        message: `A form can have at most ${MAX_SECTIONS} sections`,
      });
    }
  });

export type Scale = z.infer<typeof scaleSchema>;
export type FormQuestion = z.infer<typeof questionSchema>;
export type FormDefinition = z.infer<typeof formDefinitionSchema>;

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ValidationResult =
  | { success: true; data: FormDefinition }
  | { success: false; issues: ValidationIssue[] };

export function formatZodIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}

export function validateFormDefinition(input: unknown): ValidationResult {
  const result = formDefinitionSchema.safeParse(input);
  if (result.success) return { success: true, data: result.data };
  return { success: false, issues: formatZodIssues(result.error) };
}

/**
 * Returns a canonical definition: trimmed strings, empty options removed from non-choice
 * questions, and a default 1–5 scale for linear scale questions that omit one.
 */
export function normalizeFormDefinition(form: FormDefinition): FormDefinition {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    questions: form.questions.map((question) => {
      const normalized: FormQuestion = {
        text: question.text.trim(),
        type: question.type,
        required: question.required,
        options: isChoiceType(question.type) ? question.options.map((option) => option.trim()) : [],
      };
      const section = question.section?.trim();
      if (section) normalized.section = section;
      if (question.type === "LINEAR_SCALE") {
        const scale = question.scale ?? { min: 1, max: 5 };
        const cleanScale: Scale = { min: scale.min, max: scale.max };
        if (scale.lowLabel?.trim()) cleanScale.lowLabel = scale.lowLabel.trim();
        if (scale.highLabel?.trim()) cleanScale.highLabel = scale.highLabel.trim();
        normalized.scale = cleanScale;
      }
      return normalized;
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Generation request contract                                         */
/* ------------------------------------------------------------------ */

export const TEMPLATE_IDS = [
  "student_feedback",
  "employee_feedback",
  "event_registration",
  "customer_feedback",
  "quiz",
  "college_survey",
  "job_application",
  "course_evaluation",
] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];

export const COMPLEXITY_LEVELS = ["simple", "standard", "detailed"] as const;
export type Complexity = (typeof COMPLEXITY_LEVELS)[number];

export const generationOptionsSchema = z
  .object({
    language: z.string().trim().min(2).max(30).optional(),
    questionCount: z.number().int().min(1).max(50).optional(),
    audience: z.string().trim().max(100).optional(),
    complexity: z.enum(COMPLEXITY_LEVELS).optional(),
    categories: z
      .array(z.string().trim().min(1).max(60))
      .max(10, "At most 10 categories are allowed")
      .optional(),
    requiredPercentage: z.number().int().min(0).max(100).optional(),
    questionTypes: z.array(z.enum(QUESTION_TYPES)).min(1).max(QUESTION_TYPES.length).optional(),
    sections: z.number().int().min(1).max(10).optional(),
    template: z.enum(TEMPLATE_IDS).optional(),
  })
  .strict();

export type GenerationOptions = z.infer<typeof generationOptionsSchema>;

export const generateFormRequestSchema = z
  .object({
    prompt: z
      .string()
      .trim()
      .min(10, "Please describe the form you want to create (at least 10 characters)")
      .max(4000, "Prompt must be 4,000 characters or fewer"),
    options: generationOptionsSchema.optional(),
  })
  .strict();

export type GenerateFormRequest = z.infer<typeof generateFormRequestSchema>;

export const createGoogleFormRequestSchema = z
  .object({
    form: formDefinitionSchema,
    generationId: z.string().uuid().optional(),
    /** When present, the saved draft/published record is updated in place instead of creating a duplicate. */
    formId: z.string().uuid().optional(),
  })
  .strict();

export type CreateGoogleFormRequest = z.infer<typeof createGoogleFormRequestSchema>;

export const saveFormRequestSchema = z
  .object({
    form: formDefinitionSchema,
  })
  .strict();

export const updateFormRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    questions: z.array(questionSchema).min(1).max(MAX_QUESTIONS).optional(),
  })
  .strict()
  .refine((body) => body.title !== undefined || body.description !== undefined || body.questions !== undefined, {
    message: "Provide at least one field to update",
  });

export const listFormsQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(),
    sort: z.enum(["newest", "oldest", "title_asc", "title_desc"]).optional(),
  })
  .strict();

export type ListFormsQuery = z.infer<typeof listFormsQuerySchema>;
export type FormSort = NonNullable<ListFormsQuery["sort"]>;

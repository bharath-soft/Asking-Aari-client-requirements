import {
  isChoiceType,
  type FormDefinition,
  type FormQuestion,
  type FormStatus,
  type QuestionType,
  type SavedFormDetail,
  type Scale,
} from "@gfa/shared";

export const DRAFT_STORAGE_PREFIX = "gfa_editor_draft_v1:";

export function draftStorageKey(userId: string): string {
  return `${DRAFT_STORAGE_PREFIX}${userId}`;
}

/** Removes the persisted working draft for a user (used on explicit sign-out). */
export function removeStoredDraft(userId: string): void {
  try {
    window.localStorage.removeItem(draftStorageKey(userId));
  } catch {
    // Storage failures (private mode, quota, …) must never break sign-out.
  }
}

export interface DraftQuestion {
  clientId: string;
  text: string;
  type: QuestionType;
  required: boolean;
  options: string[];
  /** Empty string means "no section". */
  section: string;
  scale: Scale;
}

export interface EditorDraft {
  formId: string | null;
  generationId: string | null;
  title: string;
  description: string;
  questions: DraftQuestion[];
  googleFormUrl: string | null;
  status: FormStatus | null;
}

export const DEFAULT_SCALE: Scale = { min: 1, max: 5 };

export function makeClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultScaleForType(type: QuestionType): Scale {
  return { ...DEFAULT_SCALE };
}

export function createDraftQuestion(type: QuestionType = "SHORT_ANSWER", overrides: Partial<DraftQuestion> = {}): DraftQuestion {
  const base: DraftQuestion = {
    clientId: makeClientId(),
    text: "",
    type,
    required: true,
    options: isChoiceType(type) ? ["Option 1", "Option 2"] : [],
    section: "",
    scale: defaultScaleForType(type),
  };
  return { ...base, ...overrides, clientId: overrides.clientId ?? base.clientId };
}

export function createEmptyDraft(): EditorDraft {
  return {
    formId: null,
    generationId: null,
    title: "Untitled form",
    description: "",
    questions: [createDraftQuestion("SHORT_ANSWER")],
    googleFormUrl: null,
    status: null,
  };
}

export function draftFromFormDefinition(
  form: FormDefinition,
  extras: { generationId?: string | null } = {},
): EditorDraft {
  return {
    formId: null,
    generationId: extras.generationId ?? null,
    title: form.title,
    description: form.description,
    questions: form.questions.map((question) => questionToDraft(question)),
    googleFormUrl: null,
    status: null,
  };
}

function questionToDraft(question: FormQuestion): DraftQuestion {
  const choice = isChoiceType(question.type);
  return {
    clientId: makeClientId(),
    text: question.text,
    type: question.type,
    required: question.required,
    options: choice ? [...question.options] : [],
    section: question.section ?? "",
    scale: question.type === "LINEAR_SCALE" ? { ...(question.scale ?? DEFAULT_SCALE) } : { ...DEFAULT_SCALE },
  };
}

export function draftFromSavedForm(form: SavedFormDetail): EditorDraft {
  const ordered = [...form.questions].sort((a, b) => a.orderIndex - b.orderIndex);
  return {
    formId: form.id,
    generationId: null,
    title: form.title,
    description: form.description,
    googleFormUrl: form.googleFormUrl,
    status: form.status,
    questions: ordered.map((question) => {
      const choice = isChoiceType(question.questionType);
      const scale: Scale = question.scale
        ? {
            min: question.scale.min,
            max: question.scale.max,
            ...(question.scale.lowLabel ? { lowLabel: question.scale.lowLabel } : {}),
            ...(question.scale.highLabel ? { highLabel: question.scale.highLabel } : {}),
          }
        : { ...DEFAULT_SCALE };
      return {
        clientId: makeClientId(),
        text: question.questionText,
        type: question.questionType,
        required: question.required,
        options: choice ? [...question.options] : [],
        section: question.section ?? "",
        scale,
      };
    }),
  };
}

/**
 * Converts the editable draft into the canonical API payload. Values are left
 * untrimmed where validation should report them, and fields that do not apply
 * to a question type are dropped so the payload satisfies the shared schema.
 */
export function toFormDefinition(draft: EditorDraft): FormDefinition {
  return {
    title: draft.title,
    description: draft.description,
    questions: draft.questions.map((question) => {
      const choice = isChoiceType(question.type);
      const normalized: FormDefinition["questions"][number] = {
        text: question.text,
        type: question.type,
        required: question.required,
        options: choice ? question.options : [],
      };
      const section = question.section.trim();
      if (section) normalized.section = section;
      if (question.type === "LINEAR_SCALE") {
        const cleanScale: Scale = { min: question.scale.min, max: question.scale.max };
        const low = question.scale.lowLabel?.trim();
        const high = question.scale.highLabel?.trim();
        if (low) cleanScale.lowLabel = low;
        if (high) cleanScale.highLabel = high;
        normalized.scale = cleanScale;
      }
      return normalized;
    }),
  };
}

export function draftSignature(draft: EditorDraft): string {
  return JSON.stringify(toFormDefinition(draft));
}

/** Returns a new draft with question `from` moved to index `to`. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return items;
  next.splice(to, 0, moved);
  return next;
}

/** Converts a question to `nextType`, provisioning sensible defaults for type-specific fields. */
export function changeQuestionType(question: DraftQuestion, nextType: QuestionType): DraftQuestion {
  if (question.type === nextType) return question;
  const choice = isChoiceType(nextType);
  let options: string[] = [];
  if (choice) {
    options = question.options.length >= 2 ? [...question.options] : ["Option 1", "Option 2"];
  }
  let scale: Scale = { ...DEFAULT_SCALE };
  if (nextType === "LINEAR_SCALE") {
    scale = question.scale ? { ...question.scale } : { ...DEFAULT_SCALE };
  }
  return { ...question, type: nextType, options, scale };
}

export function collectSections(draft: EditorDraft): string[] {
  const seen = new Map<string, string>();
  for (const question of draft.questions) {
    const section = question.section.trim();
    if (!section) continue;
    const key = section.toLowerCase();
    if (!seen.has(key)) seen.set(key, section);
  }
  return [...seen.values()];
}

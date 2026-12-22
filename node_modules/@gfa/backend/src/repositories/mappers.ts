import type {
  FormDefinition,
  GenerationHistoryItem,
  SavedForm,
  SavedFormDetail,
  SavedFormQuestion,
  Scale,
  User,
} from "@gfa/shared";

export function toIso(value: Date | string): string {
  if (value instanceof Date) return value.toISOString();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

export interface UserRow {
  id: string;
  google_id: string | null;
  name: string;
  email: string;
  profile_image: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export function mapUser(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    profileImage: row.profile_image,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export interface FormRow {
  id: string;
  user_id: string;
  title: string;
  description: string;
  google_form_id: string | null;
  google_form_url: string | null;
  status: SavedForm["status"];
  created_at: Date | string;
  updated_at: Date | string;
  question_count?: number | string | null;
}

export function mapSavedForm(row: FormRow, questionCount?: number): SavedForm {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    googleFormId: row.google_form_id,
    googleFormUrl: row.google_form_url,
    status: row.status,
    questionCount: questionCount ?? Number(row.question_count ?? 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export interface QuestionRow {
  id: string;
  form_id: string;
  question_text: string;
  question_type: SavedFormQuestion["questionType"];
  required: boolean;
  options: unknown;
  order_index: number;
  section: string | null;
  scale?: unknown;
}

function parseJsonArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === "string");
    } catch {
      return [];
    }
  }
  return [];
}

function parseScale(value: unknown): Scale | null {
  if (value === null || value === undefined) return null;
  let candidate: unknown = value;
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return null;
    }
  }
  if (typeof candidate !== "object" || candidate === null) return null;
  const record = candidate as Record<string, unknown>;
  if (typeof record.min !== "number" || typeof record.max !== "number") return null;
  const scale: Scale = { min: record.min, max: record.max };
  if (typeof record.lowLabel === "string") scale.lowLabel = record.lowLabel;
  if (typeof record.highLabel === "string") scale.highLabel = record.highLabel;
  return scale;
}

export function mapQuestion(row: QuestionRow): SavedFormQuestion {
  return {
    id: row.id,
    formId: row.form_id,
    questionText: row.question_text,
    questionType: row.question_type,
    required: row.required,
    options: parseJsonArray(row.options),
    orderIndex: Number(row.order_index),
    section: row.section,
    scale: parseScale(row.scale),
  };
}

export function mapSavedFormDetail(row: FormRow, questions: QuestionRow[]): SavedFormDetail {
  return {
    ...mapSavedForm(row, questions.length),
    questions: questions.map(mapQuestion),
  };
}

export interface HistoryRow {
  id: string;
  user_id: string;
  prompt: string;
  generated_form_data: unknown;
  created_at: Date | string;
}

function parseFormData(value: unknown): FormDefinition {
  if (typeof value === "string") return JSON.parse(value) as FormDefinition;
  return value as FormDefinition;
}

export function mapHistory(row: HistoryRow): GenerationHistoryItem {
  return {
    id: row.id,
    prompt: row.prompt,
    generatedFormData: parseFormData(row.generated_form_data),
    createdAt: toIso(row.created_at),
  };
}

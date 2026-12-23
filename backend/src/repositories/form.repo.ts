import type { FormDefinition, ListFormsQuery, SavedForm, SavedFormDetail } from "@gfa/shared";
import { getDb, type DbQuery } from "../db/client.js";
import { newId } from "../utils/crypto.js";
import {
  mapSavedForm,
  mapSavedFormDetail,
  type FormRow,
  type QuestionRow,
} from "./mappers.js";

export interface CreateFormInput {
  userId: string;
  form: FormDefinition;
  status: SavedForm["status"];
  googleFormId?: string | null;
  googleFormUrl?: string | null;
}

export interface UpdateFormInput {
  title?: string;
  description?: string;
  questions?: FormDefinition["questions"];
}

const FORM_WITH_COUNT_SELECT = `
  SELECT f.*,
         (SELECT COUNT(*)::int FROM form_questions q WHERE q.form_id = f.id) AS question_count
  FROM forms f
`;

async function insertQuestions(query: DbQuery, formId: string, questions: FormDefinition["questions"]): Promise<QuestionRow[]> {
  const rows: QuestionRow[] = [];
  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    if (!question) continue;
    const result = await query.query<QuestionRow>(
      `INSERT INTO form_questions
         (id, form_id, question_text, question_type, required, options, order_index, section, scale)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9::jsonb)
       RETURNING *`,
      [
        newId(),
        formId,
        question.text,
        question.type,
        question.required,
        JSON.stringify(question.options),
        index,
        question.section ?? null,
        question.scale ? JSON.stringify(question.scale) : null,
      ],
    );
    if (result.rows[0]) rows.push(result.rows[0]);
  }
  return rows;
}

async function getFormRowForUser(query: DbQuery, userId: string, formId: string): Promise<FormRow | null> {
  const result = await query.query<FormRow>(
    `${FORM_WITH_COUNT_SELECT} WHERE f.id = $1 AND f.user_id = $2`,
    [formId, userId],
  );
  return result.rows[0] ?? null;
}

async function getQuestionsForForm(query: DbQuery, formId: string): Promise<QuestionRow[]> {
  const result = await query.query<QuestionRow>(
    "SELECT * FROM form_questions WHERE form_id = $1 ORDER BY order_index ASC, id ASC",
    [formId],
  );
  return result.rows;
}

export async function createForm(input: CreateFormInput): Promise<SavedFormDetail> {
  const db = await getDb();
  const formId = newId();
  return db.withTransaction(async (tx) => {
    const formResult = await tx.query<FormRow>(
      `INSERT INTO forms (id, user_id, title, description, google_form_id, google_form_url, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        formId,
        input.userId,
        input.form.title,
        input.form.description,
        input.googleFormId ?? null,
        input.googleFormUrl ?? null,
        input.status,
      ],
    );
    const formRow = formResult.rows[0];
    if (!formRow) throw new Error("Failed to insert form");
    const questionRows = await insertQuestions(tx, formId, input.form.questions);
    return mapSavedFormDetail(formRow, questionRows);
  });
}

export async function listFormsForUser(userId: string, query: ListFormsQuery = {}): Promise<SavedForm[]> {
  const db = await getDb();
  const params: unknown[] = [userId];
  let where = "WHERE f.user_id = $1";
  if (query.search) {
    const escaped = query.search.replace(/[\\%_]/g, "\\$&");
    params.push(`%${escaped}%`);
    where += ` AND f.title ILIKE $${params.length} ESCAPE '\\'`;
  }
  const orderBy: Record<NonNullable<ListFormsQuery["sort"]>, string> = {
    newest: "f.created_at DESC, f.id DESC",
    oldest: "f.created_at ASC, f.id ASC",
    title_asc: "LOWER(f.title) ASC, f.created_at DESC",
    title_desc: "LOWER(f.title) DESC, f.created_at DESC",
  };
  const sort = query.sort ?? "newest";
  const result = await db.query<FormRow>(
    `${FORM_WITH_COUNT_SELECT} ${where} ORDER BY ${orderBy[sort]}`,
    params,
  );
  return result.rows.map((row) => mapSavedForm(row));
}

export async function getFormDetailForUser(userId: string, formId: string): Promise<SavedFormDetail | null> {
  const db = await getDb();
  const formRow = await getFormRowForUser(db, userId, formId);
  if (!formRow) return null;
  const questions = await getQuestionsForForm(db, formId);
  return mapSavedFormDetail(formRow, questions);
}

export async function getFormDetailByGoogleFormId(googleFormId: string): Promise<SavedFormDetail | null> {
  const db = await getDb();
  const formResult = await db.query<FormRow>(
    `${FORM_WITH_COUNT_SELECT} WHERE f.google_form_id = $1`,
    [googleFormId],
  );
  const formRow = formResult.rows[0];
  if (!formRow) return null;
  const questions = await getQuestionsForForm(db, formRow.id);
  return mapSavedFormDetail(formRow, questions);
}

export async function updateFormForUser(
  userId: string,
  formId: string,
  patch: UpdateFormInput,
): Promise<SavedFormDetail | null> {
  const db = await getDb();
  return db.withTransaction(async (tx) => {
    const existingResult = await tx.query<FormRow>(
      `${FORM_WITH_COUNT_SELECT} WHERE f.id = $1 AND f.user_id = $2 FOR UPDATE`,
      [formId, userId],
    );
    const existing = existingResult.rows[0];
    if (!existing) return null;

    if (patch.questions !== undefined) {
      await tx.query("DELETE FROM form_questions WHERE form_id = $1", [formId]);
      await insertQuestions(tx, formId, patch.questions);
    }
    const nextTitle = patch.title ?? existing.title;
    const nextDescription = patch.description ?? existing.description;
    await tx.query(
      "UPDATE forms SET title = $3, description = $4, updated_at = now() WHERE id = $1 AND user_id = $2",
      [formId, userId, nextTitle, nextDescription],
    );
    const updated = await getFormRowForUser(tx, userId, formId);
    if (!updated) return null;
    const questions = await getQuestionsForForm(tx, formId);
    return mapSavedFormDetail(updated, questions);
  });
}

export interface PublishFormInput {
  form: FormDefinition;
  googleFormId: string;
  googleFormUrl: string;
}

/**
 * Publishes a saved form in place: stores the freshly created Google Form id/url together with the
 * latest content, so publishing a saved draft or republishing never leaves a duplicate row behind.
 */
export async function updatePublishedFormForUser(
  userId: string,
  formId: string,
  input: PublishFormInput,
): Promise<SavedFormDetail | null> {
  const db = await getDb();
  return db.withTransaction(async (tx) => {
    const existingResult = await tx.query<FormRow>(
      `${FORM_WITH_COUNT_SELECT} WHERE f.id = $1 AND f.user_id = $2 FOR UPDATE`,
      [formId, userId],
    );
    if (!existingResult.rows[0]) return null;

    await tx.query("DELETE FROM form_questions WHERE form_id = $1", [formId]);
    await insertQuestions(tx, formId, input.form.questions);
    await tx.query(
      `UPDATE forms
          SET title = $3, description = $4, status = 'created',
              google_form_id = $5, google_form_url = $6, updated_at = now()
        WHERE id = $1 AND user_id = $2`,
      [formId, userId, input.form.title, input.form.description, input.googleFormId, input.googleFormUrl],
    );
    const updated = await getFormRowForUser(tx, userId, formId);
    if (!updated) return null;
    const questions = await getQuestionsForForm(tx, formId);
    return mapSavedFormDetail(updated, questions);
  });
}

export async function deleteFormForUser(userId: string, formId: string): Promise<boolean> {
  const db = await getDb();
  const result = await db.query(
    "DELETE FROM forms WHERE id = $1 AND user_id = $2 RETURNING id",
    [formId, userId],
  );
  return result.rowCount > 0;
}

import { Router } from "express";
import {
  createGoogleFormRequestSchema,
  formDefinitionSchema,
  listFormsQuerySchema,
  saveFormRequestSchema,
  updateFormRequestSchema,
  normalizeFormDefinition,
  type FormDefinition,
} from "@gfa/shared";
import { getAuth, requireAuth } from "../middleware/auth.js";
import { formCreationLimiter } from "../middleware/rate-limit.js";
import {
  createForm,
  deleteFormForUser,
  getFormDetailForUser,
  listFormsForUser,
  updateFormForUser,
  updatePublishedFormForUser,
} from "../repositories/form.repo.js";
import { getGenerationForUser } from "../repositories/history.repo.js";
import { createGoogleFormForUser } from "../services/google/google.service.js";
import { asyncHandler } from "../utils/async-handler.js";
import { badRequest, notFound } from "../utils/errors.js";
import { parseUuidParam, parseWithSchema } from "../utils/validate.js";

const router = Router();

function parseFormDefinition(input: unknown): FormDefinition {
  const parsed = parseWithSchema(formDefinitionSchema, input);
  return normalizeFormDefinition(parsed);
}

router.post(
  "/create-google",
  requireAuth,
  formCreationLimiter,
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const body = parseWithSchema(createGoogleFormRequestSchema, req.body);
    const form = normalizeFormDefinition(body.form);

    if (body.generationId) {
      const generation = await getGenerationForUser(auth.userId, body.generationId);
      if (!generation) {
        throw badRequest("INVALID_GENERATION", "The referenced AI generation was not found.");
      }
    }

    if (body.formId) {
      const existing = await getFormDetailForUser(auth.userId, body.formId);
      if (!existing) throw notFound("Form not found");
    }

    const created = await createGoogleFormForUser(auth.userId, form);
    const saved = body.formId
      ? await updatePublishedFormForUser(auth.userId, body.formId, {
          form,
          googleFormId: created.googleFormId,
          googleFormUrl: created.googleFormUrl,
        })
      : await createForm({
          userId: auth.userId,
          form,
          status: "created",
          googleFormId: created.googleFormId,
          googleFormUrl: created.googleFormUrl,
        });
    if (!saved) throw notFound("Form not found");

    res.status(201).json({ form: saved, googleFormUrl: created.googleFormUrl });
  }),
);

router.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const body = parseWithSchema(saveFormRequestSchema, req.body);
    const form = parseFormDefinition(body.form);
    const saved = await createForm({ userId: auth.userId, form, status: "draft" });
    res.status(201).json({ form: saved });
  }),
);

router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const rawQuery: Record<string, unknown> = {};
    if (req.query.search !== undefined) rawQuery.search = req.query.search;
    if (req.query.sort !== undefined) rawQuery.sort = req.query.sort;
    const query = parseWithSchema(listFormsQuerySchema, rawQuery);
    const forms = await listFormsForUser(auth.userId, query);
    res.json({ forms });
  }),
);

router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const id = parseUuidParam(req.params.id, "form id");
    const form = await getFormDetailForUser(auth.userId, id);
    if (!form) throw notFound("Form not found");
    res.json({ form });
  }),
);

router.patch(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const id = parseUuidParam(req.params.id, "form id");
    const body = parseWithSchema(updateFormRequestSchema, req.body);

    let normalizedQuestions: FormDefinition["questions"] | undefined;
    if (body.questions) {
      const merged = parseFormDefinition({
        title: body.title ?? "Untitled form",
        description: body.description ?? "",
        questions: body.questions,
      });
      normalizedQuestions = merged.questions;
    }

    const updated = await updateFormForUser(auth.userId, id, {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(normalizedQuestions !== undefined ? { questions: normalizedQuestions } : {}),
    });
    if (!updated) throw notFound("Form not found");
    res.json({ form: updated });
  }),
);

router.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const id = parseUuidParam(req.params.id, "form id");
    const deleted = await deleteFormForUser(auth.userId, id);
    if (!deleted) throw notFound("Form not found");
    res.status(204).send();
  }),
);

export default router;

import { Router } from "express";
import { getFormDetailByGoogleFormId } from "../repositories/form.repo.js";
import { isMockGoogleMode } from "../services/google/google.service.js";
import {
  renderMockGoogleFormNotFoundPage,
  renderMockGoogleFormPage,
} from "../services/google/mock-viewer.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();

const VIEWER_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'; base-uri 'none'";

router.get(
  "/forms/:googleFormId/viewform",
  asyncHandler(async (req, res) => {
    if (!isMockGoogleMode()) {
      res.status(404).type("html").send(renderMockGoogleFormNotFoundPage());
      return;
    }
    const googleFormId = typeof req.params.googleFormId === "string" ? req.params.googleFormId : "";
    const form = /^mockform-[0-9a-f-]{36}$/i.test(googleFormId)
      ? await getFormDetailByGoogleFormId(googleFormId)
      : null;

    res.setHeader("Content-Security-Policy", VIEWER_CSP);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.type("html");

    if (!form) {
      res.status(404).send(renderMockGoogleFormNotFoundPage());
      return;
    }

    res.status(200).send(
      renderMockGoogleFormPage({
        title: form.title,
        description: form.description,
        questions: form.questions.map((question) => ({
          questionText: question.questionText,
          questionType: question.questionType,
          required: question.required,
          options: question.options,
          section: question.section,
          scale: question.scale,
        })),
      }),
    );
  }),
);

export default router;

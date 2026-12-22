import { Router } from "express";
import { generateFormRequestSchema } from "@gfa/shared";
import { requireAuth, getAuth } from "../middleware/auth.js";
import { aiGenerationLimiter } from "../middleware/rate-limit.js";
import { createGeneration } from "../repositories/history.repo.js";
import { generateFormWithAi } from "../services/ai/ai.service.js";
import { asyncHandler } from "../utils/async-handler.js";
import { parseWithSchema } from "../utils/validate.js";

const router = Router();

router.post(
  "/generate",
  requireAuth,
  aiGenerationLimiter,
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const input = parseWithSchema(generateFormRequestSchema, req.body);
    const result = await generateFormWithAi(input.prompt, input.options ?? {});
    const history = await createGeneration(auth.userId, input.prompt, result.form);
    res.json({
      form: result.form,
      generationId: history.id,
      provider: result.provider,
      model: result.model,
    });
  }),
);

export default router;
